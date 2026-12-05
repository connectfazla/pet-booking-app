import {
  ArrowRight, Copy, CalendarCheck2, CalendarDays, ChevronLeft, ChevronRight,
  Clock3, ExternalLink, MoreHorizontal, PawPrint, Plus, Search, Wallet,
} from 'lucide-react';
import * as ToggleGroup from '@radix-ui/react-toggle-group';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addDays, bookingStatuses, formatDate, formatTime, money, startOfWeek } from '../shared/domain';
import type { Booking, WorkspaceData } from '../shared/domain';
import { bookingPath } from './api';
import { Avatar, Btn, Empty, IconButton, KindIcon, WeekPicker, SectionHeading, Status, statusLabel } from './ui';

const byDate = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' } as const;

type Inspect = (booking: Booking) => void;
type NewBooking = (date?: string) => void;

function Stat({ icon, label, value, detail, color }: { icon: ReactNode; label: string; value: string | number; detail?: string; color: string }) {
  return <div className="stat-card">
    <span className={`tile-icon ${color}`}>{icon}</span>
    <div className="stat-label">{label}</div>
    <strong>{value}</strong>
    {detail && <small>{detail}</small>}
  </div>;
}

export function Overview({ data, today, newBooking, inspect, copyLink }: {
  data: WorkspaceData; today: string; newBooking: NewBooking; inspect: Inspect; copyLink: () => void;
}) {
  const { workspace, bookings, clients } = data;
  const [selected, setSelected] = useState(today);
  const active = bookings.filter(booking => booking.status !== 'cancelled');
  const todayCount = active.filter(booking => booking.date === today).length;
  const thisWeekCount = active.filter(booking => booking.date > today && booking.date <= addDays(today, 7)).length;
  const revenue = active.filter(booking => booking.status === 'completed' && booking.date >= addDays(today, -6) && booking.date <= today)
    .reduce((total, booking) => total + booking.price, 0);
  const roster = active.filter(booking => booking.date === selected);
  return <>
    <SectionHeading title="Overview" description={formatDate(today, byDate)}>
      <Btn className="primary" onClick={() => newBooking()}><Plus size={19} /> New booking</Btn>
    </SectionHeading>
    <div className="overview-grid">
      <section className="panel schedule-panel" id="schedule" aria-labelledby="schedule-title">
        <header className="panel-heading"><div><h2 id="schedule-title">{selected === today ? 'Today’s schedule' : 'Daily schedule'}</h2>
          <p>{formatDate(selected, { weekday: 'long', month: 'long', day: 'numeric' })} <span className="mid-dot">·</span> {roster.length} {roster.length === 1 ? 'booking' : 'bookings'}</p></div>
          <Link className="button small" to={`/app/calendar?date=${selected}`}>Calendar <ArrowRight size={15} /></Link>
        </header>
        <WeekPicker date={selected} today={today} onChange={setSelected} />
        {roster.length ? <div className="schedule-list">{roster.map(booking => <button key={booking.id} className="schedule-row" onClick={() => inspect(booking)} type="button">
          <span className="schedule-time">{formatTime(booking.time)}</span>
          <Avatar name={booking.pet} photo={workspace.demo} />
          <span className="schedule-identity"><strong>{booking.pet}</strong><small>{booking.client}</small></span>
          <span className="schedule-service">{booking.service}</span>
          <Status status={booking.status} />
        </button>)}</div> : <Empty title="No bookings for this day" description="New appointments will appear here.">
          {selected >= today && <Btn className="subtle" onClick={() => newBooking(selected)}><Plus size={16} /> Add a booking</Btn>}
        </Empty>}
      </section>

      <div className="overview-side">
        <section className="booking-link-card" aria-label="Online booking">
          <div><h2>Online booking</h2><p>{workspace.published ? 'Your page is ready for pet parents.' : 'Your booking page is private.'}</p></div>
          <img src="/images/hero-dog.webp" width="570" height="750" alt="" />
          <div className="booking-link-actions">{workspace.published ? <>
            <Link className="button small" to={bookingPath(workspace.slug)} target="_blank" rel="noopener">Booking page <ExternalLink size={15} /></Link>
            <IconButton onClick={copyLink} aria-label="Copy booking link" title="Copy booking link"><Copy size={17} /></IconButton>
          </> : data.access.role === 'owner' && <Link className="button small" to="/app/settings">Publishing settings <ArrowRight size={15} /></Link>}</div>
        </section>
        <section className="panel summary-panel" aria-label="Workspace metrics">
          <header className="panel-heading"><h2>At a glance</h2></header>
          <div className="stat-grid">
            <Stat icon={<CalendarDays size={19} />} color="lilac" label="Today’s bookings" value={todayCount} />
            <Stat icon={<Clock3 size={19} />} color="sky" label="Upcoming bookings" value={thisWeekCount} detail="Over the next 7 days" />
            <Stat icon={<PawPrint size={19} />} color="mint" label="Total clients" value={clients.length} detail={`${clients.reduce((total, client) => total + client.pets.length, 0)} pets in your directory`} />
            <Stat icon={<Wallet size={19} />} color="sand" label="Service revenue" value={money(revenue)} detail="Completed in the last 7 days" />
          </div>
        </section>
      </div>
    </div>
  </>;
}

