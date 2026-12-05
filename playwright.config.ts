import { randomUUID } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

process.env.OPEN_PAW_E2E_PASSWORD ??= randomUUID();
const port = 4187;
const baseURL = 'https://localhost:4186';

export default defineConfig({
  testDir: './tests',
  workers: 3,
  use: { baseURL, ignoreHTTPSErrors: true, trace: 'retain-on-failure' },
  webServer: [{
    command: 'node --experimental-strip-types tests/start-server.ts',
    url: `http://localhost:${port}/api/health`,
    env: {
      PORT: String(port), NODE_ENV: 'production', OPEN_PAW_ORIGIN: baseURL, OPEN_PAW_DB: ':memory:',
      OPEN_PAW_DISABLE_DEMO: '0', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '',
      STRIPE_MONTH_PRICE: '', STRIPE_YEAR_PRICE: '', RESEND_API_KEY: '', OPEN_PAW_MAIL_FROM: '', OPEN_PAW_SUPPORT_EMAIL: '',
    },
  }, {
    command: 'node tests/https-proxy.mjs',
    url: baseURL + '/api/health', ignoreHTTPSErrors: true,
  }],
  projects: [
    { name: 'Desktop Chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--ignore-certificate-errors'] }, viewport: { width: 1440, height: 900 } } },
    { name: 'Android Chromium', use: { ...devices['Pixel 7'], launchOptions: { args: ['--ignore-certificate-errors'] } } },
    { name: 'iPhone WebKit', use: { ...devices['iPhone 13'] } },
  ],
});
