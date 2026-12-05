import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';

async function createBusiness(request: APIRequestContext) {
  const email = `owner-${randomUUID()}@example.test`;
  const password = randomUUID();
  const business = `Juniper Grooming ${email.slice(6, 14)}`;
  const response = await request.post('/api/auth/signup', { data: { business, owner: 'Jo', email, password, timezone: 'UTC', agreedToTerms: 'on' } });
  expect(response.status()).toBe(201);
  const { workspace } = await response.json();
  return { email, password, business, workspace };
}

test('owners invite and remove staff with separate workspace permissions', async ({ page, browser, baseURL }) => {
  const owner = await createBusiness(page.request);
  await page.goto('/app/team');
  const staffEmail = `staff-${randomUUID()}@example.test`;
  await page.getByLabel('Staff email').fill(staffEmail);
  await page.getByRole('button', { name: 'Create invitation' }).click();
  const link = page.getByLabel('Invitation link', { exact: true });
  await expect(link).toBeVisible();
  const url = await link.inputValue();
  const staff = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const member = await staff.newPage();
    const password = randomUUID();
    await member.goto(url);
    await expect(member.getByRole('heading', { name: 'Join ' + owner.business })).toBeVisible();
    await expect(member.getByLabel('Invited email')).toHaveValue(staffEmail);
    await member.getByLabel('Password', { exact: true }).fill(password);
    await member.getByRole('checkbox').check();
    await member.getByRole('button', { name: 'Join workspace' }).click();
    await expect(member.getByRole('heading', { name: 'Overview' })).toBeVisible();
    expect((await (await staff.request.get('/api/workspace')).json()).access).toEqual({ email: staffEmail, role: 'staff' });
    expect((await staff.request.get('/api/team')).status()).toBe(403);
    expect((await staff.request.get('/api/billing')).status()).toBe(403);
    expect((await staff.request.get('/api/admin/workspaces')).status()).toBe(401);
    expect((await staff.request.post('/api/clients', { data: { client: 'June', email: 'client@example.test', pet: 'Mo', species: 'Dog' } })).status()).toBe(201);
    const token = new URLSearchParams(new URL(url).hash.slice(1)).get('token');
    expect((await staff.request.post('/api/invitations/preview', { data: { token } })).status()).toBe(404);
    await page.reload();
    await page.getByRole('button', { name: 'Remove ' + staffEmail }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove staff member' }).click();
    await expect(page.getByText(staffEmail + ' was removed from the team.')).toBeVisible();
    expect((await staff.request.get('/api/workspace')).status()).toBe(401);
    expect((await staff.request.post('/api/auth/login', { data: { email: staffEmail, password } })).status()).toBe(401);
    expect((await page.request.get('/api/workspace')).status()).toBe(200);
  } finally {
    await staff.close();
  }
});

test('platform operator can suspend and reactivate a workspace with an audit trail', async ({ page }) => {
  const owner = await createBusiness(page.request);
  expect((await page.request.put('/api/workspace', { data: { ...owner.workspace, published: true } })).ok()).toBe(true);
  const publicPage = '/api/public/' + owner.workspace.slug;
  expect((await page.request.get(publicPage)).status()).toBe(200);
  await page.goto('/admin');
  await page.getByLabel('Admin email').fill('operator@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.OPEN_PAW_E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Search workspaces').fill(owner.business);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Suspend ' + owner.business }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend workspace' }).click();
  await expect(page.getByText(owner.business + ' suspended.', { exact: true })).toBeVisible();
  expect((await page.request.get(publicPage)).status()).toBe(404);
  expect((await page.request.get('/api/workspace')).status()).toBe(401);
  const credentials = { email: owner.email, password: owner.password };
  expect((await page.request.post('/api/auth/login', { data: credentials })).status()).toBe(403);
  await page.getByRole('button', { name: 'Reactivate ' + owner.business }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reactivate workspace' }).click();
  await expect(page.getByText(owner.business + ' reactivated.', { exact: true })).toBeVisible();
  expect((await page.request.get(publicPage)).status()).toBe(200);
  expect((await page.request.post('/api/auth/login', { data: credentials })).status()).toBe(200);
  await page.getByRole('button', { name: 'Audit log' }).click();
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Workspace reactivated', exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Admin sign in' })).toBeVisible();
  expect((await page.request.get('/api/admin/audit')).status()).toBe(401);
  expect((await page.request.get('/api/workspace')).status()).toBe(200);
});

test('public pages expose SEO metadata and both creator links', async ({ request }) => {
  const page = await request.get('/');
  const html = await page.text();
  expect(html).toContain('<title>Open Paw | Self-Hosted Pet Care Booking Software</title>');
  expect(html).toContain('name="description" content="Schedule pet grooming');
  expect(html).toContain('href="https://fazla.dev"');
  expect(html).toContain('href="https://ortha.studio"');
  for (const path of ['/admin', '/join']) {
    const result = await request.get(path);
    expect(result.status()).toBe(200);
    expect(result.headers()['x-robots-tag']).toBe('noindex');
  }
});
