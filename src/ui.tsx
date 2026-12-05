import { AlertCircle, ChevronLeft, ChevronRight, Dog, Download, Footprints, House, PawPrint, Scissors, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import * as ToggleGroup from '@radix-ui/react-toggle-group';
import { useRef, useState } from 'react';
import type { ButtonHTMLAttributes, FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { addDays, formatDate, startOfWeek } from '../shared/domain';
import type { BookingStatus, ServiceKind } from '../shared/domain';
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
  return <Link className="brand" to={to} aria-label="Open Paw home"><img src="/open-paw.svg" width="36" height="36" alt="" /><span>Open Paw</span></Link>;
}

export function CreatorCredit() {
  return <small className="creator-credit">Built by <a href="https://fazla.dev">Fazla</a> at <a href="https://ortha.studio">Ortha Studio</a></small>;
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

export function Modal({ title, subtitle, children, onClose, restoreFocus }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void; restoreFocus: () => void }) {
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay">
        <Dialog.Content className="modal" {...(!subtitle && { 'aria-describedby': undefined })}
          onPointerDownOutside={event => event.preventDefault()}
          onCloseAutoFocus={event => {
            event.preventDefault();
            if (!document.querySelector('[role="dialog"]')) restoreFocus();
          }}>
          <header className="modal-head"><div><Dialog.Title>{title}</Dialog.Title>
            {subtitle && <Dialog.Description>{subtitle}</Dialog.Description>}</div>
            <Dialog.Close asChild><IconButton aria-label="Close dialog"><X size={20} /></IconButton></Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function WeekPicker({ date, today, onChange, min, max }: {
  date: string; today: string; onChange: (day: string) => void; min?: string; max?: string;
}) {
  const first = startOfWeek(date);
  const days = Array.from({ length: 7 }, (_, index) => addDays(first, index));
  const move = (amount: number) => {
    const next = addDays(date, amount);
    if (min && next < min) onChange(min);
    else if (max && next > max) onChange(max);
    else onChange(next);
  };
  return <div className="week-picker">
    <div className="week-picker-toolbar">
      <strong aria-live="polite">{formatDate(date, { month: 'long', year: 'numeric' })}</strong>
      <div>
        <IconButton aria-label="Previous week" disabled={!!min && first <= min} onClick={() => move(-7)}><ChevronLeft size={17} /></IconButton>
        <IconButton aria-label="Next week" disabled={!!max && days[6] >= max} onClick={() => move(7)}><ChevronRight size={17} /></IconButton>
      </div>
    </div>
    <ToggleGroup.Root type="single" value={date} orientation="horizontal" role="radiogroup" aria-label="Choose a day"
      className="week-picker-days" onValueChange={day => { if (day) onChange(day); }}>
      {days.map(day => <ToggleGroup.Item key={day} value={day} disabled={Boolean((min && day < min) || (max && day > max))}
        aria-current={day === today ? 'date' : undefined} aria-label={formatDate(day, { dateStyle: 'full' })}>
        <span>{formatDate(day, { weekday: 'short' })}</span><strong>{Number(day.slice(-2))}</strong>
      </ToggleGroup.Item>)}
    </ToggleGroup.Root>
  </div>;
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

export function installHelp(prompt: (() => void) | null) {
  return prompt ? <Btn className="primary" onClick={prompt}><Download size={17} />Install Open Paw</Btn>
    : <p className="muted">In Chrome or Edge, look for <strong>Install</strong> in the browser menu. On iPhone or iPad, open this site in Safari and choose <strong>Share → Add to Home Screen</strong>.</p>;
}
