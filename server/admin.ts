import { randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { AdminPage, AdminWorkspace, AuditEvent } from '../shared/admin.ts';
import { recordAudit } from './access.ts';
import { HttpError } from './errors.ts';
import { digest, hashPassword, verifyPassword } from './security.ts';
import { db, transaction } from './store.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS platform_admins (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS platform_sessions (
    token TEXT PRIMARY KEY, adminId TEXT NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS platform_sessions_expires ON platform_sessions(expires);
  CREATE INDEX IF NOT EXISTS platform_sessions_admin ON platform_sessions(adminId);
`);

const emailInput = z.string().trim().toLowerCase().pipe(z.email().max(150));
const loginInput = z.object({ email: emailInput, password: z.string().min(1).max(128) });
const pageInput = z.object({
  page: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const directoryInput = pageInput.extend({ q: z.string().trim().max(150).default('') });
const cookieName = 'open_paw_admin';
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: true, path: '/api/admin' };
const sessionAge = 8 * 60 * 60_000;

export async function provisionAdmin(email: string, password: string, reset = false) {
  const address = emailInput.safeParse(email);
  if (!address.success) throw new Error('Enter a valid admin email address (up to 150 characters).');
  if (!z.string().min(10).max(128).safeParse(password).success) throw new Error('Use a password of 10 to 128 characters.');
  const hash = await hashPassword(password);
  transaction(() => {
    const admin = db.prepare('SELECT id FROM platform_admins WHERE email = ?').get(address.data);
    if (reset) {
      if (!admin) throw new Error('No platform admin has that email address.');
      const id = String(admin.id);
      db.prepare('UPDATE platform_admins SET password = ? WHERE id = ?').run(hash, id);
      db.prepare('DELETE FROM platform_sessions WHERE adminId = ?').run(id);
      recordAudit('local-cli', 'admin.password_reset', null, address.data);
    } else {
      if (admin) throw new Error('That platform admin already exists. Use --reset to replace the password.');
      const id = randomUUID();
      db.prepare('INSERT INTO platform_admins (id, email, password) VALUES (?, ?, ?)').run(id, address.data, hash);
      recordAudit('local-cli', 'admin.created', null, address.data);
    }
  });
}

function sessionHash(req: Request) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)open_paw_admin=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token && digest(token);
}

function currentAdmin(req: Request) {
  const hash = sessionHash(req);
  return hash ? db.prepare(`SELECT a.id, a.email FROM platform_sessions s JOIN platform_admins a ON a.id = s.adminId
    WHERE s.token = ? AND s.expires > ?`).get(hash, Date.now()) as { id: string; email: string } | undefined : undefined;
}

function requireAdmin(req: Request) {
  const admin = currentAdmin(req);
  if (!admin) throw new HttpError(401, 'Sign in to the admin console.');
  return admin;
}

function pageBounds(request: z.infer<typeof pageInput>, total: number) {
  const page = Math.min(request.page, Math.max(1, Math.ceil(total / request.pageSize)));
  return { page, pageSize: request.pageSize, total };
}

export const adminRouter = Router();

adminRouter.post('/login', rateLimit({
  windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  skipSuccessfulRequests: true, message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' },
}), async (req, res) => {
  const { email, password } = loginInput.parse(req.body);
  const admin = db.prepare('SELECT id, password FROM platform_admins WHERE email = ?').get(email) as
    { id: string; password: string } | undefined;
  const verified = await verifyPassword(password, admin?.password);
  const mismatch = () => new HttpError(401, 'That email and password don’t match.');
  if (!verified || !admin) throw mismatch();

  const token = randomBytes(32).toString('hex');
  const oldToken = sessionHash(req);
  transaction(() => {
    // A CLI reset can finish while password verification is running.
    if (!db.prepare('SELECT 1 FROM platform_admins WHERE id = ? AND password = ?').get(admin.id, admin.password)) throw mismatch();
    if (oldToken) db.prepare('DELETE FROM platform_sessions WHERE token = ?').run(oldToken);
    db.prepare('DELETE FROM platform_sessions WHERE expires <= ?').run(Date.now());
    db.prepare('INSERT INTO platform_sessions (token, adminId, expires) VALUES (?, ?, ?)').run(digest(token), admin.id, Date.now() + sessionAge);
    recordAudit(email, 'admin.login', null);
  });
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionAge }).json({ email });
});

adminRouter.post('/logout', (req, res) => {
  const hash = sessionHash(req);
  if (hash) transaction(() => {
    const admin = currentAdmin(req);
    db.prepare('DELETE FROM platform_sessions WHERE token = ?').run(hash);
    if (admin) recordAudit(admin.email, 'admin.logout', null);
  });
  res.clearCookie(cookieName, cookieOptions).status(204).end();
});

adminRouter.get('/session', (req, res) => {
  const { email } = requireAdmin(req);
  res.json({ email });
});

adminRouter.get('/workspaces', (req, res) => {
  requireAdmin(req);
  const request = directoryInput.parse(req.query);
  const from = `FROM workspaces w LEFT JOIN accounts o ON o.workspaceId = w.id AND o.role = 'owner'`;
  const where = request.q ? `WHERE (w.name LIKE ? ESCAPE '!' OR w.slug LIKE ? ESCAPE '!' OR w.owner LIKE ? ESCAPE '!'
    OR o.email LIKE ? ESCAPE '!' OR w.id LIKE ? ESCAPE '!')` : '';
  const pattern = `%${request.q.replace(/[!%_]/g, '!$&')}%`;
  const search = request.q ? [pattern, pattern, pattern, pattern, pattern] : [];
  const count = db.prepare(`SELECT count(*) AS total ${from} ${where}`).get(...search)!;
  const bounds = pageBounds(request, Number(count.total));

  // Billing may not have been initialized on a self-hosted installation.
  const billing = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'billing'").get();
  const billingStatus = billing
    ? `COALESCE(b.status, CASE WHEN b.trialEnds > ? THEN 'trial' WHEN b.trialEnds IS NOT NULL THEN 'trial_ended' END)`
    : 'NULL';
  const rows = db.prepare(`SELECT w.id, w.name, w.slug, w.owner, w.demo, o.email AS ownerEmail,
    s.workspaceId IS NOT NULL AS suspended, ${billingStatus} AS billingStatus,
    (SELECT count(*) FROM accounts a WHERE a.workspaceId = w.id AND a.role = 'staff' AND a.active = 1) AS staffCount
    ${from} LEFT JOIN workspace_suspensions s ON s.workspaceId = w.id
    ${billing ? 'LEFT JOIN billing b ON b.workspaceId = w.id' : ''}
    ${where} ORDER BY w.name COLLATE NOCASE, w.id LIMIT ? OFFSET ?`)
    .all(...(billing ? [Date.now()] : []), ...search, bounds.pageSize, (bounds.page - 1) * bounds.pageSize) as
    (Omit<AdminWorkspace, 'demo' | 'suspended'> & { demo: number; suspended: number })[];
  const items = rows.map(row => ({ ...row, demo: Boolean(row.demo), suspended: Boolean(row.suspended) }));
  res.json({ ...bounds, items } satisfies AdminPage<AdminWorkspace>);
});

adminRouter.put('/workspaces/:id/suspension', (req, res) => {
  transaction(() => {
    const admin = requireAdmin(req);
    const { suspended } = z.object({ suspended: z.boolean() }).parse(req.body);
    const id = req.params.id;
    if (!db.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(id)) throw new HttpError(404, 'Workspace not found.');
    const result = suspended
      ? db.prepare('INSERT INTO workspace_suspensions (workspaceId) VALUES (?) ON CONFLICT(workspaceId) DO NOTHING').run(id)
      : db.prepare('DELETE FROM workspace_suspensions WHERE workspaceId = ?').run(id);
    if (suspended) db.prepare('DELETE FROM sessions WHERE workspaceId = ?').run(id);
    if (result.changes) recordAudit(admin.email, suspended ? 'workspace.suspended' : 'workspace.reactivated', id);
  });
  res.json({ suspended: req.body.suspended });
});

adminRouter.get('/audit', (req, res) => {
  requireAdmin(req);
  const request = pageInput.parse(req.query);
  const count = db.prepare('SELECT count(*) AS total FROM audit_events').get()!;
  const bounds = pageBounds(request, Number(count.total));
  const items = db.prepare(`SELECT id, at, actor, action, workspaceId, target FROM audit_events
    ORDER BY id DESC LIMIT ? OFFSET ?`).all(bounds.pageSize, (bounds.page - 1) * bounds.pageSize) as unknown as AuditEvent[];
  res.json({ ...bounds, items } satisfies AdminPage<AuditEvent>);
});
