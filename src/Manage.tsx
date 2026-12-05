import { ArrowUpRight, Check, ChevronRight, Clock3, Copy, ExternalLink, Globe2, LogOut, Mail, PawPrint, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { allowedTransitions, money, serviceKinds } from '../shared/domain';
import type { Booking, BookingStatus, Service, Workspace, WorkspaceData } from '../shared/domain';
import { api, bookingPath, message } from './api';
import { ClientFields, clientFieldsData } from './Booking';
import { DateLine } from './Dashboard';
import { Avatar, Btn, Empty, ErrorText, Field, KindIcon, SectionHeading, Status, kindInfo, useSubmit } from './ui';

export type SaveData = (data: WorkspaceData, notice: string) => void;

export function Services({ data, edit }: { data: WorkspaceData; edit?: (service?: Service) => void }) {
  return <>
    <SectionHeading title="Services" description={edit ? 'Set your services, appointment lengths, and prices.' : 'View appointment lengths, prices, and availability.'}>
      {edit && <Btn className="primary" onClick={() => edit()}><Plus size={19} /> Add service</Btn>}
    </SectionHeading>
    <section className="service-grid" aria-label="Services">
      {data.services.map(service => <article className="panel service-card" key={service.id}>
        <div className="service-card-top"><KindIcon kind={service.kind} /><span className={`status ${service.active ? 'status-confirmed' : 'status-cancelled'}`}>{service.active ? 'Active' : 'Inactive'}</span></div>
        <h2>{service.name}</h2><p>{service.description || kindInfo[service.kind].name}</p>
        <div className="service-card-foot"><strong>{money(service.price)}</strong><span><Clock3 size={15} /> {service.duration} min</span>
          {edit && <Btn className="small" onClick={() => edit(service)}>Edit <ChevronRight size={14} /></Btn>}</div>
      </article>)}
    </section>
    {!data.services.length && <section className="panel"><Empty title="No services yet" description={edit ? 'Add your first bookable service.' : 'Services added by the owner will appear here.'} /></section>}
  </>;
}

export function ServiceForm({ service, save, close }: { service?: Service; save: SaveData; close: () => void }) {
  const { busy, error, submit } = useSubmit();
  return <form className="modal-form" onSubmit={event => void submit(event, async form => {
    const result = await api<WorkspaceData>(service ? `/services/${service.id}` : '/services', {
      method: service ? 'PUT' : 'POST',
      body: {
        name: form.get('name'), description: form.get('description'), kind: form.get('kind'),
        price: Math.round(Number(form.get('price')) * 100), duration: Number(form.get('duration')), active: form.get('active') === 'on',
      },
    });
    save(result, service ? 'Service updated.' : 'Service added.');
  })}>
    <Field label="Service name"><input name="name" defaultValue={service?.name} maxLength={80} required autoFocus /></Field>
    <Field label="Category"><select name="kind" defaultValue={service?.kind ?? 'grooming'}>
      {serviceKinds.map(kind => <option value={kind} key={kind}>{kindInfo[kind].name}</option>)}
    </select></Field>
    <div className="form-grid">
      <Field label="Price (USD)"><input name="price" type="number" min="0" max="10000" step=".01" defaultValue={service ? service.price / 100 : undefined} required /></Field>
      <Field label="Duration (minutes)"><input name="duration" type="number" min="15" max="720" defaultValue={service?.duration ?? 30} required /></Field>
    </div>
    <Field label="Description"><textarea name="description" rows={3} defaultValue={service?.description} maxLength={400} /></Field>
    <label className="check-line"><input type="checkbox" name="active" defaultChecked={service?.active ?? true} /> Available to book</label>
    <ErrorText error={error} />
    <div className="modal-actions"><Btn onClick={close}>Cancel</Btn><Btn type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save service'}</Btn></div>
  </form>;
}

export function Clients({ data, addClient }: { data: WorkspaceData; addClient: () => void }) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const results = data.clients.filter(client => `${client.name} ${client.email} ${client.pets.map(pet => `${pet.name} ${pet.breed}`).join(' ')}`.toLowerCase().includes(query));
  return <>
    <SectionHeading title="Clients & pets" description="Find contact information and the pets each client brings in.">
      <Btn className="primary" onClick={addClient}><Plus size={19} /> Add client & pet</Btn>
    </SectionHeading>
    <section className="panel directory-panel" aria-label="Client directory">
      <div className="list-toolbar"><h2>Client directory</h2>
        <label className="search-input"><Search size={17} /><input type="search" aria-label="Search clients and pets" value={search}
          placeholder="Find a client or pet…" onChange={event => setSearch(event.target.value)} /></label></div>
      {results.length ? <ul className="client-list">{results.map(client => <li key={client.id} className="client-row">
        <div className="client-person"><Avatar name={client.name} /><div><strong>{client.name}</strong>
          <a href={`mailto:${client.email}`}><Mail size={13} /> {client.email}</a></div></div>
        <div className="client-pets">{client.pets.map(pet => <div key={pet.id} className="client-pet">
          <Avatar name={pet.name} photo={data.workspace.demo} /><div><strong>{pet.name}</strong><small>{pet.breed || pet.species}</small></div>
        </div>)}</div>
      </li>)}</ul> : <Empty title={query ? 'No matching clients' : 'Your directory is empty'}
        description={query ? 'Try a different name or email address.' : 'Add a client and their pet, or create a booking to start your directory.'} />}
    </section>
  </>;
}

