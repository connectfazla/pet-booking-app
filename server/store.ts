import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { addDays, dayOfWeek, localDateTime, minutes, clock } from '../shared/domain.ts';
import type { Booking, BookingStatus, Client, Service, Species, Workspace, WorkspaceData } from '../shared/domain.ts';
import { setting } from './config.ts';

const oldDatabase = 'data/pawdesk.sqlite';
const file = setting('DB') ?? (existsSync(oldDatabase) ? oldDatabase : 'data/open-paw.sqlite');
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });

export const db = new DatabaseSync(file);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, owner TEXT NOT NULL,
    timezone TEXT NOT NULL, openTime TEXT NOT NULL DEFAULT '08:00', closeTime TEXT NOT NULL DEFAULT '18:00',
    days TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]', published INTEGER NOT NULL DEFAULT 1, demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS accounts (
    email TEXT PRIMARY KEY, password TEXT NOT NULL, workspaceId TEXT NOT NULL REFERENCES workspaces(id)
  );
  CREATE TABLE IF NOT EXISTS agreements (
    email TEXT NOT NULL REFERENCES accounts(email), revision TEXT NOT NULL, acceptedAt INTEGER NOT NULL,
    PRIMARY KEY (email, revision)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id), expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
  CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id),
    name TEXT NOT NULL, description TEXT NOT NULL, kind TEXT NOT NULL, duration INTEGER NOT NULL,
    price INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id),
    name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE, UNIQUE(workspaceId, email), UNIQUE(workspaceId, id)
  );
  CREATE TABLE IF NOT EXISTS pets (
    id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL, clientId TEXT NOT NULL,
    name TEXT NOT NULL COLLATE NOCASE, species TEXT NOT NULL, breed TEXT NOT NULL,
    FOREIGN KEY(workspaceId, clientId) REFERENCES clients(workspaceId, id),
    UNIQUE(workspaceId, clientId, name, species)
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id),
    serviceId TEXT NOT NULL REFERENCES services(id), service TEXT NOT NULL, kind TEXT NOT NULL,
    clientId TEXT NOT NULL REFERENCES clients(id), petId TEXT NOT NULL REFERENCES pets(id),
    date TEXT NOT NULL, time TEXT NOT NULL, duration INTEGER NOT NULL, price INTEGER NOT NULL, status TEXT NOT NULL,
    notes TEXT NOT NULL, requestId TEXT NOT NULL, UNIQUE(workspaceId, requestId)
  );
  CREATE INDEX IF NOT EXISTS bookings_schedule ON bookings(workspaceId, date, time);
  CREATE INDEX IF NOT EXISTS services_workspace ON services(workspaceId);
