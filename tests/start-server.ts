if (process.env.OPEN_PAW_DB !== ':memory:' || !process.env.OPEN_PAW_E2E_PASSWORD) {
  throw new Error('The browser test fixture requires its isolated in-memory database and test credentials.');
}
const { provisionAdmin } = await import('../server/admin.ts');
await provisionAdmin('operator@example.test', process.env.OPEN_PAW_E2E_PASSWORD);
await import('../server/index.ts');
export {};
