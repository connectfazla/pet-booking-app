import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { billingIntervals, initialSite, trialDays } from '../shared/site.ts';
import type { BillingInfo, BillingInterval, SiteConfig } from '../shared/site.ts';
import { demoEnabled, operator, publicOrigin, recoveryEnabled } from './config.ts';
import { HttpError } from './errors.ts';
import { db } from './store.ts';
import type { Tenant } from './store.ts';

const secret = process.env.STRIPE_SECRET_KEY;
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
const month = process.env.STRIPE_MONTH_PRICE;
const year = process.env.STRIPE_YEAR_PRICE;
if ([secret, webhookSecret, month, year].some(Boolean) && !(secret && webhookSecret && month && year && publicOrigin)) {
  throw new Error('Stripe requires both recurring prices, a secret key, a webhook secret, and OPEN_PAW_ORIGIN.');
}
const stripe = secret ? new Stripe(secret, { timeout: 10_000, maxNetworkRetries: 1 }) : undefined;
const priceIds = { month, year };

db.exec(`
  CREATE TABLE IF NOT EXISTS billing (
    workspaceId TEXT PRIMARY KEY REFERENCES workspaces(id),
    trialEnds INTEGER NOT NULL,
    customerId TEXT UNIQUE,
    subscriptionId TEXT,
    status TEXT,
    interval TEXT,
    endsAt INTEGER,
    checkoutId TEXT,
    checkoutKey TEXT,
    checkoutInterval TEXT
  );
`);

interface BillingRow {
  workspaceId: string;
  trialEnds: number;
  customerId: string | null;
  subscriptionId: string | null;
  status: string | null;
  interval: BillingInterval | null;
  endsAt: number | null;
  checkoutId: string | null;
  checkoutKey: string | null;
  checkoutInterval: BillingInterval | null;
}

const day = 86_400_000;
const pending = new Map<string, Promise<void>>();
const payableStatuses = new Set(['active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete']);
let priceCache: { expires: number; prices: NonNullable<SiteConfig['prices']> } | undefined;
let lastSite: SiteConfig | undefined;
let siteExpires = 0;
let pendingSite: Promise<SiteConfig> | undefined;

function billingRow(workspaceId: string) {
  db.prepare('INSERT INTO billing (workspaceId, trialEnds) VALUES (?, ?) ON CONFLICT(workspaceId) DO NOTHING')
    .run(workspaceId, Date.now() + trialDays * day);
  return db.prepare('SELECT * FROM billing WHERE workspaceId = ?').get(workspaceId) as unknown as BillingRow;
}

async function serialize<T>(workspaceId: string, fn: () => Promise<T>) {
  const wait = pending.get(workspaceId) ?? Promise.resolve();
  const operation = wait.then(fn);
  const tail = operation.then(() => undefined, () => undefined);
  pending.set(workspaceId, tail);
  try {
    return await operation;
  } finally {
    if (pending.get(workspaceId) === tail) pending.delete(workspaceId);
  }
}

async function prices() {
  if (!stripe) return initialSite.prices;
  if (priceCache && priceCache.expires > Date.now()) return priceCache.prices;
  const entries = await Promise.all(billingIntervals.map(async interval => {
    const price = await stripe.prices.retrieve(priceIds[interval]!);
    if (!price.active || price.currency !== 'usd' || !price.unit_amount || price.recurring?.interval !== interval ||
        price.recurring.interval_count !== 1 || price.recurring.usage_type !== 'licensed') {
      throw new Error(`The configured Stripe ${interval} price must be an active, fixed USD recurring price.`);
    }
    return [interval, price.unit_amount] as const;
  }));
  const result = Object.fromEntries(entries) as NonNullable<SiteConfig['prices']>;
  priceCache = { expires: Date.now() + 5 * 60_000, prices: result };
  return result;
}

export function siteSnapshot() {
  if (Date.now() >= siteExpires) void siteConfig().catch(() => undefined);
  return lastSite;
}