`);

type WorkspaceRow = Omit<Workspace, 'days' | 'published' | 'demo'> & {
  id: string; days: string; published: number; demo: number;
};
export type Tenant = Workspace & { id: string };
type ServiceRow = Omit<Service, 'active'> & { active: number };

export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function tenant(row?: WorkspaceRow): Tenant | undefined {
  if (!row) return undefined;
  return { ...row, days: JSON.parse(row.days) as number[], published: Boolean(row.published), demo: Boolean(row.demo) };
}

export function workspaceById(id: string) {
  return tenant(db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as WorkspaceRow | undefined);
}

export function workspaceBySlug(slug: string) {
  return tenant(db.prepare('SELECT * FROM workspaces WHERE slug = ? AND published = 1').get(slug) as WorkspaceRow | undefined);
}

export function createWorkspace(name: string, owner: string, timezone: string, demo = false): Tenant {
  const id = randomUUID();
  const prefix = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');
  const slug = `${prefix || 'pet-care'}-${id.slice(0, 8)}`;
  db.prepare('INSERT INTO workspaces (id, slug, name, owner, timezone, demo, published) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, slug, name, owner, timezone, Number(demo), Number(demo));
  return workspaceById(id)!;
}

const serviceFields = 'id, name, description, kind, duration, price, active';

export function servicesFor(workspaceId: string) {
  const rows = db.prepare(`SELECT ${serviceFields} FROM services WHERE workspaceId = ? ORDER BY rowid`).all(workspaceId) as ServiceRow[];
  return rows.map(row => ({ ...row, active: Boolean(row.active) }));
}

export function serviceById(workspaceId: string, id: string): Service | undefined {
  const row = db.prepare(`SELECT ${serviceFields} FROM services WHERE workspaceId = ? AND id = ?`).get(workspaceId, id) as ServiceRow | undefined;
  return row && { ...row, active: Boolean(row.active) };
}

export function saveService(workspaceId: string, service: Omit<Service, 'id'>, id = randomUUID() as string) {
  db.prepare(`INSERT INTO services (id, workspaceId, name, description, kind, duration, price, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
    name = excluded.name, description = excluded.description, kind = excluded.kind,
    duration = excluded.duration, price = excluded.price, active = excluded.active
    WHERE services.workspaceId = excluded.workspaceId`).run(
    id, workspaceId, service.name, service.description, service.kind, service.duration, service.price, Number(service.active),
  );
  return id;
}

const bookingSelect = `
  SELECT b.id, b.serviceId, b.service, b.kind, c.name AS client, c.email, p.name AS pet, p.species, p.breed,
    b.date, b.time, b.duration, b.price, b.status, b.notes
  FROM bookings b JOIN clients c ON b.clientId = c.id JOIN pets p ON b.petId = p.id
`;

export function bookingById(workspaceId: string, bookingId: string) {
  return db.prepare(`${bookingSelect} WHERE b.workspaceId = ? AND b.id = ?`).get(workspaceId, bookingId) as Booking | undefined;
}

function clientsFor(workspaceId: string): Client[] {
  const clients = db.prepare('SELECT id, name, email FROM clients WHERE workspaceId = ? ORDER BY name COLLATE NOCASE')
    .all(workspaceId) as Omit<Client, 'pets'>[];
  const pets = db.prepare('SELECT id, clientId, name, species, breed FROM pets WHERE workspaceId = ? ORDER BY name COLLATE NOCASE')
    .all(workspaceId) as (Client['pets'][number] & { clientId: string })[];
  const groups = new Map<string, Client['pets']>();
  for (const { clientId, ...pet } of pets) {
    const group = groups.get(clientId) ?? [];
    group.push(pet);
    groups.set(clientId, group);
  }
  return clients.map(client => ({ ...client, pets: groups.get(client.id) ?? [] }));
}

export function workspaceData({ id, access, ...workspace }: Tenant & Pick<WorkspaceData, 'access'>): WorkspaceData {
  return {
    workspace, access,
    services: servicesFor(id),
    bookings: db.prepare(`${bookingSelect} WHERE b.workspaceId = ? ORDER BY b.date, b.time`).all(id) as unknown as Booking[],
    clients: clientsFor(id),
  };
}

export interface BookingInput {
  serviceId: string; client: string; email: string; pet: string; species: Species;
  breed: string; date: string; time: string; notes: string; requestId: string;
}

export function saveClientPet(workspaceId: string, data: Pick<BookingInput, 'email' | 'client' | 'pet' | 'species' | 'breed'>) {
  db.prepare('INSERT INTO clients (id, workspaceId, name, email) VALUES (?, ?, ?, ?) ON CONFLICT(workspaceId, email) DO NOTHING')
    .run(randomUUID(), workspaceId, data.client, data.email);
  const { id: clientId } = db.prepare('SELECT id FROM clients WHERE workspaceId = ? AND email = ?').get(workspaceId, data.email) as { id: string };
  db.prepare(`INSERT INTO pets (id, workspaceId, clientId, name, species, breed) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(workspaceId, clientId, name, species) DO NOTHING`).run(randomUUID(), workspaceId, clientId, data.pet, data.species, data.breed);
  const { id: petId } = db.prepare('SELECT id FROM pets WHERE workspaceId = ? AND clientId = ? AND name = ? AND species = ?')
    .get(workspaceId, clientId, data.pet, data.species) as { id: string };
  return { clientId, petId };
}

export function saveBooking(workspaceId: string, data: BookingInput, service: Service, status: BookingStatus) {
  const { clientId, petId } = saveClientPet(workspaceId, data);
  const id = randomUUID();
  db.prepare(`INSERT INTO bookings (id, workspaceId, serviceId, service, kind, clientId, petId, date, time, duration, price, status, notes, requestId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, workspaceId, service.id, service.name, service.kind,
    clientId, petId, data.date, data.time, service.duration, service.price, status, data.notes, data.requestId);
  return bookingById(workspaceId, id)!;
}

