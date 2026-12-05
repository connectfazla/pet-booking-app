import {
  ArrowRight, ArrowUpRight, Bell, Building2, CalendarDays, ChevronRight, ClipboardList, CreditCard, Download,
  ExternalLink, LayoutGrid, Ellipsis, PawPrint, Scissors, Search, Settings2, Users, WifiOff, X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { formatDate, localDateTime } from '../shared/domain';
import type { Booking, Service, WorkspaceData } from '../shared/domain';
import { initialSite, marketingPages, trialDays } from '../shared/site';
import type { BillingInfo, MarketingPath, SiteConfig } from '../shared/site';
import { ApiError, api, bookingPath, copyBookingLink, message } from './api';
import { AdminConsole } from './AdminConsole';
import { Billing } from './Billing';
import { Marketing } from './Marketing';
import { Recovery } from './Recovery';
import { PublicBooking, WorkspaceBookingForm } from './Booking';
import { Bookings, Calendar, Overview } from './Dashboard';
import { Account, BookingDetails, ClientForm, Clients, ServiceForm, Services, Settings } from './Manage';
import { Join, Team } from './Team';
import { Avatar, Brand, Btn, Empty, ErrorText, Field, IconButton, Modal, PageState, Status, installHelp, useSubmit } from './ui';

const navigation = [
  { to: '/app', label: 'Overview', icon: LayoutGrid },
  { to: '/app/bookings', label: 'Bookings', icon: ClipboardList },
  { to: '/app/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/app/clients', label: 'Clients & pets', icon: PawPrint },
  { to: '/app/services', label: 'Services', icon: Scissors },
];

type Overlay =
  | { type: 'booking'; date?: string; existing?: Booking }
  | { type: 'details'; id: string }
  | { type: 'service'; service?: Service }
  | { type: 'client' | 'search' | 'install' | 'menu' };

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const change = () => setOnline(navigator.onLine);
    window.addEventListener('online', change);
    window.addEventListener('offline', change);
    return () => {
      window.removeEventListener('online', change);
      window.removeEventListener('offline', change);
    };
  }, []);
  return online;
}

function useInstall() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches);
  useEffect(() => {
    const keep = (event: Event) => { event.preventDefault(); setPrompt(event as InstallEvent); };
    const clear = () => { setPrompt(null); setInstalled(true); };
    window.addEventListener('beforeinstallprompt', keep);
    window.addEventListener('appinstalled', clear);
    return () => {
      window.removeEventListener('beforeinstallprompt', keep);
      window.removeEventListener('appinstalled', clear);
    };
  }, []);
  return {
    installed,
    prompt: prompt ? async () => {
      setPrompt(null);
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome === 'accepted') setInstalled(true);
    } : null,
  };
}

const oldWorkspacePaths = ['/bookings', '/calendar', '/clients', '/services', '/settings'];
const pageTitles: Record<string, string> = {
  '/signup': 'Create a workspace', '/login': 'Sign in', '/join': 'Join your team', '/admin': 'Admin console',
};

function PageMetadata({ page }: { page?: MarketingPath }) {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const title = pathname.startsWith('/app') ? 'Workspace' : pageTitles[pathname.replace(/\/+$/, '')];
    document.title = page ? marketingPages[page].title : title ? `${title} — Open Paw` : 'Open Paw · Pet Care Booking';
    if (page) document.querySelector('meta[name="description"]')?.setAttribute('content', marketingPages[page].description);
    if (hash && !['/join', '/reset-password'].includes(pathname.replace(/\/+$/, ''))) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [page, pathname, hash]);
  return null;
}

