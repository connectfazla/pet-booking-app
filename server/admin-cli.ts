import { randomBytes } from 'node:crypto';

const [email, flag, ...extra] = process.argv.slice(2);
if (!email || email.startsWith('-') || (flag !== undefined && flag !== '--reset') || extra.length) {
  console.error('Usage: node --env-file-if-exists=.env --experimental-strip-types server/admin-cli.ts <email> [--reset]');
  process.exitCode = 1;
} else {
  try {
    const { provisionAdmin } = await import('./admin.ts');
    const password = randomBytes(32).toString('base64url');
    await provisionAdmin(email, password, flag === '--reset');
    console.log(flag ? 'Admin password reset. Previous sessions are signed out.' : 'Platform admin created.');
    console.log(`Password: ${password}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Unable to provision the platform admin.');
    process.exitCode = 1;
  }
}
