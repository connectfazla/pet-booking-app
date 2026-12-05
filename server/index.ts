import { createHash, randomBytes, scrypt as deriveKey, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import express, { Router } from 'express';
import type { ErrorRequestHandler, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { billingInfo, refreshBilling, requireBookingAccess, siteConfig, startCheckout, startPortal, stripeWebhook } from './billing.ts';
import { demoEnabled, publicOrigin, setting } from './config.ts';
import { HttpError } from './errors.ts';
import { redeemPasswordReset, saveSupportRequest, sendPasswordReset } from './mail.ts';
import { serveWeb } from './web.ts';
import { billingIntervals, termsRevision } from '../shared/site.ts';
import { allowedTransitions, bookingStatuses, minutes, serviceKinds } from '../shared/domain.ts';
import {
  availableTimes, bookingById, createWorkspace, db, saveBooking, saveClientPet, saveService,
  seedDemo, seedServices, serviceById, servicesFor, transaction, workspaceById, workspaceBySlug, workspaceData,
} from './store.ts';
import type { Tenant } from './store.ts';

const app = express();
const api = Router();
const port = Number(process.env.PORT ?? 3001);
const secureCookies = publicOrigin?.startsWith('https:') || process.env.NODE_ENV === 'production';
const scrypt = promisify(deriveKey);
const cookieName = 'pawdesk_session';
const sessionAge = 14 * 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: secureCookies, path: '/' };
const key = (token: string) => createHash('sha256').update(token).digest('hex');

app.disable('x-powered-by');
if (setting('TRUST_PROXY') === '1') app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  });
  if (secureCookies && publicOrigin?.startsWith('https:')) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.post('/api/billing/webhook', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!Buffer.isBuffer(req.body)) throw new HttpError(415, 'Expected a Stripe JSON payload.');
  await stripeWebhook(req.body, req.get('stripe-signature'));
  res.status(204).end();
});
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin');
    if (req.get('sec-fetch-site') === 'cross-site' || (origin && origin !== (publicOrigin ?? `${req.protocol}://${req.get('host')}`))) {
      return next(new HttpError(403, 'This request must come from the Open Paw site.'));
    }
    if (!req.is('application/json')) return next(new HttpError(415, 'Send a JSON request.'));
  }
  next();
});
api.use(express.json({ limit: '16kb' }));

const email = z.string().trim().toLowerCase().pipe(z.email().max(150));
const password = z.string().min(10, 'Use at least 10 characters.').max(128);
const name = z.string().trim().min(1, 'Enter a name.').max(80);
const timezone = z.string().max(100).refine(value => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}, 'Enter a valid time zone.');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose an appointment date.').refine(value => {
  const timestamp = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+timestamp) && timestamp.toISOString().slice(0, 10) === value;
}, 'Choose a valid date.');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time.');
const serviceInput = z.object({
  name, description: z.string().trim().max(400), kind: z.enum(serviceKinds), duration: z.number().int().min(15).max(720),
  price: z.number().int().min(0).max(1_000_000), active: z.boolean(),
});
const clientPetInput = z.object({
  client: name, email, pet: name, species: z.enum(['Dog', 'Cat', 'Other']), breed: z.string().trim().max(80).default(''),
});
const bookingInput = clientPetInput.extend({
  serviceId: z.uuid(), date, time, notes: z.string().trim().max(1000).default(''), requestId: z.uuid(),
});
const settingsInput = z.object({
  name, owner: name, timezone, openTime: time, closeTime: time, published: z.boolean(),
  days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one opening day.').max(7),
}).refine(value => minutes(value.closeTime) - minutes(value.openTime) >= 15, 'Closing time must be at least 15 minutes after opening.');

function sessionToken(req: Request) {
  return req.headers.cookie?.match(/(?:^|;\s*)pawdesk_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function currentWorkspace(req: Request) {
  const token = sessionToken(req);
  if (!token) return undefined;
  const session = db.prepare('SELECT workspaceId FROM sessions WHERE token = ? AND expires > ?').get(key(token), Date.now()) as { workspaceId: string } | undefined;
  return session && workspaceById(session.workspaceId);
}

function requireWorkspace(req: Request) {
  const workspace = currentWorkspace(req);
  if (!workspace) throw new HttpError(401, 'Sign in to open your workspace.');
  return workspace;
}

function requirePublicWorkspace(req: Request) {
  const workspace = workspaceBySlug(String(req.params.slug));
  if (!workspace) throw new HttpError(404, 'This booking page is unavailable.');
  return workspace;
}

function setSession(req: Request, res: Response, workspaceId: string) {
  const token = randomBytes(32).toString('hex');
  const oldToken = sessionToken(req);
  transaction(() => {
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    if (oldToken) db.prepare('DELETE FROM sessions WHERE token = ?').run(key(oldToken));
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(key(token), workspaceId, Date.now() + sessionAge);
  });
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionAge });
}

