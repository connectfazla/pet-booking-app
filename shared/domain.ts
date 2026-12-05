export const serviceKinds = ['grooming', 'daycare', 'walking', 'boarding'] as const;
export const bookingStatuses = ['confirmed', 'pending', 'completed', 'cancelled'] as const;

export type ServiceKind = (typeof serviceKinds)[number];
export type BookingStatus = (typeof bookingStatuses)[number];
export type Species = 'Dog' | 'Cat' | 'Other';

export interface Service {
  id: string;
  name: string;
  description: string;
  kind: ServiceKind;
  duration: number;
  price: number;
  active: boolean;
}

export interface Workspace {
  name: string;
  owner: string;
  slug: string;
  timezone: string;
  openTime: string;
  closeTime: string;
  days: number[];
  published: boolean;
  demo: boolean;
}

export interface Booking {
  id: string;
  serviceId: string;
  service: string;
  kind: ServiceKind;
  client: string;
  email: string;
  pet: string;
  species: Species;
  breed: string;
  date: string;
  time: string;
  duration: number;
  price: number;
  status: BookingStatus;
  notes: string;
}

export interface Client {
  id: string;
  name: string;
  email: string;
  pets: { id: string; name: string; species: Species; breed: string }[];
}

export interface WorkspaceAccess {
  role: 'owner' | 'staff';
  email: string | null;
}

export interface WorkspaceData {
  access: WorkspaceAccess;
  workspace: Workspace;
  bookings: Booking[];
  services: Service[];
  clients: Client[];
}

export type PublicPage = Pick<Workspace, 'name' | 'slug' | 'timezone' | 'demo'> & { services: Service[]; acceptingBookings: boolean };

export const allowedTransitions: Record<BookingStatus, BookingStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function localDateTime(timezone: string, date = new Date()) {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function addDays(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function dayOfWeek(day: string) {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

export function startOfWeek(day: string) {
  return addDays(day, -((dayOfWeek(day) + 6) % 7));
}

export function formatDate(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}

export function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function clock(total: number) {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function formatTime(time: string) {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3)} ${hour >= 12 ? 'PM' : 'AM'}`;
}

export function money(cents: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
}