export function App() {
  const online = useOnline();
  const install = useInstall();
  const { pathname, search, key } = useLocation();
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const page = Object.hasOwn(marketingPages, normalized) ? normalized as MarketingPath : undefined;
  const [site, setSite] = useState<SiteConfig>(() => {
    const embedded = document.getElementById('open-paw-site')?.textContent;
    return embedded ? JSON.parse(embedded) as SiteConfig : initialSite;
  });
  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    void api<SiteConfig>('/site', { signal: controller.signal }).then(setSite).catch(() => undefined);
    return () => controller.abort();
  }, [online]);
  return <>
    <PageMetadata page={page} />
    {!online && <div className="offline-banner" role="status"><WifiOff size={16} /> You’re offline. Reconnect to load or change bookings.</div>}
    <Routes>
      <Route path="/book/:slug" element={<PublicBooking online={online} />} />
      <Route path="/login" element={<Auth key="login" site={site} />} />
      <Route path="/signup" element={<Auth key="signup" signup site={site} />} />
      <Route path="/join" element={<Join key={key} />} />
      <Route path="/admin" element={<AdminConsole />} />
      <Route path="/forgot-password" element={<Recovery key="forgot" enabled={site.recoveryEnabled} />} />
      <Route path="/reset-password" element={<Recovery key="reset" reset enabled={site.recoveryEnabled} />} />
      <Route path="/demo" element={<Demo />} />
      <Route path="/app/*" element={<WorkspaceShell online={online} site={site} install={install} />} />
      {oldWorkspacePaths.map(path => <Route key={path} path={path} element={<Navigate to={`/app${path}${search}`} replace />} />)}
      <Route path="*" element={<Marketing page={page} site={site} />} />
    </Routes>
  </>;
}

function Demo() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api('/demo', { method: 'POST', body: {}, signal: controller.signal })
      .then(() => { if (!controller.signal.aborted) navigate('/app', { replace: true }); })
      .catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [navigate, retry]);
  return <PageState title={error ? 'Demo unavailable' : 'Opening the demo…'} description={error || undefined}
    retry={error ? () => setRetry(count => count + 1) : undefined} />;
}

