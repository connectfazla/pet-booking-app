import { randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { termsRevision } from '../shared/site.ts';
import { isSuspended, recordAudit, requireOwner, setSession } from './access.ts';
import { mailConfig, publicOrigin } from './config.ts';
import { HttpError } from './errors.ts';
import { mail } from './mail.ts';
import { digest, hashPassword } from './security.ts';
import { db, transaction, workspaceById, workspaceData } from './store.ts';

export const teamRouter = Router();
const email = z.string().trim().toLowerCase().pipe(z.email().max(150));
const token = z.string().regex(/^[a-f0-9]{64}$/, 'Use the full invitation link.');
const tokenInput = z.object({ token });
const acceptInput = tokenInput.extend({
  email, password: z.string().min(10, 'Use at least 10 characters.').max(128),
  agreedToTerms: z.literal('on', { error: 'Accept the Terms to join this workspace.' }),
});
const inviteLimit = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many invitations. Try again later.' } });

function teamOwner(req: Request) {
  const workspace = requireOwner(req);
  if (workspace.demo || !workspace.access.email) throw new HttpError(403, 'Create a business workspace to invite staff.');
  return { workspaceId: workspace.id, actor: workspace.access.email, name: workspace.name };
}

function readInvitation(raw: string) {
  const invite = db.prepare(`SELECT i.id, i.email, i.expires, i.workspaceId, w.name AS business
    FROM invitations i JOIN workspaces w ON w.id = i.workspaceId WHERE i.tokenHash = ? AND i.expires > ?`)
    .get(digest(raw), Date.now()) as { id: string; email: string; expires: number; workspaceId: string; business: string } | undefined;
  if (!invite || isSuspended(invite.workspaceId)) throw new HttpError(404, 'This invitation is unavailable or has expired.');
  return invite;
}

teamRouter.get('/team', (req, res) => {
  const { workspaceId } = teamOwner(req);
  const members = db.prepare("SELECT email,role FROM accounts WHERE workspaceId = ? AND active = 1 ORDER BY role, email").all(workspaceId);
  const invitations = db.prepare('SELECT id,email,expires FROM invitations WHERE workspaceId = ? AND expires > ? ORDER BY email')
    .all(workspaceId, Date.now());
  res.json({ members, invitations });
});

teamRouter.post('/team/invitations', inviteLimit, async (req, res) => {
  const { workspaceId, actor, name } = teamOwner(req);
  const { email: address } = z.object({ email }).parse(req.body);
  const raw = randomBytes(32).toString('hex');
  const link = new URL('/join', publicOrigin ?? `${req.protocol}://${req.get('host')}`);
  link.hash = new URLSearchParams({ token: raw }).toString();
  const id = randomUUID();
  transaction(() => {
    if (db.prepare('SELECT 1 FROM accounts WHERE workspaceId = ? AND email = ? AND active = 1').get(workspaceId, address)) {
      throw new HttpError(409, 'This person already belongs to the workspace.');
    }
    db.prepare('DELETE FROM invitations WHERE expires <= ?').run(Date.now());
    db.prepare(`INSERT INTO invitations(id,workspaceId,email,tokenHash,expires) VALUES(?,?,?,?,?)
      ON CONFLICT(workspaceId,email) DO UPDATE SET id=excluded.id,tokenHash=excluded.tokenHash,expires=excluded.expires`)
      .run(id, workspaceId, address, digest(raw), Date.now() + 7 * 86400_000);
    recordAudit(actor, 'staff.invited', workspaceId, address);
  });
  let delivery = 'manual';
  if (publicOrigin && mailConfig.key && mailConfig.from) {
    try {
      await mail(address, 'Your Open Paw staff invitation',
        `The owner of ${name} invited you to join their workspace. This link expires in seven days.\n\n${link.href}`, id);
      delivery = 'sent';
    } catch {
      delivery = 'failed';
    }
  }
  res.status(201).json({ url: link.href, delivery });
});

teamRouter.delete('/team/invitations/:id', (req, res) => {
  const { workspaceId, actor } = teamOwner(req);
  transaction(() => {
    const removed = db.prepare('DELETE FROM invitations WHERE id = ? AND workspaceId = ? RETURNING email')
      .get(String(req.params.id), workspaceId) as { email: string } | undefined;
    if (!removed) throw new HttpError(404, 'Invitation not found.');
    recordAudit(actor, 'staff.invitation_revoked', workspaceId, removed.email);
  });
  res.status(204).end();
});

teamRouter.delete('/team/members/:email', (req, res) => {
  const { workspaceId, actor } = teamOwner(req);
  const address = email.parse(req.params.email);
  transaction(() => {
    const removed = db.prepare("UPDATE accounts SET active = 0 WHERE workspaceId = ? AND email = ? AND role = 'staff' AND active = 1")
      .run(workspaceId, address);
    if (!removed.changes) throw new HttpError(404, 'Active staff member not found.');
    db.prepare('DELETE FROM sessions WHERE accountEmail = ?').run(address);
    db.prepare('DELETE FROM password_resets WHERE email = ?').run(address);
    db.prepare('DELETE FROM invitations WHERE workspaceId = ? AND email = ?').run(workspaceId, address);
    recordAudit(actor, 'staff.removed', workspaceId, address);
  });
  res.status(204).end();
});

teamRouter.post('/invitations/preview', (req, res) => {
  const { business, email, expires } = readInvitation(tokenInput.parse(req.body).token);
  res.json({ business, email, expires });
});

teamRouter.post('/invitations/accept', inviteLimit, async (req, res) => {
  const input = acceptInput.parse(req.body);
  const invite = readInvitation(input.token);
  if (invite.email !== input.email) throw new HttpError(400, 'Enter the email address on the invitation.');
  const password = await hashPassword(input.password);
  const workspace = transaction(() => {
    // Revalidate after password hashing: another request may have accepted or revoked the invitation.
    const current = readInvitation(input.token);
    const joined = db.prepare(`INSERT INTO accounts(email,password,workspaceId,role,active) VALUES(?,?,?,'staff',1)
      ON CONFLICT(email) DO UPDATE SET password=excluded.password,workspaceId=excluded.workspaceId,active=1
      WHERE accounts.active = 0 AND accounts.role = 'staff'`).run(input.email, password, current.workspaceId);
    if (!joined.changes) throw new HttpError(409, 'This email already has an active workspace account.');
    db.prepare('DELETE FROM invitations WHERE id = ?').run(current.id);
    db.prepare('DELETE FROM password_resets WHERE email = ?').run(input.email);
    db.prepare('DELETE FROM sessions WHERE accountEmail = ?').run(input.email);
    db.prepare('INSERT OR IGNORE INTO agreements(email,revision,acceptedAt) VALUES(?,?,?)').run(input.email, termsRevision, Date.now());
    recordAudit(input.email, 'staff.joined', current.workspaceId);
    return workspaceById(current.workspaceId)!;
  });
  res.status(201).json(workspaceData(setSession(req, res, workspace, input.email)));
});
