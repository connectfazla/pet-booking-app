<p align="center">
  <img src="public/open-paw.svg" width="72" height="72" alt="">
</p>

<h1 align="center">Open Paw | Self-Hosted Pet Care Booking Software</h1>

<p align="center">Online appointment scheduling for pet groomers, dog walkers, daycares, and pet sitters.</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#self-hosting">Self-hosting</a> ·
  <a href="#mobile-app">Mobile app</a> ·
  <a href="#development">Development</a>
</p>

![The Open Paw demo. A business owner sees the daily schedule on desktop while a pet parent chooses a service on a phone.](docs/images/open-paw-preview.webp)

Give pet parents a booking link. They can choose a service, see available times, and send a request without creating an account. In the private workspace, the business can confirm the appointment and keep the pet’s care notes with the booking.

## Features

| Feature | What you can do |
| --- | --- |
| Online booking | Publish a mobile booking page with live availability. Clients choose a service, add pet details, and receive a request reference. |
| Scheduling | Create and confirm appointments, reschedule or cancel visits, and see the day or week in the calendar. |
| Client and pet directory | Keep contact information, pet profiles, and appointment care notes together. |
| Team access | Owners invite staff, revoke pending links, and remove members. Staff manage appointments and clients. Owners control services, publishing, team membership, and billing. |
| Platform administration | Search workspaces by business or owner, review staff counts and recorded billing status, suspend or reactivate access, and review the platform audit log. |
| Installable app | Install on supported mobile or desktop browsers. Open the app shell offline and reconnect for live bookings. |
| Optional integrations | Enable Stripe subscriptions and the customer portal, or use Resend for password recovery, invitations, and support mail. |

## Quick start

From a checkout of this repository, use **Node.js 22.16 or newer** and npm.

```sh
npm ci
npm run dev
```