export async function siteConfig(): Promise<SiteConfig> {
  if (lastSite && Date.now() < siteExpires) return lastSite;
  if (pendingSite) return pendingSite;
  pendingSite = prices().then(catalog => {
    lastSite = { prices: catalog, billingEnabled: Boolean(stripe), operator, demoEnabled, recoveryEnabled };
    siteExpires = Date.now() + 5 * 60_000;
    return lastSite;
  }).catch(error => {
    console.error('Stripe catalog unavailable:', error instanceof Error ? error.message : error);
    lastSite = { prices: priceCache?.prices ?? null, billingEnabled: Boolean(stripe), operator, demoEnabled, recoveryEnabled };
    siteExpires = Date.now() + 45_000;
    return lastSite;
  }).finally(() => { pendingSite = undefined; });
  return pendingSite;
}

export function billingInfo(workspace: Tenant): BillingInfo {
  if (!stripe || workspace.demo) {
    return { enabled: false, access: true, trialEnds: null, subscription: null, interval: null, endsAt: null, canManage: false };
  }
  const row = billingRow(workspace.id);
  const paid = row.status === 'active' || row.status === 'trialing';
  const beforeTrialEnd = row.trialEnds > Date.now();
  return {
    enabled: true, access: paid || beforeTrialEnd, trialEnds: row.trialEnds, subscription: row.status,
    interval: row.interval, endsAt: row.endsAt, canManage: Boolean(row.customerId && row.subscriptionId),
  };
}

export function requireBookingAccess(workspace: Tenant, publicPage = false) {
  if (billingInfo(workspace).access) return;
  if (publicPage) throw new HttpError(409, 'This business is currently unable to take online bookings.');
  throw new HttpError(402, 'Your trial has ended. Choose a plan in Billing to accept new bookings.');
}

function customerIdOf(value: string | Stripe.Customer | Stripe.DeletedCustomer | null | undefined) {
  return typeof value === 'string' ? value : value?.id;
}

async function reconcile(workspaceId: string, customerId: string) {
  if (!stripe) return;
  const subscriptions = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
  const relevant = subscriptions.data.filter(sub =>
    sub.items.data.some(item => billingIntervals.some(interval => item.price.id === priceIds[interval])));
  const subscription = relevant.find(sub => sub.status === 'active' || sub.status === 'trialing')
    ?? relevant.find(sub => payableStatuses.has(sub.status)) ?? relevant[0];
  const item = subscription?.items.data.find(item => billingIntervals.some(interval => item.price.id === priceIds[interval]));
  const interval = item?.price.id === year ? 'year' : item ? 'month' : null;
  const endsAt = subscription?.cancel_at ?? (subscription?.cancel_at_period_end ? item?.current_period_end : null);
  db.prepare('UPDATE billing SET subscriptionId = ?, status = ?, interval = ?, endsAt = ? WHERE workspaceId = ?')
    .run(subscription?.id ?? null, subscription?.status ?? null, interval, endsAt ? endsAt * 1000 : null, workspaceId);
  return subscription?.status;
}

export async function refreshBilling(workspace: Tenant) {
  if (!stripe || workspace.demo) return billingInfo(workspace);
  return serialize(workspace.id, async () => {
    const row = billingRow(workspace.id);
    if (row.customerId) await reconcile(workspace.id, row.customerId);
    return billingInfo(workspace);
  });
}

