import { expect, test } from '@playwright/test';
import type { BrowserContext, CDPSession, Page } from '@playwright/test';

async function waitForWorker(page: Page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

async function setConnectivity(context: BrowserContext, session: CDPSession | undefined, offline: boolean) {
  await context.setOffline(offline);
  // Chromium models actual network requests and the browser's online indicator separately.
  await session?.send('Network.overrideNetworkState', {
    offline, latency: 0, downloadThroughput: offline ? 0 : -1, uploadThroughput: offline ? 0 : -1,
  });
}

test('production storefront and install manifest', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('class="market-wrap landing-hero');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Open Paw', short_name: 'Open Paw', display: 'standalone', start_url: '/app', scope: '/' });
  expect(manifest.shortcuts.map((item: { url: string }) => item.url)).toEqual(['/app/calendar', '/app/bookings']);
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
});

test('installed shell recovers offline routes and preserves an open draft on reconnect', async ({ page, context, browserName }) => {
  await page.goto('/demo');
  const link = page.getByRole('link', { name: 'Booking page', exact: true });
  const path = await link.getAttribute('href');
  await waitForWorker(page);
  const session = browserName === 'chromium' ? await context.newCDPSession(page) : undefined;
  if (session) expect((await session.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);
  const response = await page.request.get('/api/workspace');
  expect(response.headers()['cache-control']).toBe('no-store');

  await setConnectivity(context, session, true);
  await page.goto('/app/bookings');
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
  await page.goto(path!);
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
  await setConnectivity(context, session, false);
  await page.locator('.service-choice').first().click();
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.locator('.time-options button').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Draft owner');
  await setConnectivity(context, session, true);
  await expect(page.getByRole('button', { name: 'Request booking' })).toBeDisabled();
  await setConnectivity(context, session, false);
  await expect(page.getByRole('button', { name: 'Request booking' })).toBeEnabled();
  await expect(page.getByLabel('Your name')).toHaveValue('Draft owner');
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) urls.push(new URL(req.url).pathname);
    }
    return urls;
  });
  expect(cached).toContain('/index.html');
  expect(cached.some(url => /^\/(?:api|app|book)(?:\/|$)/.test(url))).toBe(false);
});

test('an update waits for open forms and activates after the app closes', async ({ page, context }) => {
  await page.goto('/signup');
  await waitForWorker(page);
  await page.getByLabel('Business name').fill('Draft studio');
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js?next-release').then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.scriptURL))
    .toContain('next-release');
  await expect(page.getByLabel('Business name')).toHaveValue('Draft studio');
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(/\/sw\.js$/);

  await page.close();
  // Each probe closes so it cannot keep the previous worker controlling a client.
  await expect.poll(async () => {
    const next = await context.newPage();
    try {
      await next.goto('/robots.txt');
      return await next.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.scriptURL);
    } finally {
      await next.close();
    }
  }).toContain('next-release');
});
