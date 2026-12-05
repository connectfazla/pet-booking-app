import { ArrowRight, Building2, ChevronLeft, ChevronRight, History, LogOut, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AdminPage, AdminSession, AdminWorkspace, AuditEvent } from '../shared/admin';
import { ApiError, api, message } from './api';
import { Brand, Btn, Empty, ErrorText, Field, Modal, PageState, SectionHeading, useSubmit } from './ui';
import './admin.css';

const endedSession = (error: unknown) => error instanceof ApiError && error.status === 401;

function Login({ onLogin, notice }: { onLogin: (admin: AdminSession) => void; notice: string }) {
  const { submit, busy, error } = useSubmit();
  return <main className="admin-login">
    <Brand />
    <div className="panel admin-login-panel">
      <h1>Admin sign in</h1>
      <p>Use your platform admin account to manage this Open Paw installation.</p>
      {notice && <p role="status">{notice}</p>}
      <form className="auth-form" onSubmit={event => void submit(event, async form => {
        onLogin(await api<AdminSession>('/admin/login', {
          method: 'POST', body: { email: form.get('email'), password: form.get('password') },
        }));
      })}>
        <Field label="Admin email"><input name="email" type="email" autoComplete="username" required maxLength={150} /></Field>
        <Field label="Password"><input name="password" type="password" autoComplete="current-password" required maxLength={128} /></Field>
        <ErrorText error={error} />
        <Btn type="submit" className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={16} aria-hidden="true" /></Btn>
      </form>
    </div>
  </main>;
}

function useAdminPage<T>(path: string, onExpired: () => void) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ path: string; data?: AdminPage<T>; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    api<AdminPage<T>>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ path, data });
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (endedSession(error)) onExpired();
      else setResult({ path, error: message(error) });
    });
    return () => controller.abort();
  }, [path, version, onExpired]);
  return {
    data: result?.path === path ? result.data : undefined,
    error: result?.path === path ? result.error : undefined,
    refresh: () => setVersion(value => value + 1),
  };
}

function PageFallback({ error, refresh }: { error?: string; refresh: () => void }) {
  return <div className="admin-feedback">{error
    ? <><ErrorText error={error} /><Btn onClick={refresh}>Try again</Btn></>
    : <p>Loading…</p>}</div>;
}