export function availableTimes(workspace: Tenant, date: string, duration: number, exclude = '', now = new Date()) {
  const local = localDateTime(workspace.timezone, now);
  if (date < local.date || date > addDays(local.date, 90) || !workspace.days.includes(dayOfWeek(date))) return [];

  const occupied = db.prepare(`SELECT time, duration FROM bookings WHERE workspaceId = ? AND date = ?
    AND status != 'cancelled' AND id != ?`).all(workspace.id, date, exclude) as { time: string; duration: number }[];
  const slots: string[] = [];
  for (let start = minutes(workspace.openTime); start + duration <= minutes(workspace.closeTime); start += 15) {
    if (date === local.date && start <= minutes(local.time)) continue;
    const end = start + duration;
    const overlaps = occupied.some(booking => {
      const bookedStart = minutes(booking.time);
      return start < bookedStart + booking.duration && bookedStart < end;
    });
    if (!overlaps) slots.push(clock(start));
  }
  return slots;
}

const starterServices: Omit<Service, 'id'>[] = [
  { name: 'Full Groom', kind: 'grooming', duration: 75, price: 8500, active: true, description: 'A bath, blow-dry, tidy trim, nail clip, and ear clean.' },
  { name: 'Doggy Daycare', kind: 'daycare', duration: 180, price: 4800, active: true, description: 'Supervised play, rest breaks, and plenty of company.' },
  { name: 'Dog Walk', kind: 'walking', duration: 30, price: 2800, active: true, description: 'A one-on-one neighborhood walk at your dog’s pace.' },
  { name: 'Bath & Brush', kind: 'grooming', duration: 45, price: 5500, active: true, description: 'A gentle shampoo, blow-dry, and thorough brush-out.' },
  { name: 'Pet Sitting', kind: 'boarding', duration: 60, price: 4200, active: true, description: 'A home visit with feeding, fresh water, and companionship.' },
];

export function seedServices(workspaceId: string) {
  return starterServices.map(service => ({ ...service, id: saveService(workspaceId, service) }));
}

export function seedDemo() {
  return transaction(() => {
    const workspace = createWorkspace('Sunny Paws Studio', 'Jamie Parker', 'America/New_York', true);
    const services = seedServices(workspace.id);
    const today = localDateTime(workspace.timezone).date;
    const examplePets: [string, string, Species, string][] = [
      ['Maple', 'Olivia Bennett', 'Dog', 'Golden Retriever'],
      ['Mochi', 'Ethan Brooks', 'Dog', 'Beagle'],
      ['Luna', 'Ava Mitchell', 'Cat', 'Domestic Shorthair'],
      ['Biscuit', 'Noah Patel', 'Dog', 'Terrier Mix'],
      ['Charlie', 'Mia Chen', 'Dog', 'Golden Retriever'],
      ['Olive', 'Isabella Reed', 'Dog', 'Cocker Spaniel'],
      ['Ziggy', 'Lucas James', 'Dog', 'Terrier Mix'],
      ['Cleo', 'Sofia Williams', 'Cat', 'Domestic Shorthair'],
      ['Penny', 'Amelia Clarke', 'Dog', 'Beagle'],
    ];
    const examples: [number, string, number, number, BookingStatus][] = [
      [0, '09:00', 0, 0, 'confirmed'],
      [0, '10:30', 1, 1, 'confirmed'],
      [0, '14:00', 2, 4, 'pending'],
      [0, '15:30', 3, 2, 'confirmed'],
      [1, '09:00', 4, 3, 'confirmed'],
      [1, '10:00', 5, 0, 'pending'],
      [2, '11:30', 6, 2, 'confirmed'],
      [3, '09:30', 7, 4, 'confirmed'],
      [-1, '09:00', 8, 0, 'completed'],
      [-1, '10:30', 2, 4, 'completed'],
      [-2, '12:00', 3, 2, 'completed'],
      [-3, '09:30', 1, 1, 'completed'],
      [-4, '11:00', 4, 3, 'completed'],
      [-5, '13:00', 0, 0, 'completed'],
      [-6, '10:30', 6, 2, 'completed'],
    ];
    for (const [offset, time, petIndex, serviceIndex, status] of examples) {
      const [pet, client, species, breed] = examplePets[petIndex];
      saveBooking(workspace.id, {
        pet, client, species, breed, time, date: addDays(today, offset),
        email: `${client.split(' ')[0].toLowerCase()}@example.com`,
        notes: pet === 'Maple' ? 'A little nervous around the dryer. Please start on a low setting.' : '',
        requestId: randomUUID(), serviceId: services[serviceIndex].id,
      }, services[serviceIndex], status);
    }
    return workspace;
  });
}
