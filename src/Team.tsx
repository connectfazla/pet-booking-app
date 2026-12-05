import { ArrowRight, Copy, Mail, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { WorkspaceData } from '../shared/domain';
import { api, message } from './api';
import { Avatar, Brand, Btn, ErrorText, Field, Modal, SectionHeading, useSubmit } from './ui';
import './team.css';

type Invitation = { email: string; expires: number };
type TeamData = {
  members: { email: string; role: WorkspaceData['access']['role'] }[];
  invitations: (Invitation & { id: string })[];
};
type InviteResult = { url: string; delivery: 'manual' | 'sent' | 'failed' };
type Removal = { kind: 'invitation'; email: string; id: string } | { kind: 'member'; email: string };

function Expiry({ expires }: { expires: number }) {
  const date = new Date(expires);
  return <time dateTime={date.toISOString()}>{date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>;
}

function InviteLink({ invite }: { invite: InviteResult & { email: string } }) {
  const [copyStatus, setCopyStatus] = useState('');
  const link = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite.url);
      setCopyStatus('Invitation link copied.');
    } catch {
      link.current?.focus();
      link.current?.select();
      setCopyStatus('Select and copy the invitation link.');
    }
  }
  return <div className="team-invite-link">
    <p role="status">{invite.delivery === 'sent' ? `Invitation emailed to ${invite.email}.`
      : invite.delivery === 'failed' ? `Email delivery failed. Share this link with ${invite.email}.`
        : `Share this invitation link with ${invite.email}.`}</p>
    <Field label="Invitation link"><input ref={link} value={invite.url} readOnly onFocus={event => event.currentTarget.select()} /></Field>
    <div className="inline-actions"><Btn className="small" onClick={() => void copy()}><Copy size={15} /> Copy link</Btn>
      <span className="muted" role="status">{copyStatus}</span></div>
  </div>;
}

function ConfirmRemoval({ target, close, done, restoreFocus }: {
  target: Removal; close: () => void; done: () => void; restoreFocus: () => void;
}) {
  const { busy, error, submit } = useSubmit();
  const invitation = target.kind === 'invitation';
  const action = invitation ? 'Revoke invitation' : 'Remove staff member';
  return <Modal title={action} subtitle={invitation
    ? `The invitation link for ${target.email} will stop working.`
    : `${target.email} will lose access to this workspace and its client records.`}
    onClose={() => { if (!busy) close(); }} restoreFocus={restoreFocus}>
    <form className="modal-form" onSubmit={event => void submit(event, async () => {
      const path = invitation ? `/team/invitations/${encodeURIComponent(target.id)}` : `/team/members/${encodeURIComponent(target.email)}`;
      await api(path, { method: 'DELETE', body: {} });
      done();
    })}>
      <ErrorText error={error} />
      <div className="modal-actions">
        <Btn autoFocus onClick={close} disabled={busy}>Cancel</Btn>
        <Btn type="submit" className="danger" disabled={busy}>{busy ? 'Working…' : action}</Btn>
      </div>
    </form>
  </Modal>;
}

