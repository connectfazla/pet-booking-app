import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import type { WorkspaceAccess } from '../shared/domain.ts';
import { publicOrigin } from './config.ts';
import { HttpError } from './errors.ts';
import { digest } from './security.ts';
import { db, transaction, workspaceById } from './store.ts';
import type { Tenant } from './store.ts';

transaction(() => {
  const accountColumns = db.prepare('PRAGMA table_info(accounts)').all();
  if (!accountColumns.some(column => column.name === 'role')) {
    db.exec("ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','staff'))");
  }
  if (!accountColumns.some(column => column.name === 'active')) {
    db.exec('ALTER TABLE accounts ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))');
  }
  if (!db.prepare('PRAGMA table_info(sessions)').all().some(column => column.name === 'accountEmail')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN accountEmail TEXT REFERENCES accounts(email);
      UPDATE sessions SET accountEmail = (SELECT email FROM accounts WHERE accounts.workspaceId = sessions.workspaceId AND role = 'owner');`);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS sessions_account ON sessions(accountEmail);
    CREATE INDEX IF NOT EXISTS accounts_workspace ON accounts(workspaceId);
    CREATE TABLE IF NOT EXISTS workspace_suspensions (
      workspaceId TEXT PRIMARY KEY REFERENCES workspaces(id)
    );
    CREATE TABLE IF NOT EXISTS invitations (
      id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id), email TEXT NOT NULL,
      tokenHash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL, UNIQUE(workspaceId,email)
    );
    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
      workspaceId TEXT REFERENCES workspaces(id), target TEXT
    );`);
});

export function recordAudit(actor: string, action: string, workspaceId: string | null, target?: string) {
  db.prepare('INSERT INTO audit_events(at,actor,action,workspaceId,target) VALUES(?,?,?,?,?)')
    .run(Date.now(), actor, action, workspaceId, target ?? null);
}

export const secureCookies = publicOrigin?.startsWith('https:') || process.env.NODE_ENV === 'production';
const options = { httpOnly: true, sameSite: 'lax' as const, secure: secureCookies, path: '/' };
const cookie = 'pawdesk_session';
const age = 14 * 24 * 60 * 60 * 1000;

function token(req: Request) {
  return req.headers.cookie?.match(/(?:^|;\s*)pawdesk_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export function isSuspended(id: string) {
  return Boolean(db.prepare('SELECT 1 FROM workspace_suspensions WHERE workspaceId = ?').get(id));
}

function identify(workspace: Tenant, email: string | null) {
  if (isSuspended(workspace.id)) throw new HttpError(403, 'This workspace is suspended. Contact the platform operator.');
  if (!email && workspace.demo) return { ...workspace, access: { role: 'owner' as const, email: null } };
  const account = db.prepare('SELECT role, email FROM accounts WHERE workspaceId = ? AND email = ? AND active = 1')
    .get(workspace.id, email) as WorkspaceAccess | undefined;
  if (!account) throw new HttpError(401, 'Sign in to open your workspace.');
  return { ...workspace, access: account };
}

export function currentWorkspace(req: Request) {
  const raw = token(req);
  if (!raw) return;
  const session = db.prepare('SELECT workspaceId, accountEmail FROM sessions WHERE token = ? AND expires > ?')
    .get(digest(raw), Date.now()) as { workspaceId: string; accountEmail: string | null } | undefined;
  const workspace = session && workspaceById(session.workspaceId);
  return workspace && identify(workspace, session!.accountEmail);
}

export function requireWorkspace(req: Request) {
  const workspace = currentWorkspace(req);
  if (!workspace) throw new HttpError(401, 'Sign in to open your workspace.');
  return workspace;
}

export function requireOwner(req: Request) {
  const workspace = requireWorkspace(req);
  if (workspace.access.role !== 'owner') throw new HttpError(403, 'Only the workspace owner can do that.');
  return workspace;
}

export function setSession(req: Request, res: Response, workspace: Tenant, email: string | null) {
  const principal = identify(workspace, email);
  const raw = randomBytes(32).toString('hex');
  const previous = token(req);
  transaction(() => {
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    if (previous) db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(previous));
    db.prepare('INSERT INTO sessions(token,workspaceId,expires,accountEmail) VALUES(?,?,?,?)')
      .run(digest(raw), workspace.id, Date.now() + age, email);
  });
  res.cookie(cookie, raw, { ...options, maxAge: age });
  return principal;
}

export function clearSession(req: Request, res: Response) {
  const raw = token(req);
  if (raw) db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(raw));
  res.clearCookie(cookie, options);
}
