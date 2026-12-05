import { ArrowLeft, ArrowRight, CalendarCheck, CalendarDays, Check, Clock3, Globe2, PawPrint, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { addDays, formatDate, formatTime, localDateTime, money } from '../shared/domain';
import type { Booking, PublicPage, Service, Workspace } from '../shared/domain';
import { ApiError, api, message } from './api';
import { Brand, Btn, CreatorCredit, Empty, ErrorText, Field, KindIcon, PageState, WeekPicker, useSubmit } from './ui';

type Receipt = Pick<Booking, 'id' | 'date' | 'time' | 'status'>;

function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function useSlots(endpoint: string, serviceId: string, date: string, exclude?: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ token: string; slots: string[]; error: string }>();
  useEffect(() => {
    const reconnect = () => setVersion(value => value + 1);
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, []);
  const query = new URLSearchParams({ serviceId, date });
  if (exclude) query.set('exclude', exclude);
  const url = `${endpoint}/availability?${query}`;
  const token = `${url}&refresh=${version}`;
  useEffect(() => {
    if (!serviceId || !date) return;
    const controller = new AbortController();
    api<string[]>(url, { signal: controller.signal })
      .then(slots => setResult({ token, slots, error: '' }))
      .catch(error => { if (!controller.signal.aborted) setResult({ token, slots: [], error: message(error) }); });
    return () => controller.abort();
  }, [url, token, serviceId, date]);
  return {
    slots: result?.token === token ? result.slots : [],
    error: result?.token === token ? result.error : '',
    loading: Boolean(serviceId && date && result?.token !== token),
    refresh: () => setVersion(value => value + 1),
  };
}

function TimeFields({ timezone, date, setDate, time, setTime, availability, sameDateTime, buttons = false }: {
  timezone: string; date: string; setDate: (date: string) => void; time: string; setTime: (time: string) => void;
  availability: ReturnType<typeof useSlots>; sameDateTime?: string; buttons?: boolean;
}) {
  const { date: today } = localDateTime(timezone);
  const slots = sameDateTime && !availability.slots.includes(sameDateTime)
    ? [sameDateTime, ...availability.slots].sort() : availability.slots;
  const latest = addDays(today, 90);
  const selectDate = (value: string) => {
    setDate(value);
    setTime('');
  };
  return <>
    {buttons && <WeekPicker date={date >= today && date <= latest ? date : today} today={today} min={today} max={latest} onChange={selectDate} />}
    <Field label={buttons ? 'Choose a date' : 'Date'}><input type="date" value={date} min={today} max={latest} required onChange={event => selectDate(event.target.value)} /></Field>
    {buttons ? <fieldset className="time-fieldset"><legend>Available times</legend>
      <div className="time-options">
        {availability.loading && <p className="muted" role="status">Checking availability…</p>}
        {!availability.loading && !slots.length && !availability.error && <p className="muted">No times available. Try another date.</p>}
        {!availability.loading && slots.map(slot => <button type="button" key={slot} aria-pressed={time === slot}
          onClick={() => setTime(slot)}>{formatTime(slot)}</button>)}
      </div>
    </fieldset> : <Field label="Time"><select value={time} onChange={event => setTime(event.target.value)} required disabled={availability.loading || !slots.length}>
      <option value="">{availability.loading ? 'Checking availability…' : slots.length ? 'Choose a time' : 'No times available'}</option>
      {slots.map(slot => <option key={slot} value={slot}>{formatTime(slot)}</option>)}
    </select></Field>}
    {availability.error && <div className="full-width"><ErrorText error={availability.error} /><Btn className="subtle" onClick={availability.refresh}>Retry availability</Btn></div>}
  </>;
}

export function ClientFields({ autoFocus = false, label = 'Client name' }: { autoFocus?: boolean; label?: string }) {
  return <>
    <Field label={label}><input name="client" autoComplete="name" placeholder="e.g. Olivia Bennett" required maxLength={80} autoFocus={autoFocus} /></Field>
    <Field label="Email"><input name="email" type="email" autoComplete="email" placeholder="name@example.com" required maxLength={150} /></Field>
    <Field label="Pet’s name"><input name="pet" placeholder="e.g. Maple" required maxLength={80} /></Field>
    <Field label="Pet type"><select name="species" defaultValue="Dog"><option>Dog</option><option>Cat</option><option>Other</option></select></Field>
    <Field label="Breed (optional)" className="full-width"><input name="breed" placeholder="e.g. Golden Retriever" maxLength={80} /></Field>
  </>;
}

export function clientFieldsData(data: FormData) {
  return {
    client: String(data.get('client')), email: String(data.get('email')), pet: String(data.get('pet')),
    species: String(data.get('species')), breed: String(data.get('breed') ?? ''),
  };
}

export function WorkspaceBookingForm({ workspace, services, date: initialDate, existing, onDone, onClose }: {
  workspace: Workspace; services: Service[]; date?: string; existing?: Booking; onDone: () => void; onClose: () => void;
}) {
  const { date: today } = localDateTime(workspace.timezone);
  const [serviceId, setServiceId] = useState(existing?.serviceId ?? '');
  const [date, setDate] = useState(initialDate && initialDate > today ? initialDate : today);
  const [time, setTime] = useState(existing?.date === date ? existing?.time ?? '' : '');
  const [id] = useState(requestId);
  const availability = useSlots('', serviceId, date, existing?.id);
  const { busy, error, submit } = useSubmit();

  if (!services.some(service => service.active) && !existing) {
    return <Empty title="Add a service first" description="Activate a service before creating bookings."><Link className="button primary" to="/app/services" onClick={onClose}>Manage services</Link></Empty>;
  }

  return <form className="modal-form" onSubmit={event => void submit(event, async data => {
    try {
      if (existing) {
        await api(`/bookings/${existing.id}`, { method: 'PATCH', body: { date, time } });
      } else {
        await api('/bookings', { method: 'POST', body: { ...clientFieldsData(data), serviceId, date, time, notes: data.get('notes'), requestId: id } });
      }
      onDone();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setTime('');
        availability.refresh();
      }
      throw error;
    }
  })}>
    {!existing && <Field label="Service"><select value={serviceId} onChange={event => { setServiceId(event.target.value); setTime(''); }} required autoFocus>
      <option value="">Choose a service</option>
      {services.filter(service => service.active).map(service => <option key={service.id} value={service.id}>{service.name} · {money(service.price)}</option>)}
    </select></Field>}
    <div className="form-grid"><TimeFields timezone={workspace.timezone} date={date} setDate={setDate} time={time} setTime={setTime} availability={availability}
      sameDateTime={existing?.date === date && date >= today ? existing.time : undefined} /></div>
    {!existing && <>
      <div className="form-grid"><ClientFields /></div>
      <Field label="Care notes (optional)"><textarea name="notes" rows={3} maxLength={1000} placeholder="Anything we should know before the visit?" /></Field>
    </>}
    <ErrorText error={error} />
    <div className="modal-actions"><Btn onClick={onClose}>Cancel</Btn>
      <Btn className="primary" type="submit" disabled={busy || !time || availability.loading}>{busy ? 'Saving…' : existing ? 'Save new time' : 'Create booking'}</Btn></div>
  </form>;
}