function limit(max: number) {
  return rateLimit({ windowMs: 15 * 60_000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many requests. Wait a few minutes and try again.' } });
}

api.get('/health', (_req, res) => {
  db.prepare('SELECT 1').get();
  res.json({ status: 'ok' });
});
api.get('/site', async (_req, res) => res.json(await siteConfig()));
api.get('/billing', (req, res) => res.json(billingInfo(requireWorkspace(req))));
api.post('/billing/refresh', limit(50), async (req, res) => res.json(await refreshBilling(requireWorkspace(req))));
api.post('/billing/checkout', limit(25), async (req, res) => {
  const workspace = requireWorkspace(req);
  const { interval } = z.object({ interval: z.enum(billingIntervals) }).parse(req.body);
  res.json({ url: await startCheckout(workspace, interval) });
});
api.post('/billing/portal', limit(25), async (req, res) => res.json({ url: await startPortal(requireWorkspace(req)) }));

api.post('/support', limit(8), async (req, res) => {
  const input = z.object({
    name, email, topic: z.enum(['Product question', 'Workspace help', 'Billing', 'Privacy and data']),
    message: z.string().trim().min(5, 'Tell us how we can help.').max(4000),
    website: z.string().max(200).optional(),
  }).parse(req.body);
  if (input.website) return res.status(202).json({});
  const id = await saveSupportRequest(input);
  res.status(202).json({ id });
});
api.get('/workspace', (req, res) => res.json(workspaceData(requireWorkspace(req))));

api.post('/demo', limit(20), (req, res) => {
  const existing = currentWorkspace(req);
  if (existing) return res.json(workspaceData(existing));
  if (!demoEnabled) throw new HttpError(403, 'Demo workspaces are disabled.');
  const workspace = seedDemo();
  setSession(req, res, workspace.id);
  res.status(201).json(workspaceData(workspace));
});

api.post('/auth/signup', limit(20), async (req, res) => {
  const input = z.object({
    business: name, owner: name, email, timezone, password,
    agreedToTerms: z.literal('on', { error: 'Accept the Terms to create a workspace.' }),
  }).parse(req.body);
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(input.password, salt, 64) as Buffer).toString('hex');
  const workspace = transaction(() => {
    if (db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(input.email)) {
      throw new HttpError(409, 'An account already uses this email.');
    }
    const created = createWorkspace(input.business, input.owner, input.timezone);
    db.prepare('INSERT INTO accounts VALUES (?, ?, ?)').run(input.email, `${salt}:${hash}`, created.id);
    db.prepare('INSERT INTO agreements VALUES (?, ?, ?)').run(input.email, termsRevision, Date.now());
    seedServices(created.id);
    billingInfo(created);
    return created;
  });
  setSession(req, res, workspace.id);
  res.status(201).json(workspaceData(workspace));
});

api.post('/auth/login', limit(30), async (req, res) => {
  const input = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body);
  const account = db.prepare('SELECT password, workspaceId FROM accounts WHERE email = ?').get(input.email) as
    { password: string; workspaceId: string } | undefined;
  const [salt, hash] = account?.password.split(':') ?? ['pawdesk-auth', '0'.repeat(128)];
  const candidate = await scrypt(input.password, salt, 64) as Buffer;
  if (!timingSafeEqual(candidate, Buffer.from(hash, 'hex')) || !account) {
    throw new HttpError(401, 'That email and password don’t match.');
  }
  setSession(req, res, account.workspaceId);
  res.json(workspaceData(workspaceById(account.workspaceId)!));
});

api.post('/auth/forgot-password', limit(10), async (req, res) => {
  const input = z.object({ email }).parse(req.body);
  void sendPasswordReset(input.email).catch(error => {
    console.error('Open Paw password reset unavailable:', error instanceof Error ? error.message : error);
  });
  res.status(204).end();
});

api.post('/auth/reset-password', limit(15), async (req, res) => {
  const input = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/, 'Use the link from your reset email.'), password }).parse(req.body);
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(input.password, salt, 64) as Buffer).toString('hex');
  redeemPasswordReset(input.token, `${salt}:${hash}`);
  res.clearCookie(cookieName, cookieOptions).status(204).end();
});