export function ClientForm({ save, close }: { save: SaveData; close: () => void }) {
  const { busy, error, submit } = useSubmit();
  return <form className="modal-form" onSubmit={event => void submit(event, async form => {
    save(await api<WorkspaceData>('/clients', { method: 'POST', body: clientFieldsData(form) }), 'Client and pet saved.');
  })}>
    <div className="form-grid"><ClientFields autoFocus /></div><ErrorText error={error} />
    <div className="modal-actions"><Btn onClick={close}>Cancel</Btn><Btn type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save client & pet'}</Btn></div>
  </form>;
}

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const zoneOptions = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto',
  'Europe/London', 'Europe/Paris', 'Asia/Dhaka', 'Asia/Kolkata', 'Asia/Singapore', 'Australia/Sydney', 'UTC',
];

export function Settings({ workspace, save, copyLink, signOut }: {
  workspace: Workspace; save: SaveData; copyLink: () => void; signOut: () => Promise<void>;
}) {
  const { busy, error, submit } = useSubmit();
  return <>
    <SectionHeading title="Settings" description="Manage your business profile and online booking hours." />
    <div className="settings-grid">
      <form className="panel settings-form" onSubmit={event => void submit(event, async form => {
        const updated = await api<WorkspaceData>('/workspace', { method: 'PUT', body: {
          name: form.get('name'), owner: form.get('owner'), timezone: form.get('timezone'),
          openTime: form.get('openTime'), closeTime: form.get('closeTime'), published: form.get('published') === 'on',
          days: form.getAll('days').map(Number),
        } });
        save(updated, 'Workspace settings saved.');
      })}>
        <h2>Business profile</h2>
        <div className="form-grid">
          <Field label="Business name"><input name="name" defaultValue={workspace.name} maxLength={80} required /></Field>
          <Field label="Your name"><input name="owner" defaultValue={workspace.owner} maxLength={80} required /></Field>
          <Field label="Time zone" className="full-width"><input name="timezone" defaultValue={workspace.timezone} list="timezones" required maxLength={100} />
            <datalist id="timezones">{zoneOptions.map(zone => <option key={zone} value={zone} />)}</datalist></Field>
        </div>
        <div className="form-divider" />
        <div><h2>Booking hours</h2><p className="muted">Clients can request one appointment at a time during these hours.</p></div>
        <fieldset className="day-fieldset"><legend>Opening days</legend><div className="day-picker">{weekdays.map((day, index) => <label key={day}>
          <input type="checkbox" name="days" value={(index + 1) % 7} defaultChecked={workspace.days.includes((index + 1) % 7)} /><span>{day}</span>
        </label>)}</div></fieldset>
        <div className="form-grid">
          <Field label="Opens at"><input type="time" name="openTime" defaultValue={workspace.openTime} required /></Field>
          <Field label="Closes at"><input type="time" name="closeTime" defaultValue={workspace.closeTime} required /></Field>
        </div>
        <label className="check-line"><input type="checkbox" name="published" defaultChecked={workspace.published} /> Publish my online booking page</label>
        <ErrorText error={error} /><div className="settings-actions"><Btn className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</Btn></div>
      </form>
      <div className="settings-side">
        <section className="panel link-settings">
          <span className="tile-icon lilac"><Globe2 size={19} /></span><h2>Online booking page</h2>
          <p>{workspace.published ? 'Share this link so clients can request a visit.' : 'Publish the booking page to accept online requests.'}</p>
          {workspace.published && <div className="settings-links">
            <Link className="button" to={bookingPath(workspace.slug)} target="_blank" rel="noopener">Open booking page <ExternalLink size={15} /></Link>
            <Btn onClick={copyLink}><Copy size={15} /> Copy link</Btn>
          </div>}
        </section>
        <Session workspace={workspace} signOut={signOut} />
      </div>
    </div>
  </>;
}