const steps = ['Service', 'Date & time', 'Your details'];

function BookingBackground({ children }: { children: ReactNode }) {
  return <div className="public-page">
    <header className="public-header"><Brand /><span><ShieldCheck size={17} /> Online booking</span></header>
    {children}
    <footer className="public-footer"><span><PawPrint size={15} /> Booking powered by Open Paw</span><CreatorCredit /></footer>
  </div>;
}

export function PublicBooking({ online }: { online: boolean }) {
  const { slug } = useParams();
  const endpoint = `/public/${encodeURIComponent(slug ?? '')}`;
  const [page, setPage] = useState<PublicPage>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  const ready = Boolean(page && page.slug === slug);
  useEffect(() => {
    if (ready || !online) return;
    const controller = new AbortController();
    setError('');
    api<PublicPage>(endpoint, { signal: controller.signal })
      .then(setPage)
      .catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [endpoint, retry, ready, online]);

  if (!ready && !online) return <PageState title="You’re offline" description="Reconnect to open this booking page." />;
  if (error && !ready) return <PageState title="Booking page unavailable" description={error} retry={() => setRetry(value => value + 1)} />;
  if (!ready || !page) return <PageState title="Opening booking page…" />;
  return <PublicFlow key={page.slug} page={page} endpoint={endpoint} online={online} />;
}

function PublicFlow({ page, endpoint, online }: { page: PublicPage; endpoint: string; online: boolean }) {
  const [id, setId] = useState(requestId);
  const [currentStep, setStep] = useState(0);
  const [service, setService] = useState<Service>();
  const [date, setDate] = useState(() => localDateTime(page.timezone).date);
  const [time, setTime] = useState('');
  const [receipt, setReceipt] = useState<Receipt>();
  const heading = useRef<HTMLHeadingElement>(null);
  const lastScreen = useRef<number | 'receipt'>(0);
  useEffect(() => {
    const screen = receipt ? 'receipt' : currentStep;
    if (lastScreen.current !== screen) {
      lastScreen.current = screen;
      heading.current?.focus();
    }
  }, [currentStep, receipt]);
  const availability = useSlots(endpoint, service?.id ?? '', date);
  const { busy, error, submit } = useSubmit();

  if (receipt && service) {
    return <BookingBackground><main className="public-confirm">
      <span className="confirm-icon"><CalendarCheck size={35} /></span>
      <h1 ref={heading} tabIndex={-1}>Request received</h1>
      <p>{page.name} can now review your request in their booking dashboard.</p>
      <dl><div><dt>Service</dt><dd>{service.name}</dd></div>
        <div><dt>When</dt><dd>{formatDate(receipt.date, { dateStyle: 'long' })} · {formatTime(receipt.time)}</dd></div>
        <div><dt>Reference</dt><dd>{receipt.id.slice(0, 8).toUpperCase()}</dd></div></dl>
      <Btn onClick={() => { setReceipt(undefined); setService(undefined); setTime(''); setStep(0); setId(requestId()); }}>Book another visit</Btn>
    </main></BookingBackground>;
  }

  return <BookingBackground><main className="public-content">
    <aside className="public-intro">
      <div className="public-photo"><img src="/images/hero-dog.webp" width="570" height="750" alt="" /></div>
      <h1>{page.name}</h1>
      <p>Choose a service and tell us a little about your pet.</p>
      <p className="local-time"><Globe2 size={16} /> Appointment times are in {page.timezone.replaceAll('_', ' ')}.</p>
      {page.demo && <p className="demo-note"><PawPrint size={15} /> Demo booking page</p>}
    </aside>
    <section className="public-form panel">
      <ol className="booking-steps" aria-label="Booking progress">{steps.map((step, index) =>
        <li key={step} aria-current={currentStep === index ? 'step' : undefined} className={currentStep > index ? 'done' : ''}>
          <span>{currentStep > index ? <Check size={13} /> : index + 1}</span>{step}
        </li>)}</ol>
      <h2 ref={heading} tabIndex={-1}>{['Choose a service', 'Pick a date and time', 'Tell us about your pet'][currentStep]}</h2>
      {!page.services.length && <Empty title="Bookings are closed" description={page.acceptingBookings ? "This business has no services available for online booking." : "Contact the business directly to ask about an appointment."} />}
      {currentStep === 0 && <div className="public-services">{page.services.map(item =>
        <button key={item.id} type="button" className="service-choice" onClick={() => { setService(item); setTime(''); setStep(1); }}>
          <KindIcon kind={item.kind} /><span><strong>{item.name}</strong>
            <small className="choice-duration"><Clock3 size={13} /> {item.duration} min</small>
            {item.description && <small>{item.description}</small>}</span>
          <b>{money(item.price)}</b><ArrowRight size={17} />
        </button>
      )}</div>}
      {service && currentStep > 0 && <div className="public-selection"><KindIcon kind={service.kind} /><div><strong>{service.name}</strong>
        <span>{service.duration} min · {money(service.price)}</span></div>
        {currentStep === 2 && <span><CalendarDays size={15} /> {formatDate(date, { month: 'short', day: 'numeric' })} · {formatTime(time)}</span>}
      </div>}
      {currentStep === 1 && <>
        <div className="public-times"><TimeFields timezone={page.timezone} date={date} setDate={setDate} time={time} setTime={setTime}
          availability={availability} buttons /></div>
        <ErrorText error={error} />
        <div className="public-actions"><Btn onClick={() => setStep(0)}><ArrowLeft size={16} /> Back</Btn>
          <Btn className="primary" disabled={!online || !availability.slots.includes(time)} onClick={() => setStep(2)}>Continue <ArrowRight size={16} /></Btn></div>
      </>}
      <form hidden={currentStep !== 2} onSubmit={event => void submit(event, async data => {
        if (currentStep !== 2 || !service) return;
        try {
          const result = await api<Receipt>(`${endpoint}/bookings`, { method: 'POST',
            body: { ...clientFieldsData(data), serviceId: service.id, date, time, notes: data.get('notes'), requestId: id } });
          setReceipt(result);
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            setTime('');
            availability.refresh();
            setStep(1);
          }
          throw error;
        }
      })}>
        <div className="form-grid"><ClientFields label="Your name" />
          <Field label="Care notes (optional)" className="full-width"><textarea name="notes" rows={3} maxLength={1000} placeholder="Anything we should know before the visit?" /></Field>
        </div>
        {currentStep === 2 && <ErrorText error={error} />}
        <div className="public-actions"><Btn disabled={busy} onClick={() => setStep(1)}><ArrowLeft size={16} /> Back</Btn>
          <Btn className="primary" type="submit" disabled={busy || !online || !time}>{busy ? 'Sending…' : 'Request booking'} <ArrowRight size={16} /></Btn></div>
      </form>
    </section>
  </main></BookingBackground>;
}