api.post('/auth/logout', (req, res) => {
  const token = sessionToken(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(key(token));
  res.clearCookie(cookieName, cookieOptions).status(204).end();
});

api.put('/workspace', (req, res) => {
  const workspace = requireWorkspace(req);
  const input = settingsInput.parse(req.body);
  db.prepare('UPDATE workspaces SET name = ?, owner = ?, timezone = ?, openTime = ?, closeTime = ?, days = ?, published = ? WHERE id = ?')
    .run(input.name, input.owner, input.timezone, input.openTime, input.closeTime, JSON.stringify([...new Set(input.days)]), Number(input.published), workspace.id);
  res.json(workspaceData(workspaceById(workspace.id)!));
});

api.post('/services', (req, res) => {
  const workspace = requireWorkspace(req);
  saveService(workspace.id, serviceInput.parse(req.body));
  res.status(201).json(workspaceData(workspace));
});

api.put('/services/:id', (req, res) => {
  const workspace = requireWorkspace(req);
  const id = String(req.params.id);
  if (!serviceById(workspace.id, id)) throw new HttpError(404, 'Service not found.');
  saveService(workspace.id, serviceInput.parse(req.body), id);
  res.json(workspaceData(workspace));
});

api.post('/clients', (req, res) => {
  const workspace = requireWorkspace(req);
  const input = clientPetInput.parse(req.body);
  transaction(() => saveClientPet(workspace.id, input));
  res.status(201).json(workspaceData(workspace));
});

function getAvailability(req: Request, workspace: Tenant, publicPage = false) {
  const input = z.object({ serviceId: z.uuid(), date, exclude: z.uuid().optional() }).parse(req.query);
  if (!publicPage && input.exclude) {
    const booking = bookingById(workspace.id, input.exclude);
    if (!booking || booking.serviceId !== input.serviceId || !allowedTransitions[booking.status].length) {
      throw new HttpError(404, 'Active booking not found.');
    }
    return availableTimes(workspace, input.date, booking.duration, booking.id);
  }
  const service = serviceById(workspace.id, input.serviceId);
  if (!service?.active) throw new HttpError(404, 'This service is unavailable.');
  requireBookingAccess(workspace, publicPage);
  return availableTimes(workspace, input.date, service.duration);
}

api.get('/availability', (req, res) => res.json(getAvailability(req, requireWorkspace(req))));

function createBooking(req: Request, getWorkspace: (req: Request) => Tenant, publicPage: boolean) {
  const input = bookingInput.parse(req.body);
  return transaction(() => {
    const workspace = getWorkspace(req);
    const duplicate = db.prepare('SELECT id FROM bookings WHERE workspaceId = ? AND requestId = ?')
      .get(workspace.id, input.requestId) as { id: string } | undefined;
    if (duplicate) return bookingById(workspace.id, duplicate.id)!;
    requireBookingAccess(workspace, publicPage);
    const service = serviceById(workspace.id, input.serviceId);
    if (!service?.active) throw new HttpError(404, 'This service is unavailable.');
    if (!availableTimes(workspace, input.date, service.duration).includes(input.time)) {
      throw new HttpError(409, 'That time is no longer available. Choose another time.');
    }
    return saveBooking(workspace.id, input, service, publicPage ? 'pending' : 'confirmed');
  });
}

api.post('/bookings', (req, res) => res.status(201).json(createBooking(req, requireWorkspace, false)));

api.patch('/bookings/:id', (req, res) => {
  const input = z.union([z.object({ status: z.enum(bookingStatuses) }), z.object({ date, time })]).parse(req.body);
  const bookingId = String(req.params.id);
  const result = transaction(() => {
    const workspace = requireWorkspace(req);
    const booking = bookingById(workspace.id, bookingId);
    if (!booking) throw new HttpError(404, 'Booking not found.');
    if ('status' in input) {
      if (input.status === booking.status) return booking;
      if (!allowedTransitions[booking.status].includes(input.status)) throw new HttpError(409, 'This booking status can no longer be changed.');
      db.prepare('UPDATE bookings SET status = ? WHERE workspaceId = ? AND id = ?').run(input.status, workspace.id, bookingId);
    } else {
      if (input.date === booking.date && input.time === booking.time) return booking;
      if (!allowedTransitions[booking.status].length || !availableTimes(workspace, input.date, booking.duration, bookingId).includes(input.time)) {
        throw new HttpError(409, 'That booking or time is no longer available.');
      }
      db.prepare('UPDATE bookings SET date = ?, time = ? WHERE workspaceId = ? AND id = ?')
        .run(input.date, input.time, workspace.id, bookingId);
    }
    return bookingById(workspace.id, bookingId)!;
  });
  res.json(result);
});

api.get('/public/:slug', (req, res) => {
  const workspace = requirePublicWorkspace(req);
  const { id, name, slug, timezone, demo } = workspace;
  const acceptingBookings = billingInfo(workspace).access;
  res.json({ name, slug, timezone, demo, acceptingBookings, services: acceptingBookings ? servicesFor(id).filter(service => service.active) : [] });
});
api.get('/public/:slug/availability', (req, res) => res.json(getAvailability(req, requirePublicWorkspace(req), true)));
api.post('/public/:slug/bookings', limit(35), (req, res) => {
  const { id, date, time, status } = createBooking(req, requirePublicWorkspace, true);
  res.status(201).json({ id, date, time, status });
});

app.use('/api', api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));

if (!process.argv.includes('--watch')) await serveWeb(app, port);

const errors: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    res.status(400).json({ error: issue ? issue.message : 'Check your details and try again.' });
  } else if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
  } else {
    const status = error?.status === 413 ? 413 : error?.type === 'entity.parse.failed' ? 400 : 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: status === 500 ? 'Something went wrong. Try again.' : 'The request body could not be read.' });
  }
};
app.use(errors);

const server = app.listen(port, () => console.log(`Open Paw listening on http://localhost:${port}`));
function shutdown() {
  server.close(() => db.close());
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