export function Bookings({ data, newBooking, inspect }: {
  data: WorkspaceData; newBooking: NewBooking; inspect: Inspect;
}) {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const titleId = useId();
  const status = params.get('status') ?? 'all';
  const needle = search.trim().toLowerCase();
  const rows = [...data.bookings].reverse().filter(booking =>
    (status === 'all' || booking.status === status) && `${booking.pet} ${booking.client} ${booking.service} ${booking.email}`.toLowerCase().includes(needle));
  return <>
    <SectionHeading title="Bookings" description="Review appointments and respond to online requests.">
      <Btn className="primary" onClick={() => newBooking()}><Plus size={19} /> New booking</Btn>
    </SectionHeading>
    <section className="panel bookings-panel" aria-label="Booking list">
      <div className="list-toolbar">
        <ToggleGroup.Root className="tab-row" type="single" value={status} orientation="horizontal" role="radiogroup"
          aria-label="Filter bookings by status" onValueChange={value => { if (value) setParams(value === 'all' ? {} : { status: value }); }}>
          {(['all', ...bookingStatuses] as const).map(item => <ToggleGroup.Item key={item} value={item}>
            {item === 'all' ? 'All bookings' : statusLabel[item]}
          </ToggleGroup.Item>)}
        </ToggleGroup.Root>
        <label className="search-input"><Search size={17} /><input type="search" value={search} placeholder="Find a booking…" onChange={event => setSearch(event.target.value)} aria-label="Find a booking" /></label>
      </div>
      {rows.length ? <>
        <ul className="booking-cards">{rows.map(booking => <li key={booking.id}>
          <button type="button" onClick={() => inspect(booking)}>
            <Avatar name={booking.pet} photo={data.workspace.demo} />
            <span className="booking-card-info"><strong>{booking.pet}</strong><span>{booking.service} · {money(booking.price)}</span>
              <small>{booking.client}</small></span>
            <Status status={booking.status} />
            <span className="booking-card-date"><CalendarDays size={15} />{formatDate(booking.date, { dateStyle: 'medium' })} · {formatTime(booking.time)}
              <ChevronRight size={16} aria-hidden="true" /></span>
          </button>
        </li>)}</ul>
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={titleId}>
        <table>
          <caption id={titleId} className="sr-only">Bookings</caption>
          <thead><tr><th scope="col">Pet & client</th><th scope="col">Service</th><th scope="col">Date & time</th><th scope="col">Status</th><th scope="col">Price</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead>
          <tbody>{rows.map(booking => <tr key={booking.id}>
            <th scope="row"><button type="button" className="table-identity" onClick={() => inspect(booking)}>
              <Avatar name={booking.pet} photo={data.workspace.demo} /><span><strong>{booking.pet}</strong><small>{booking.client}</small></span>
            </button></th>
            <td><span className="table-service"><KindIcon kind={booking.kind} />{booking.service}</span></td>
            <td><strong>{formatDate(booking.date, { month: 'short', day: 'numeric', year: 'numeric' })}</strong><small>{formatTime(booking.time)}</small></td>
            <td><Status status={booking.status} /></td><td>{money(booking.price)}</td>
            <td><IconButton aria-label={`View booking for ${booking.pet}`} onClick={() => inspect(booking)}><MoreHorizontal size={18} /></IconButton></td>
          </tr>)}</tbody>
        </table>
      </div></> : <Empty title="No matching bookings" description="Try another search or select a different status." />}
    </section>
  </>;
}