function Auth({ signup = false, site }: { signup?: boolean; site: SiteConfig }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const { busy, error, submit } = useSubmit();
  const interval = params.get('interval');
  const next = params.get('next') ?? '';
  const afterLogin = /^\/app(?:\/[a-z-]+)?(?:\?[^#]*)?$/.test(next) ? next : '/app';
  return <main className="auth-page">
    <section className="auth-main">
      <Brand />
      <div className="auth-form-wrap">
        <h1>{signup ? 'Create your workspace' : 'Welcome back'}</h1>
        <p>{signup ? site.billingEnabled ? `Start your ${trialDays}-day trial. No payment details required.` : 'Set up booking for your pet-care business.' : 'Sign in to manage your pet-care business.'}</p>
        <form className="auth-form" onSubmit={event => void submit(event, async form => {
          const fields = Object.fromEntries(form);
          await api(signup ? '/auth/signup' : '/auth/login', {
            method: 'POST', body: { ...fields, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' },
          });
          const destination = signup && site.billingEnabled && (interval === 'month' || interval === 'year')
            ? `/app/billing?interval=${interval}` : afterLogin;
          navigate(destination, { replace: true });
        })}>
          {signup && <>
            <Field label="Business name"><input name="business" required maxLength={80} autoComplete="organization" placeholder="Your pet-care business" /></Field>
            <Field label="Your name"><input name="owner" required maxLength={80} autoComplete="name" placeholder="Full name" /></Field>
          </>}
          <Field label="Email"><input name="email" type="email" required maxLength={150} autoComplete="email" placeholder="you@example.com" /></Field>
          <Field label="Password"><input name="password" type="password" required minLength={signup ? 10 : undefined}
            maxLength={128} autoComplete={signup ? 'new-password' : 'current-password'} placeholder={signup ? 'At least 10 characters' : 'Your password'} /></Field>
          {!signup && <Link className="auth-forgot" to={site.recoveryEnabled ? '/forgot-password' : '/help#contact'}>
            {site.recoveryEnabled ? 'Forgot password?' : 'Need help signing in?'}
          </Link>}
          {signup && <label className="check-line auth-consent"><input type="checkbox" name="agreedToTerms" required />
            <span>I accept the <Link to="/terms" target="_blank" rel="noopener">Terms</Link> and have read the <Link to="/privacy" target="_blank" rel="noopener">Privacy policy</Link>.</span>
          </label>}
          <ErrorText error={error || (!signup && state?.accessError) || ''} />
          <Btn className="primary" type="submit" disabled={busy}>
            {busy ? 'Working…' : signup ? 'Create workspace' : 'Sign in'} <ArrowRight size={18} />
          </Btn>
        </form>
        <p className="auth-alternative">{signup ? 'Already have a workspace?' : 'New to Open Paw?'} <Link to={signup ? '/login' : '/signup'}>{signup ? 'Sign in' : 'Create a workspace'}</Link></p>
        {site.demoEnabled && <Link className="button subtle demo-button" to="/demo">Explore the demo <ArrowUpRight size={16} /></Link>}
      </div>
    </section>
    <aside className="auth-art" aria-hidden="true"><span /><img src="/images/hero-dog.webp" width="570" height="750" alt="" /></aside>
  </main>;
}

function WorkspaceNav({ close, data, onInstall, installed, showBilling }: {
  close?: () => void; data: WorkspaceData; onInstall: () => void; installed: boolean; showBilling: boolean;
}) {
  const { workspace, access } = data;
  const owner = access.role === 'owner';
  return <nav className="workspace-nav" aria-label="Workspace">
    <div className="nav-group"><p>Workspace</p>
      {navigation.map(({ to, label, icon: Icon }) => <NavLink to={to} key={to} end={to === '/app'} onClick={close}><Icon size={19} strokeWidth={1.85} /> {label}</NavLink>)}
      {owner && !workspace.demo && <NavLink to="/app/team" onClick={close}><Users size={19} /> Team</NavLink>}
    </div>
    <div className="nav-group nav-tools"><p>Tools</p>
      {workspace.published && <Link to={bookingPath(workspace.slug)} target="_blank" rel="noopener" onClick={close}><ExternalLink size={18} /> Online booking <ArrowUpRight size={14} className="nav-end" /></Link>}
      {showBilling && <NavLink to="/app/billing" onClick={close}><CreditCard size={18} /> Billing</NavLink>}
      <NavLink to="/app/settings" onClick={close}><Settings2 size={19} /> {owner ? 'Settings' : 'Account'}</NavLink>
      {!installed && <button type="button" onClick={onInstall}><Download size={18} /> Install app</button>}
    </div>
  </nav>;
}

function Sidebar({ data, onInstall, installed, showBilling }: { data: WorkspaceData; onInstall: () => void; installed: boolean; showBilling: boolean }) {
  const { workspace, access } = data;
  const owner = access.role === 'owner';
  const accountName = owner ? workspace.owner : access.email ?? 'Staff member';
  return <aside className="sidebar">
    <div className="sidebar-brand"><Brand to="/app" /></div>
    <Link className="workspace-chip" to="/app/settings" aria-label={`${owner ? 'Settings' : 'Account'} for ${workspace.name}`} title={workspace.name}>
      <span className="workspace-mark"><Building2 size={18} /></span>
      <span className="workspace-chip-text"><strong>{workspace.name}</strong><small>{workspace.demo ? 'Demo workspace' : 'Business workspace'}</small></span>
      <ChevronRight className="workspace-chevron" size={13} />
    </Link>
    <WorkspaceNav data={data} onInstall={onInstall} installed={installed} showBilling={showBilling} />
    <div className="sidebar-bottom">
      {workspace.demo && <div className="demo-card"><span className="demo-icon"><PawPrint size={18} /></span><div><strong>Make it yours</strong>
        <Link to="/signup">Create a workspace <ArrowUpRight size={13} /></Link></div></div>}
      <Link to="/app/settings" className="sidebar-user" aria-label={`Account settings for ${accountName}`}>
        <Avatar name={accountName} /><span><strong>{accountName}</strong><small>{owner ? 'Workspace owner' : 'Staff member'}</small></span><ChevronRight size={16} className="muted" />
      </Link>
    </div>
  </aside>;
}

function GlobalSearch({ data, inspect }: { data: WorkspaceData; inspect: (booking: Booking) => void }) {
  const [query, setQuery] = useState('');
  const filtered = [...data.bookings].reverse()
    .filter(booking => `${booking.client} ${booking.pet} ${booking.service}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);
  return <div className="modal-form">
    <Field label="Pet, client, or service"><input type="search" autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Search bookings…" /></Field>
    {filtered.length ? <div className="search-results">{filtered.map(booking => <button type="button" className="search-result" key={booking.id} onClick={() => inspect(booking)}>
      <Avatar name={booking.pet} photo={data.workspace.demo} /><span><strong>{booking.pet} · {booking.service}</strong>
        <small>{booking.client} · {formatDate(booking.date, { dateStyle: 'medium' })}</small></span><Status status={booking.status} />
    </button>)}</div> : <p className="muted">No matching bookings.</p>}
  </div>;
}

function WorkspaceShell({ online, site, install }: { online: boolean; site: SiteConfig; install: ReturnType<typeof useInstall> }) {
  const [data, setData] = useState<WorkspaceData>();
  const [billing, setBilling] = useState<BillingInfo>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [overlay, setOverlay] = useState<Overlay>();
  const [toast, setToast] = useState('');
  const freshness = useRef(0);
  const opener = useRef<HTMLElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const workspaceReady = Boolean(data);
  const owner = data?.access.role === 'owner';
  const close = () => setOverlay(undefined);

  const accessLost = useCallback((error: unknown) => {
    if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 403)) return false;
    freshness.current++;
    setData(undefined);
    setBilling(undefined);
    setOverlay(undefined);
    setToast('');
    const next = location.pathname + location.search;
    void navigate(`/login?next=${encodeURIComponent(next)}`, {
      replace: true, state: { accessError: error.status === 403 ? message(error) : '' },
    });
    return true;
  }, [navigate, location.pathname, location.search]);

  useEffect(() => {
    if (!online || workspaceReady) return;
    const controller = new AbortController();
    setError('');
    api<WorkspaceData>('/workspace', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(error => {
        if (!controller.signal.aborted && !accessLost(error)) setError(message(error));
      });
    return () => controller.abort();
  }, [attempt, online, accessLost, workspaceReady]);

  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 4300); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => { setOverlay(undefined); }, [location.pathname, location.search]);

  const wasOnline = useRef(online);
  const workspaceSlug = data?.workspace.slug;
  useEffect(() => {
    setBilling(undefined);
    if (!workspaceSlug || !online || !owner) return;
    const controller = new AbortController();
    void api<BillingInfo>('/billing', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setBilling(result); }).catch(() => undefined);
    return () => controller.abort();
  }, [workspaceSlug, online, owner]);

  const refreshBilling = useCallback(async () => {
    const result = await api<BillingInfo>('/billing/refresh', { method: 'POST', body: {} });
    setBilling(result);
    return result;
  }, []);

  const refresh = useCallback(async (notice?: string) => {
    const request = ++freshness.current;
    try {
      const result = await api<WorkspaceData>('/workspace');
      if (request === freshness.current) {
        setData(result);
        if (notice) setToast(notice);
      }
    } catch (error) {
      if (request === freshness.current && !accessLost(error) && notice) {
        setToast(`${notice} The workspace could not refresh.`);
      }
    }
  }, [accessLost]);

  useEffect(() => () => { freshness.current++; }, []);

  useEffect(() => {
    if (online && !wasOnline.current && workspaceReady) void refresh();
    wasOnline.current = online;
  }, [workspaceReady, online, refresh]);

  useEffect(() => {
    if (!workspaceReady || !online) return;
    const onFocus = () => { if (document.visibilityState === 'visible') void refresh(); };
    const timer = window.setInterval(onFocus, 60_000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [workspaceReady, online, refresh]);

  useEffect(() => {
    if (!workspaceReady) return;
    const search = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.repeat) {
        event.preventDefault();
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setOverlay({ type: 'search' });
      }
    };
    window.addEventListener('keydown', search);
    return () => window.removeEventListener('keydown', search);
  }, [workspaceReady]);

  if (!data) {
    if (!online) return <PageState title="You’re offline" description="Reconnect to open your workspace." />;
    return error ? <PageState title="Couldn’t open Open Paw" description={error} retry={() => setAttempt(value => value + 1)} />
      : <PageState title="Opening your workspace…" />;
  }

  const { workspace } = data;
  const { date: today } = localDateTime(workspace.timezone);
  const isBilling = location.pathname.startsWith('/app/billing');
  const section = navigation.find(item => item.to === location.pathname)?.label
    ?? (isBilling ? 'Billing' : location.pathname.startsWith('/app/team') ? 'Team' : owner ? 'Settings' : 'Account');
  const showBilling = owner && !workspace.demo && (billing?.enabled ?? site.billingEnabled);
  const pending = data.bookings.filter(booking => booking.status === 'pending').length;
  const dashboardActions = {
    newBooking: (date?: string) => {
      if (owner && billing?.enabled && !billing.access) void navigate('/app/billing');
      else setOverlay({ type: 'booking', date });
    },
    inspect: (booking: Booking) => setOverlay({ type: 'details', id: booking.id }),
  };
  const copy = () => {
    void copyBookingLink(workspace.slug).then(() => setToast('Booking link copied.'))
      .catch(() => setToast('Couldn’t copy the link. Open the booking page to copy its address.'));
  };
  const save = (next: WorkspaceData, notice: string) => {
    freshness.current++;
    setData(next);
    close();
    setToast(notice);
  };
  const change = (notice: string) => {
    close();
    void refresh(notice);
  };
  const signOut = async () => {
    await api('/auth/logout', { method: 'POST', body: {} });
    navigate('/login', { replace: true });
  };
  const details = overlay?.type === 'details' ? data.bookings.find(booking => booking.id === overlay.id) : undefined;
  const openInstall = () => setOverlay({ type: 'install' });

  const restoreFocus = () => {
    const target = opener.current?.isConnected && opener.current !== document.body ? opener.current : document.getElementById('main-content');
    target?.focus({ preventScroll: true });
  };

  return <div className="app-shell" onClickCapture={event => {
    if (!overlay && event.target instanceof Element) opener.current = event.target.closest<HTMLElement>('button, a');
  }}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Sidebar data={data} onInstall={openInstall} installed={install.installed} showBilling={showBilling} />
    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumb" aria-label="Current section"><span>Workspace</span><ChevronRight size={14} /><strong>{section}</strong></div>
        <div className="mobile-brand"><Brand to="/app" /></div>
        <div className="top-actions">
          <button type="button" className="top-search" aria-label="Search bookings" onClick={() => setOverlay({ type: 'search' })}>
            <Search size={17} /><span>Search bookings…</span><kbd>⌘ K</kbd>
          </button>
          <Link to="/app/bookings?status=pending" className="icon-button notifications" aria-label={`Booking requests, ${pending} pending`} title="Booking requests">
            <Bell size={19} />{pending > 0 && <i />}
          </Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="workspace-main">
        {owner && billing?.enabled && !billing.access && !isBilling && <div className="billing-notice" role="status">
          Your workspace can still manage existing appointments. Subscribe to take new bookings.
          <Link className="button small" to="/app/billing">Open billing <ArrowRight size={15} /></Link>
        </div>}
        <Routes>
          <Route index element={<Overview data={data} today={today} {...dashboardActions} copyLink={copy} />} />
          <Route path="bookings" element={<Bookings data={data} {...dashboardActions} />} />
          <Route path="calendar" element={<Calendar data={data} today={today} {...dashboardActions} />} />
          <Route path="clients" element={<Clients data={data} addClient={() => setOverlay({ type: 'client' })} />} />
          <Route path="services" element={<Services data={data} edit={owner ? service => setOverlay({ type: 'service', service }) : undefined} />} />
          <Route path="settings" element={owner ? <Settings workspace={workspace} save={save} copyLink={copy} signOut={signOut} />
            : <Account workspace={workspace} email={data.access.email} signOut={signOut} />} />
          <Route path="billing" element={owner ? <Billing info={billing} site={site} onRefresh={refreshBilling} /> : <Navigate to="/app" replace />} />
          <Route path="team" element={owner && !workspace.demo ? <Team key={workspace.slug} /> : <Navigate to="/app" replace />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </main>
    </div>
    <nav className="workspace-dock" aria-label="Quick navigation">
      {navigation.slice(0, 3).map(({ to, label, icon: Icon }) =>
        <NavLink key={to} to={to} end={to === '/app'}><Icon aria-hidden="true" size={21} /><span>{label}</span></NavLink>)}
      <button type="button" aria-label="More workspace options" aria-haspopup="dialog" aria-expanded={overlay?.type === 'menu'}
        data-active={!navigation.slice(0, 3).some(item => item.to === location.pathname)} onClick={() => setOverlay({ type: 'menu' })}>
        <Ellipsis aria-hidden="true" size={22} /><span>More</span>
      </button>
    </nav>
    {overlay?.type === 'booking' && <Modal restoreFocus={restoreFocus} title={overlay.existing ? `Reschedule ${overlay.existing.pet}` : 'New booking'}
      subtitle={overlay.existing ? 'Choose another available appointment time.' : 'Add a confirmed appointment to your schedule.'} onClose={close}>
      {!owner && !overlay.existing && !data.services.some(service => service.active)
        ? <Empty title="No active services" description="Ask the workspace owner to activate a service before adding a booking." />
        : <WorkspaceBookingForm workspace={workspace} services={data.services} date={overlay.date} existing={overlay.existing} onClose={close}
          onDone={() => change(overlay.existing ? 'Booking rescheduled.' : 'Booking created.')} />}
    </Modal>}
    {overlay?.type === 'details' && details && <Modal restoreFocus={restoreFocus} title="Booking details" onClose={close}>
      <BookingDetails key={details.id} booking={details} demo={workspace.demo} reschedule={() => setOverlay({ type: 'booking', existing: details, date: details.date })} onChanged={change} />
    </Modal>}
    {owner && overlay?.type === 'service' && <Modal restoreFocus={restoreFocus} title={overlay.service ? 'Edit service' : 'Add a service'} onClose={close}><ServiceForm service={overlay.service} save={save} close={close} /></Modal>}
    {overlay?.type === 'client' && <Modal restoreFocus={restoreFocus} title="Add client & pet" subtitle="Use the same email to add another pet for an existing client." onClose={close}><ClientForm save={save} close={close} /></Modal>}
    {overlay?.type === 'search' && <Modal restoreFocus={restoreFocus} title="Search bookings" onClose={close}><GlobalSearch data={data} inspect={dashboardActions.inspect} /></Modal>}
    {overlay?.type === 'install' && <Modal restoreFocus={restoreFocus} title="Install Open Paw" subtitle="Open your workspace from your home screen or app launcher." onClose={close}>
      <div className="modal-form">{installHelp(install.prompt ? () => {
        void install.prompt?.().then(close).catch(error => setToast(message(error)));
      } : null)}</div>
    </Modal>}
    {overlay?.type === 'menu' && <Modal restoreFocus={restoreFocus} title={workspace.name} subtitle={workspace.demo ? 'Demo workspace' : 'Business workspace'} onClose={close}><div className="mobile-nav">
      <WorkspaceNav close={close} data={data} onInstall={openInstall} installed={install.installed} showBilling={showBilling} />
      {workspace.demo && <Link className="button primary mobile-signup" to="/signup">Create a workspace <ArrowUpRight size={16} /></Link>}
    </div></Modal>}
    <div className="toast-region" aria-live="polite">{toast && <div className="toast">{toast}<IconButton aria-label="Dismiss notification" onClick={() => setToast('')}><X size={17} /></IconButton></div>}</div>
  </div>;
}
