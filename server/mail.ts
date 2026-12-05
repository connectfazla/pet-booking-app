import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mailConfig, publicOrigin, recoveryEnabled } from './config.ts';
import { HttpError } from './errors.ts';
import { db, transaction } from './store.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS password_resets (
    token TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES accounts(email), expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS password_resets_email ON password_resets(email);
  CREATE TABLE IF NOT EXISTS support_requests (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL,
    topic TEXT NOT NULL, message TEXT NOT NULL, createdAt INTEGER NOT NULL, delivered INTEGER NOT NULL DEFAULT 0
  );
`);

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

async function mail(to: string, subject: string, text: string, idempotencyKey: string, replyTo?: string) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${mailConfig.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ from: mailConfig.from, to: [to], subject, text, reply_to: replyTo }),
    signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) throw new Error(`Email service returned HTTP ${response.status}`);
}

export async function sendPasswordReset(email: string) {
  if (!recoveryEnabled) throw new HttpError(503, 'Password recovery is unavailable. Contact support for help signing in.');
  if (!db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(email)) return;
  const token = randomBytes(32).toString('hex');
  const hash = digest(token);
  transaction(() => {
    db.prepare('DELETE FROM password_resets WHERE expires <= ?').run(Date.now());
    db.prepare('INSERT INTO password_resets VALUES (?, ?, ?)').run(hash, email, Date.now() + 30 * 60_000);
  });
  try {
    const url = new URL('/reset-password', publicOrigin);
    url.hash = new URLSearchParams({ token }).toString();
    await mail(email, 'Reset your Open Paw password', `Set a new password using this link. It expires after 30 minutes.\n\n${url}\n\nIf you did not request a password reset, you can ignore this email.`, hash);
  } catch (error) {
    db.prepare('DELETE FROM password_resets WHERE token = ?').run(hash);
    console.error('Open Paw password reset delivery failed:', error instanceof Error ? error.message : error);
  }
}

export function redeemPasswordReset(token: string, passwordHash: string) {
  return transaction(() => {
    const row = db.prepare(`SELECT a.email, a.workspaceId FROM password_resets r
      JOIN accounts a ON a.email = r.email WHERE r.token = ? AND r.expires > ?`)
      .get(digest(token), Date.now()) as { email: string; workspaceId: string } | undefined;
    if (!row) throw new HttpError(400, 'This reset link has expired or has already been used.');
    db.prepare('UPDATE accounts SET password = ? WHERE email = ?').run(passwordHash, row.email);
    db.prepare('DELETE FROM password_resets WHERE email = ?').run(row.email);
    db.prepare('DELETE FROM sessions WHERE workspaceId = ?').run(row.workspaceId);
  });
}

export async function saveSupportRequest(input: { name: string; email: string; topic: string; message: string }) {
  const id = randomUUID();
  db.prepare('INSERT INTO support_requests (id, name, email, topic, message, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, input.name, input.email, input.topic, input.message, Date.now());
  if (mailConfig.key && mailConfig.from && mailConfig.support) {
    try {
      await mail(mailConfig.support, `Open Paw support: ${input.topic}`,
        `Request ${id}\nFrom: ${input.name} <${input.email}>\n\n${input.message}`, id, input.email);
      db.prepare('UPDATE support_requests SET delivered = 1 WHERE id = ?').run(id);
    } catch (error) {
      console.error('Open Paw support notification failed:', error instanceof Error ? error.message : error);
    }
  }
  return id;
}