function Pagination({ data, onPage }: { data: AdminPage<unknown>; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return <div className="admin-pagination">
    <span role="status">Page {data.page} of {pages}</span>
    <div className="inline-actions">
      <Btn className="small" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft size={16} aria-hidden="true" /> Previous</Btn>
      <Btn className="small" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>Next <ChevronRight size={16} aria-hidden="true" /></Btn>
    </div>
  </div>;
}

function AdminTable({ caption, headers, children }: { caption: string; headers: string[]; children: ReactNode }) {
  return <div className="table-wrap admin-table">
    <table><caption className="sr-only">{caption}</caption>
      <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return <td><span className="admin-mobile-label" aria-hidden="true">{label}</span><div>{children}</div></td>;
}

function readable(value: string) {
  const words = value.replace(/[._-]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function ChangeAccess({ workspace, close, restoreFocus, onSuccess, onExpired }: {
  workspace: AdminWorkspace; close: () => void; restoreFocus: () => void; onSuccess: () => void; onExpired: () => void;
}) {
  const { busy, error, submit } = useSubmit();
  const action = workspace.suspended ? 'Reactivate' : 'Suspend';
  return <Modal title={`${action} ${workspace.name}?`} subtitle={workspace.suspended
    ? 'Team members will be able to sign in again. Published booking pages will be available to customers.'
    : 'Team members will be signed out and customers will be unable to book. You can reactivate this workspace later.'}
    onClose={() => { if (!busy) close(); }} restoreFocus={restoreFocus}>
    <form className="modal-form" onSubmit={event => void submit(event, async () => {
      try {
        await api(`/admin/workspaces/${encodeURIComponent(workspace.id)}/suspension`, {
          method: 'PUT', body: { suspended: !workspace.suspended },
        });
        onSuccess();
      } catch (error) {
        if (endedSession(error)) onExpired();
        else throw error;
      }
    })}>
      <ErrorText error={error} />
      <div className="modal-actions"><Btn onClick={close} disabled={busy}>Cancel</Btn>
        <Btn type="submit" className={workspace.suspended ? 'primary' : 'danger'} disabled={busy}>{busy ? 'Saving…' : `${action} workspace`}</Btn></div>
    </form>
  </Modal>;
}

function Workspaces({ onExpired }: { onExpired: () => void }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminWorkspace>();
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { data, error, refresh } = useAdminPage<AdminWorkspace>(`/admin/workspaces?page=${page}&q=${encodeURIComponent(query)}`, onExpired);

  function filter(value: string) {
    setSearch(value);
    setQuery(value.trim());
    setPage(1);
    setNotice('');
  }

  return <>
    <SectionHeading title="Workspaces" description="Find a workspace and manage its access to Open Paw." />
    {notice && <p role="status" className="admin-notice">{notice}</p>}
    <section className="panel admin-directory">
      <form className="admin-search" role="search" aria-label="Workspaces" onSubmit={event => { event.preventDefault(); filter(search); }}>
        <Field label="Search workspaces"><input name="q" type="search" value={search} onChange={event => setSearch(event.target.value)}
          placeholder="Workspace, owner or email" maxLength={150} /></Field>
        <Btn type="submit"><Search size={16} aria-hidden="true" /> Search</Btn>
        {query && <Btn className="subtle" onClick={() => filter('')}>Clear</Btn>}
      </form>
      {!data ? <PageFallback error={error} refresh={refresh} /> : !data.items.length
        ? <Empty title={query ? 'No matching workspaces' : 'No workspaces yet'} description={query
          ? 'Try another workspace name, owner or email address.' : 'Workspaces will appear here when they are created.'} />
        : <>
          <AdminTable caption="Workspace directory" headers={['Workspace', 'Owner', 'Active staff', 'Billing', 'Access', 'Action']}>
            {data.items.map(workspace => <tr key={workspace.id}>
              <th scope="row">{workspace.name}<small>{workspace.slug}{workspace.demo && ' · Demo'}</small></th>
              <Cell label="Owner">{workspace.owner}<small>{workspace.ownerEmail}</small></Cell>
              <Cell label="Active staff">{workspace.staffCount}</Cell>
              <Cell label="Billing">{workspace.billingStatus ? readable(workspace.billingStatus) : 'Unavailable'}</Cell>
              <Cell label="Access"><span className={`status ${workspace.suspended ? 'status-pending' : 'status-confirmed'}`}>
                {workspace.suspended ? 'Suspended' : 'Active'}</span></Cell>
              <Cell label="Action"><Btn className="small" aria-label={`${workspace.suspended ? 'Reactivate' : 'Suspend'} ${workspace.name}`}
                onClick={event => { trigger.current = event.currentTarget; setSelected(workspace); }}>
                {workspace.suspended ? 'Reactivate' : 'Suspend'}</Btn></Cell>
            </tr>)}
          </AdminTable>
          <Pagination data={data} onPage={setPage} />
        </>}
    </section>
    {selected && <ChangeAccess workspace={selected} close={() => setSelected(undefined)} restoreFocus={() => trigger.current?.focus()}
      onExpired={onExpired} onSuccess={() => {
        setNotice(`${selected.name} ${selected.suspended ? 'reactivated' : 'suspended'}.`);
        setSelected(undefined);
        refresh();
      }} />}
  </>;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });

function AuditLog({ onExpired }: { onExpired: () => void }) {
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useAdminPage<AuditEvent>(`/admin/audit?page=${page}`, onExpired);
  return <>
    <SectionHeading title="Audit log" description="Review account and workspace activity, most recent first." />
    <section className="panel admin-directory">
      {!data ? <PageFallback error={error} refresh={refresh} /> : !data.items.length
        ? <Empty title="No audit events yet" description="Recorded activity will appear here." />
        : <>
          <AdminTable caption="Audit events" headers={['Action', 'Time', 'Actor', 'Workspace ID', 'Target']}>
            {data.items.map(event => <tr key={event.id}>
              <th scope="row">{readable(event.action)}</th>
              <Cell label="Time"><time dateTime={new Date(event.at).toISOString()}>{dateFormat.format(event.at)}</time></Cell>
              <Cell label="Actor">{event.actor}</Cell>
              <Cell label="Workspace ID">{event.workspaceId ?? 'Platform'}</Cell>
              <Cell label="Target">{event.target ?? '—'}</Cell>
            </tr>)}
          </AdminTable>
          <Pagination data={data} onPage={setPage} />
        </>}
    </section>
  </>;
}

export function AdminConsole() {
  const [admin, setAdmin] = useState<AdminSession | null>();
  const [view, setView] = useState<'workspaces' | 'audit'>('workspaces');
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const onExpired = useCallback(() => {
    setAdmin(null);
    setError('');
    setNotice('Your admin session has ended. Sign in again to continue.');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api<AdminSession>('/admin/session', { signal: controller.signal }).then(session => {
      if (!controller.signal.aborted) setAdmin(session);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (endedSession(error)) setAdmin(null);
      else setError(message(error));
    });
    return () => controller.abort();
  }, [version]);

  useEffect(() => {
    document.title = `${admin ? (view === 'audit' ? 'Audit log' : 'Workspaces') : 'Admin sign in'} · Open Paw`;
  }, [admin, view]);

  async function logout() {
    setSigningOut(true);
    setError('');
    try {
      await api('/admin/logout', { method: 'POST', body: {} });
      setNotice('');
      setAdmin(null);
    } catch (error) {
      setError(message(error));
    } finally {
      setSigningOut(false);
    }
  }

  if (admin === undefined) return <PageState title={error ? 'Unable to open the admin console' : 'Opening admin console'}
    description={error || undefined} retry={error ? () => setVersion(value => value + 1) : undefined} />;
  if (!admin) return <Login notice={notice} onLogin={session => { setView('workspaces'); setNotice(''); setAdmin(session); }} />;

  return <div className="admin-console">
    <a href="#admin-content" className="skip-link">Skip to content</a>
    <header className="admin-header">
      <div className="admin-brand"><Brand /><span>Admin console</span></div>
      <div className="admin-account"><span>{admin.email}</span>
        <Btn className="small" disabled={signingOut} onClick={() => void logout()}><LogOut size={16} aria-hidden="true" /> Sign out</Btn>
      </div>
    </header>
    <div className="admin-body">
      <nav className="admin-nav" aria-label="Admin console">
        <Btn aria-pressed={view === 'workspaces'} onClick={() => setView('workspaces')}><Building2 size={17} aria-hidden="true" /> Workspaces</Btn>
        <Btn aria-pressed={view === 'audit'} onClick={() => setView('audit')}><History size={17} aria-hidden="true" /> Audit log</Btn>
      </nav>
      <main id="admin-content" tabIndex={-1}>
        <ErrorText error={error} />
        {view === 'workspaces' ? <Workspaces onExpired={onExpired} /> : <AuditLog onExpired={onExpired} />}
      </main>
    </div>
  </div>;
}