export function Calendar({ data, today, newBooking, inspect }: {
  data: WorkspaceData; today: string; newBooking: NewBooking; inspect: Inspect;
}) {
  const [params, setParams] = useSearchParams();
  const requested = params.get('date') ?? '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requested) && !Number.isNaN(+new Date(requested)) ? requested : today;
  const first = startOfWeek(date);
  const days = Array.from({ length: 7 }, (_, index) => addDays(first, index));
  const end = days[6];
  const byDay = new Map(days.map(day => [day, data.bookings.filter(booking => booking.date === day && booking.status !== 'cancelled')]));
  const move = (next: string) => setParams({ date: next });
  return <>
    <SectionHeading title="Calendar" description="See the week at a glance and make room for the next appointment.">
      <Btn className="primary" onClick={() => newBooking(date)}><Plus size={19} /> New booking</Btn>
    </SectionHeading>
    <section className="panel week-panel" aria-label="Weekly calendar">
      <header className="panel-heading week-header"><div><h2 aria-live="polite">{formatDate(first, { month: 'long', day: 'numeric' })} – {formatDate(end, { month: 'long', day: 'numeric', year: 'numeric' })}</h2>
        <p>{data.workspace.timezone.replaceAll('_', ' ')}</p></div>
        <div className="inline-actions"><Btn className="small" onClick={() => move(today)}>Today</Btn>
          <IconButton aria-label="Previous week" onClick={() => move(addDays(first, -7))}><ChevronLeft size={19} /></IconButton>
          <IconButton aria-label="Next week" onClick={() => move(addDays(first, 7))}><ChevronRight size={19} /></IconButton></div>
      </header>
      <div className="week-grid">
        {days.map(day => <section className={`week-day ${day === today ? 'week-today' : ''}`} key={day} aria-label={formatDate(day, { dateStyle: 'full' })}>
          <header aria-current={day === today ? 'date' : undefined}><span>{formatDate(day, { weekday: 'short' })}</span><strong>{Number(day.slice(-2))}</strong>
            {day >= today && <IconButton onClick={() => newBooking(day)} aria-label={`Add a booking on ${formatDate(day, { dateStyle: 'long' })}`}><Plus size={16} /></IconButton>}</header>
          <div className="week-bookings">{byDay.get(day)?.map(booking => <button type="button" key={booking.id} className="week-booking"
            data-kind={booking.kind} onClick={() => inspect(booking)}><span>{formatTime(booking.time)}</span>
            <strong>{booking.pet}</strong><small>{booking.service}</small>{booking.status === 'pending' && <em>Pending</em>}</button>)}
            {!byDay.get(day)?.length && <p className="week-empty">No bookings</p>}
          </div>
        </section>)}
      </div>
    </section>
  </>;
}

export function DateLine({ booking }: { booking: Booking }) {
  return <><CalendarCheck2 size={18} />{formatDate(booking.date, { dateStyle: 'long' })} · {formatTime(booking.time)}</>;
}