export async function startCheckout(workspace: Tenant, interval: BillingInterval) {
  if (!stripe || workspace.demo) throw new HttpError(503, 'Subscription checkout is unavailable for this workspace.');
  const provider = stripe;
  const catalog = await prices().catch(() => null);
  if (!catalog) throw new HttpError(503, 'Pricing is temporarily unavailable. Try again shortly.');
  return serialize(workspace.id, async () => {
    const row = billingRow(workspace.id);
    let customerId = row.customerId;
    if (!customerId) {
      const account = db.prepare("SELECT email FROM accounts WHERE workspaceId = ? AND role = 'owner' AND active = 1").get(workspace.id) as { email: string } | undefined;
      const customer = await provider.customers.create({
        email: account?.email, name: workspace.name, metadata: { pawdeskWorkspace: workspace.id },
      }, { idempotencyKey: `pawdesk-customer-${workspace.id}` });
      customerId = customer.id;
      db.prepare('UPDATE billing SET customerId = ? WHERE workspaceId = ?').run(customerId, workspace.id);
    } else {
      const status = await reconcile(workspace.id, customerId);
      if (status && payableStatuses.has(status)) throw new HttpError(409, 'Manage your existing subscription in the billing portal.');
    }

    const createSession = (chosen: BillingInterval, checkoutKey: string) => provider.checkout.sessions.create({
      mode: 'subscription', customer: customerId!, client_reference_id: workspace.id,
      line_items: [{ price: priceIds[chosen]!, quantity: 1 }],
      success_url: `${publicOrigin}/app/billing?checkout=success`,
      cancel_url: `${publicOrigin}/app/billing?checkout=cancelled`,
      subscription_data: { metadata: { pawdeskWorkspace: workspace.id } },
    }, { idempotencyKey: checkoutKey });

    let session: Stripe.Checkout.Session | undefined;
    if (row.checkoutId) {
      session = await provider.checkout.sessions.retrieve(row.checkoutId);
    } else if (row.checkoutKey && row.checkoutInterval) {
      session = await createSession(row.checkoutInterval, row.checkoutKey);
      db.prepare('UPDATE billing SET checkoutId = ? WHERE workspaceId = ?').run(session.id, workspace.id);
    }
    if (session?.status === 'open') {
      if (row.checkoutInterval === interval && session.url) return session.url;
      await provider.checkout.sessions.expire(session.id);
    }
    if (session?.status === 'complete') {
      const status = await reconcile(workspace.id, customerId);
      if (status && payableStatuses.has(status)) throw new HttpError(409, 'Manage your existing subscription in the billing portal.');
    }

    const checkoutKey = `pawdesk-checkout-${randomUUID()}`;
    db.prepare('UPDATE billing SET checkoutId = NULL, checkoutKey = ?, checkoutInterval = ? WHERE workspaceId = ?')
      .run(checkoutKey, interval, workspace.id);
    session = await createSession(interval, checkoutKey);
    db.prepare('UPDATE billing SET checkoutId = ? WHERE workspaceId = ?').run(session.id, workspace.id);
    if (!session.url) throw new HttpError(502, 'Checkout could not be opened. Try again.');
    return session.url;
  });
}

export async function startPortal(workspace: Tenant) {
  if (!stripe || workspace.demo) throw new HttpError(503, 'The billing portal is unavailable for this workspace.');
  const row = billingRow(workspace.id);
  if (!row.customerId || !row.subscriptionId) throw new HttpError(409, 'Subscribe before opening the billing portal.');
  const portal = await stripe.billingPortal.sessions.create({
    customer: row.customerId, return_url: `${publicOrigin}/app/billing`,
  });
  return portal.url;
}

export async function stripeWebhook(body: Buffer, signature: string | undefined) {
  if (!stripe || !webhookSecret) throw new HttpError(404, 'Billing is unavailable.');
  if (!signature) throw new HttpError(400, 'Stripe signature is missing.');
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch {
    throw new HttpError(400, 'Stripe signature did not match the payload.');
  }
  const object = event.data.object;
  if (![ 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted',
    'checkout.session.completed', 'checkout.session.async_payment_succeeded', 'invoice.paid', 'invoice.payment_failed' ].includes(event.type) || !('customer' in object)) return;
  const customerId = customerIdOf(object.customer);
  if (!customerId) return;
  const row = db.prepare('SELECT workspaceId FROM billing WHERE customerId = ?').get(customerId) as { workspaceId: string } | undefined;
  if (row) await serialize(row.workspaceId, () => reconcile(row.workspaceId, customerId));
}