type AccountProps = { workspace: Workspace; email?: string | null; signOut: () => Promise<void> };

function Session({ workspace, email, signOut }: AccountProps) {
  const { busy, error, submit } = useSubmit();
  return <section className="panel link-settings">
    <h2>{workspace.demo ? 'Demo workspace' : 'Your session'}</h2>
    <p>{email ?? (workspace.demo ? 'Create a workspace to use Open Paw for your own business.' : `You’re signed in to ${workspace.name}.`)}</p>
    {workspace.demo && <Link className="button primary" to="/signup">Create workspace <ArrowUpRight size={16} /></Link>}
    <ErrorText error={error} />
    <form onSubmit={event => void submit(event, signOut)}>
      <Btn type="submit" className="subtle" disabled={busy}><LogOut size={16} /> {busy ? 'Signing out…' : 'Sign out'}</Btn>
    </form>
  </section>;
}

export function Account(props: AccountProps) {
  return <>
    <SectionHeading title="Account" description={`You’re a staff member of ${props.workspace.name}.`} />
    <Session {...props} />
  </>;
}

const actions: Partial<Record<BookingStatus, string>> = {
  confirmed: 'Confirm booking', completed: 'Mark completed', cancelled: 'Cancel booking',
};

export function BookingDetails({ booking, demo, reschedule, onChanged }: {
  booking: Booking; demo: boolean; reschedule: () => void; onChanged: (notice: string) => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const transitions = allowedTransitions[booking.status];

  async function update(status: BookingStatus) {
    setBusy(true);
    setError('');
    try {
      await api(`/bookings/${booking.id}`, { method: 'PATCH', body: { status } });
      onChanged(status === 'confirmed' ? 'Booking confirmed.' : status === 'completed' ? 'Booking completed.' : 'Booking cancelled.');
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-form">
    <div className="booking-profile"><Avatar name={booking.pet} photo={demo} />
      <div><h3>{booking.pet}</h3><p>{booking.breed || booking.species} · {booking.client}</p></div><Status status={booking.status} /></div>
    <dl className="details-list">
      <div><dt><PawPrint size={18} /> Service</dt><dd>{booking.service}</dd></div>
      <div><dt><Clock3 size={18} /> Duration</dt><dd>{booking.duration} min</dd></div>
      <div><dt>Appointment</dt><dd><DateLine booking={booking} /></dd></div>
      <div><dt><Mail size={18} /> Client email</dt><dd><a href={`mailto:${booking.email}`}>{booking.email}</a></dd></div>
      <div><dt>Price</dt><dd>{money(booking.price)}</dd></div>
    </dl>
    {booking.notes && <div className="care-note"><strong>Care notes</strong><p>{booking.notes}</p></div>}
    <ErrorText error={error} />
    {confirmCancel ? <div className="cancel-box">
      <p>Cancel this appointment for {booking.pet}? The time will reopen for booking.</p>
      <div className="inline-actions"><Btn onClick={() => setConfirmCancel(false)} disabled={busy}>Keep booking</Btn>
        <Btn className="danger" onClick={() => void update('cancelled')} disabled={busy}>{busy ? 'Cancelling…' : 'Cancel appointment'}</Btn></div>
    </div> : transitions.length > 0 && <div className="modal-actions details-actions">
      <Btn className="subtle" disabled={busy} onClick={() => setConfirmCancel(true)}>Cancel booking</Btn>
      <Btn disabled={busy} onClick={reschedule}>Reschedule</Btn>
      {transitions.filter(status => status !== 'cancelled').map(status => <Btn className="primary" key={status} disabled={busy}
        onClick={() => void update(status)}><Check size={16} />{busy ? 'Saving…' : actions[status]}</Btn>)}
    </div>}
  </div>;
}