Open the [local app](http://localhost:5173).

- **Try the demo** to see Sunny Paws Studio with sample pets, services, and appointments. [Open the local demo](http://localhost:5173/demo)
- Choose **Get started** to create your own workspace. Review **Services**, set your time zone and opening hours in **Settings**, then turn on **Publish my online booking page**. The shareable link appears on Overview. [Create a local workspace](http://localhost:5173/signup)

## How booking works

| For the business | For the pet parent |
| --- | --- |
| Set service descriptions, prices, durations, and opening hours. | Open the public page and choose a service. |
| See pending requests alongside confirmed appointments in the calendar. | Pick an available time and enter contact information, pet details, and care notes. |
| Confirm, reschedule, complete, or cancel a visit. Search the client and pet directory for previous visitors. | Get an on-screen reference once the request reaches the workspace. |

Each workspace has one shared schedule. Times follow the business’s time zone, and requests can be made up to 90 days ahead. Prices are in USD. A booking records the service price and duration at the time it is made.

## Self-hosting

The production build serves the web app, its public pages, and the Express API from one Node process. Put that process behind an **HTTPS reverse proxy** and store the SQLite database on a persistent volume.

```sh
npm ci --include=dev
npm run build
npm start
```

The default port is `3001`. For a local production-build preview, open [localhost:3001](http://localhost:3001). For a hosted instance, set the following values in the process environment or a local `.env` file. Replace the example origin with your public HTTPS address.

```dotenv
NODE_ENV=production
OPEN_PAW_ORIGIN=https://booking.example.com
OPEN_PAW_DB=./data/open-paw.sqlite
```

| Setting | Purpose |
| --- | --- |
| `PORT` | HTTP port used by Node. Defaults to `3001`. |
| `OPEN_PAW_ORIGIN` | Public origin used for same-origin writes, account recovery links, and billing redirects. |
| `OPEN_PAW_DB` | Writable SQLite file. New installations default to `data/open-paw.sqlite`. |
| `OPEN_PAW_TRUST_PROXY` | Set to `1` when exactly one trusted reverse proxy sits in front of Node. |
| `OPEN_PAW_DISABLE_DEMO` | Set to `1` to disable creation of new demo workspaces. |
| `OPEN_PAW_OPERATOR` | Operator name displayed in the footer and legal pages. Defaults to Open Paw. |

The health endpoint at `GET /api/health` checks the database connection. Include the database in your backups. SQLite’s online backup command can take a consistent snapshot while the app is running.

Existing Pawdesk installations can keep their `PAWDESK_*` settings and `data/pawdesk.sqlite` database. The corresponding `OPEN_PAW_*` settings take precedence.

### Platform administration

From the server checkout, use the same database configuration as the running app. Provision a platform administrator locally and store the generated password in your password manager.

```sh
npm run admin:create -- operator@example.com
```

Sign in at `/admin` on your HTTPS installation. Platform accounts have separate credentials and sessions from business accounts. To replace an admin password and sign out existing admin sessions, rerun the command with `--reset` after the email address.

An administrator can search workspaces, suspend access to a business workspace and its public booking page, and reactivate it later. Suspension signs out its team. Stripe subscription charges are managed separately. The audit log records operator sign-ins and sign-outs, admin provisioning and resets, workspace creation and suspension changes, and team invitation and membership changes.

### Staff invitations

In a business workspace, open **Team** and enter a staff email address. Share the generated link directly with the recipient, or configure Resend for automatic delivery. Links are single-use and expire after seven days. Creating a fresh invitation for the same address replaces the previous link. Removing a staff member signs out their sessions. Each active business account belongs to one workspace.

### Optional integrations

The calendar, client directory, and public booking flow work with SQLite alone.

| Integration | Configuration and behavior |
| --- | --- |
| **Resend** | Set `RESEND_API_KEY`, `OPEN_PAW_MAIL_FROM` (a verified sender), and `OPEN_PAW_ORIGIN` for password recovery. Add `OPEN_PAW_SUPPORT_EMAIL` to forward support requests. The support form also saves requests in SQLite. |
| **Stripe Billing** | Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_MONTH_PRICE`, `STRIPE_YEAR_PRICE`, and `OPEN_PAW_ORIGIN`. Use active, fixed USD recurring prices and enable the customer portal. Eligible new workspaces receive a 14-day trial. Businesses collect payment for pet-care visits separately. |

For Stripe, point a signed webhook at `/api/billing/webhook` and subscribe it to these events.

```text
checkout.session.completed
checkout.session.async_payment_succeeded
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
invoice.paid
invoice.payment_failed
```

## Mobile app

Open Paw is an installable Progressive Web App. On Android or a supported desktop browser, choose **Install app** in the workspace. On a phone, workspace tools are under **More**. On iPhone or iPad, use **Share → Add to Home Screen** in Safari.

After a successful online visit, the installed app can open offline. Availability, client records, and appointment changes require a connection. Booking details entered in an open form survive a temporary disconnect. App updates wait until open windows close. Supported launchers also offer **Calendar** and **Bookings** shortcuts.

## Development

The frontend uses React, TypeScript, Vite, Radix UI, Lucide icons, and Geist typography. Express and SQLite serve the API. Workbox manages the service worker through `vite-plugin-pwa`.

| Directory | Contents |
| --- | --- |
| [src](src) | Workspace, public booking flow, storefront, and shared UI components |
| [server](server) | HTTP API, SQLite storage, account recovery, billing, and server-rendered storefront |
| [shared](shared) | Domain types, date and time helpers, and site metadata |
| [tests](tests) | Playwright scenarios for desktop Chromium, Android Chromium, and iPhone WebKit |

Run the type checker with `npm run check`. To verify the production build end to end, install OpenSSL and the Playwright browsers, then run the suite.

```sh
npx playwright install chromium webkit
npm run test:e2e
```

The suite starts its own HTTPS endpoint and in-memory database. It exercises signup, booking requests and confirmation, keyboard focus, narrow-screen layouts, offline recovery, and service-worker updates.

## Design and photography

- Service-first booking and date selection. [Rover on Mobbin](https://mobbin.com/flows/3126179f-08e2-41d0-acfe-8c918862edec)
- Workspace typography, calendar controls, and service information. [Fresha calendar on Mobbin](https://mobbin.com/screens/58f5f0d0-1285-4bbe-b90f-d71d510ba584) · [Fresha service selection on Mobbin](https://mobbin.com/screens/6215e2b9-fff2-495d-a78d-247ff90d313d)
- Mobile appointment hierarchy and navigation. [Fresha appointments on Mobbin](https://mobbin.com/screens/95504603-982b-41db-81ab-e8b7d9216501)
- Available time controls. [Calendly on Mobbin](https://mobbin.com/screens/57876292-340c-408a-9563-fe0ab9f5dcbd)
- Pet photography. [Golden retriever](https://images.unsplash.com/photo-1633722715463-d30f4f325e24) · [Beagle](https://images.unsplash.com/photo-1543466835-00a7907e9de1) · [Cat](https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba) · [French bulldog](https://images.unsplash.com/photo-1583337130417-3346a1be7dee) · [Puppy](https://images.unsplash.com/photo-1552053831-71594a27632d)


## Authors and license

Built by [Fazla](https://fazla.dev) at [Ortha Studio](https://ortha.studio).

Open Paw’s source code is available under the [MIT License](LICENSE). Bundled photography, fonts, and dependencies retain their respective licenses.
