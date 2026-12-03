import { AlertCircle, ChevronLeft, ChevronRight, Dog, Download, Footprints, House, PawPrint, Scissors, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { addDays, dayOfWeek, formatDate } from '../shared/domain';
import type { Booking, BookingStatus, ServiceKind } from '../shared/domain';
import { message } from './api';

export const kindInfo = {
  grooming: { name: 'Grooming', icon: Scissors, color: 'lilac' },
  daycare: { name: 'Daycare', icon: Dog, color: 'mint' },
  walking: { name: 'Dog walking', icon: Footprints, color: 'peach' },
  boarding: { name: 'Sitting & boarding', icon: House, color: 'sand' },
};

export const statusLabel: Record<BookingStatus, string> = {
  confirmed: 'Confirmed', pending: 'Pending', completed: 'Completed', cancelled: 'Cancelled',
};

const pictures: Record<string, string> = {
  Maple: 'maple', Mochi: 'mochi', Luna: 'luna', Biscuit: 'biscuit',
  Charlie: 'charlie', Olive: 'maple', Ziggy: 'biscuit', Cleo: 'luna', Penny: 'mochi',
};

export function Brand({ to = '/' }: { to?: string }) {
  return <Link className="brand" to={to} aria-label="Pawdesk home"><img src="/pawdesk.svg" width="36" height="36" alt="" /><span>Pawdesk<span className="brand-period">.</span></span></Link>;
}

export function Btn({ children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`button ${className}`} {...props}>{children}</button>;
}

export function IconButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`icon-button ${className}`} {...props} />;
}

export function Avatar({ name, photo = false, className = '' }: { name: string; photo?: boolean; className?: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const picture = photo && pictures[name];
  return <span className={`avatar ${className}`} aria-hidden="true">{picture
    ? <img src={`/images/${picture}.webp`} width="40" height="40" alt="" />
    : initials}</span>;
}

export function KindIcon({ kind }: { kind: ServiceKind }) {
  const { icon: Icon, color } = kindInfo[kind];
  return <span className={`tile-icon ${color}`} aria-hidden="true"><Icon size={18} /></span>;
}

export function Status({ status }: { status: BookingStatus }) {
  return <span className={`status status-${status}`}>{statusLabel[status]}</span>;
}

export function Modal({ title, subtitle, children, onClose }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  return <dialog ref={ref} className="modal" aria-labelledby={titleId} aria-describedby={subtitle ? descriptionId : undefined}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="modal-head"><div><h2 id={titleId}>{title}</h2>{subtitle && <p id={descriptionId}>{subtitle}</p>}</div>
      <IconButton aria-label="Close dialog" onClick={onClose}><X size={20} /></IconButton>
    </header>
    {children}
  </dialog>;
}

export function Empty({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><PawPrint size={24} /></span><h3>{title}</h3><p>{description}</p>{children}</div>;
}

export function ErrorText({ error }: { error: string }) {
  return error ? <p className="form-error" role="alert"><AlertCircle size={17} />{error}</p> : null;
}

export function PageState({ title, description, retry }: { title: string; description?: string; retry?: () => void }) {
  return <main className="page-state">
    <Brand />
    <div><h1>{title}</h1>{description && <p>{description}</p>}{retry && <Btn className="primary" onClick={retry}>Try again</Btn>}</div>
  </main>;
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`field ${className}`}><span>{label}</span>{children}</label>;
}

export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const gate = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<void>) {
    event.preventDefault();
    if (gate.current) return;
    const data = new FormData(event.currentTarget);
    gate.current = true;
    setBusy(true);
    setError('');
    try {
      await action(data);
    } catch (error) {
      setError(message(error));
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }
  return { busy, error, submit };
}

export function SectionHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children && <div className="heading-actions">{children}</div>}</div>;
}

export function MiniCalendar({ selected, today, onSelect, bookings = [] }: {
  selected: string; today: string; onSelect: (day: string) => void; bookings?: Booking[];
}) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  useEffect(() => { setMonth(selected.slice(0, 7)); }, [selected]);
  const start = `${month}-01`;
  const first = addDays(start, -((dayOfWeek(start) + 6) % 7));
  const next = addDays(`${month}-28`, 5).slice(0, 7);
  const previous = addDays(start, -1).slice(0, 7);
  const dates = new Set(bookings.filter(booking => booking.status !== 'cancelled').map(booking => booking.date));
  const days = Array.from({ length: 42 }, (_, index) => addDays(first, index));
  if (days[35].startsWith(next)) days.splice(35);

  return <div className="mini-calendar">
    <div className="calendar-controls">
      <strong aria-live="polite">{formatDate(start, { month: 'long', year: 'numeric' })}</strong>
      <div><IconButton onClick={() => setMonth(previous)} aria-label="Previous month"><ChevronLeft size={17} /></IconButton>
        <IconButton onClick={() => setMonth(next)} aria-label="Next month"><ChevronRight size={17} /></IconButton></div>
    </div>
    <div className="mini-grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span key={day} className="mini-weekday">{day}</span>)}
      {days.map(day => <button type="button" key={day} onClick={() => onSelect(day)}
        className={`mini-day ${!day.startsWith(month) ? 'outside' : ''} ${dates.has(day) ? 'has-booking' : ''}`}
        aria-label={`${formatDate(day, { dateStyle: 'full' })}${dates.has(day) ? ', has bookings' : ''}`}
        aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined}>{Number(day.slice(-2))}</button>)}
    </div>
  </div>;
}

export function installHelp(prompt: (() => void) | null) {
  return prompt ? <Btn className="primary" onClick={prompt}><Download size={17} />Install Pawdesk</Btn>
    : <p className="muted">In Chrome or Edge, look for <strong>Install</strong> in the browser menu. On iPhone or iPad, open this site in Safari and choose <strong>Share → Add to Home Screen</strong>.</p>;
}