export function Team() {
  const [team, setTeam] = useState<TeamData>();
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [created, setCreated] = useState<(InviteResult & { email: string })>();
  const [target, setTarget] = useState<Removal>();
  const [notice, setNotice] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const { busy, error, submit } = useSubmit();

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    api<TeamData>('/team', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setTeam(result); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(message(error)); });
    return () => controller.abort();
  }, [revision]);

  function reload() {
    setTeam(undefined);
    setRevision(value => value + 1);
  }
  function confirm(removal: Removal, button: HTMLButtonElement) {
    opener.current = button;
    setTarget(removal);
  }
  return <>
    <SectionHeading title="Team" description="Invite staff and manage who can access your workspace." />
    <div className="team-layout">
      <section className="panel settings-form" aria-labelledby="invite-heading">
        <div><h2 id="invite-heading">Invite staff</h2><p className="muted">Staff can manage bookings and clients, view services, and share your published booking page.</p></div>
        <form className="team-invite-form" onSubmit={event => void submit(event, async form => {
          const email = String(form.get('email')).trim().toLowerCase();
          const result = await api<InviteResult>('/team/invitations', { method: 'POST', body: { email } });
          setCreated({ ...result, email });
          if (emailInput.current) emailInput.current.value = '';
          setNotice('');
          reload();
        })}>
          <Field label="Staff email"><input ref={emailInput} type="email" inputMode="email" autoComplete="off" name="email" maxLength={150} required placeholder="teammate@example.com" /></Field>
          <Btn type="submit" className="primary" disabled={busy}><UserPlus size={17} /> {busy ? 'Creating…' : 'Create invitation'}</Btn>
        </form>
        <ErrorText error={error} />
        {created && <InviteLink key={created.url} invite={created} />}
      </section>

      {team ? <div className="team-roster">
        <section className="panel" aria-labelledby="members-heading">
          <header className="panel-heading"><h2 id="members-heading">Members</h2></header>
          <ul className="team-list">{team.members.map(member => <li key={member.email}>
            <Avatar name={member.email} />
            <div className="team-person"><strong>{member.email}</strong><small>{member.role === 'owner' ? 'Workspace owner' : 'Staff member'}</small></div>
            {member.role === 'staff' && <Btn className="small" aria-label={`Remove ${member.email}`}
              onClick={event => confirm({ kind: 'member', email: member.email }, event.currentTarget)}>Remove</Btn>}
          </li>)}</ul>
        </section>

        <section className="panel" aria-labelledby="invites-heading">
          <header className="panel-heading"><h2 id="invites-heading">Pending invitations</h2></header>
          {team.invitations.length ? <ul className="team-list">{team.invitations.map(invite => <li key={invite.id}>
            <span className="tile-icon sand"><Mail size={17} aria-hidden="true" /></span>
            <div className="team-person"><strong>{invite.email}</strong><small>Expires <Expiry expires={invite.expires} /></small></div>
            <Btn className="small" aria-label={`Revoke invitation for ${invite.email}`}
              onClick={event => confirm({ kind: 'invitation', id: invite.id, email: invite.email }, event.currentTarget)}>Revoke</Btn>
          </li>)}</ul> : <p className="team-empty">No pending invitations.</p>}
        </section>
      </div> : loadError ? <div className="panel link-settings"><ErrorText error={loadError} /><Btn onClick={reload}>Try again</Btn></div>
        : <p className="muted" role="status">Loading team…</p>}
      <div role="status">{notice}</div>
    </div>
    {target && <ConfirmRemoval target={target} close={() => setTarget(undefined)}
      restoreFocus={() => (opener.current?.isConnected ? opener.current : emailInput.current)?.focus()}
      done={() => {
        if (target.kind === 'invitation' && created?.email === target.email) setCreated(undefined);
        setNotice(target.kind === 'invitation' ? `Invitation revoked for ${target.email}.` : `${target.email} was removed from the team.`);
        setTarget(undefined);
        reload();
      }} />}
  </>;
}

export function Join() {
  const { hash } = useLocation();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token') ?? '');
  const [invite, setInvite] = useState<(Invitation & { business: string })>();
  const [previewError, setPreviewError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const { busy, error, submit } = useSubmit();
  const navigate = useNavigate();
  useEffect(() => {
    if (hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }, [hash]);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setPreviewError('');
    api<Invitation & { business: string }>('/invitations/preview', { method: 'POST', body: { token }, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setInvite(result); })
      .catch(error => { if (!controller.signal.aborted) setPreviewError(message(error)); });
    return () => controller.abort();
  }, [token, attempt]);

  return <main className="auth-page">
    <section className="auth-main"><Brand />
      <div className="auth-form-wrap">
        <h1>{invite ? `Join ${invite.business}` : 'Workspace invitation'}</h1>
        {invite ? <>
          <p>You’ve been invited to join as a staff member. This invitation expires <Expiry expires={invite.expires} />.</p>
          <form className="auth-form" onSubmit={event => void submit(event, async form => {
            await api<WorkspaceData>('/invitations/accept', { method: 'POST', body: {
              token, email: form.get('email'), password: form.get('password'), agreedToTerms: form.get('agreedToTerms'),
            } });
            navigate('/app', { replace: true });
          })}>
            <Field label="Invited email"><input type="email" inputMode="email" name="email" autoComplete="email" required maxLength={150} defaultValue={invite.email} /></Field>
            <Field label="Password"><input type="password" name="password" autoComplete="new-password" required minLength={10} maxLength={128} placeholder="At least 10 characters" /></Field>
            <label className="check-line auth-consent"><input type="checkbox" name="agreedToTerms" required />
              <span>I accept the <Link to="/terms" target="_blank" rel="noopener">Terms</Link> and have read the <Link to="/privacy" target="_blank" rel="noopener">Privacy policy</Link>.</span>
            </label>
            <ErrorText error={error} />
            <Btn type="submit" className="primary" disabled={busy}>{busy ? 'Joining…' : 'Join workspace'} <ArrowRight size={17} /></Btn>
          </form>
        </> : !token ? <p>Open the invitation link from your workspace owner to join the team.</p>
          : previewError ? <><ErrorText error={previewError} /><Btn onClick={() => setAttempt(value => value + 1)}>Try again</Btn></>
            : <p role="status">Checking your invitation…</p>}
        <p className="auth-alternative"><Link to="/login">Back to sign in</Link></p>
      </div>
    </section>
    <aside className="auth-art" aria-hidden="true"><span /><img src="/images/hero-dog.webp" width="570" height="750" alt="" /></aside>
  </main>;
}
