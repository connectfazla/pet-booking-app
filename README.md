# Pawdesk

Pawdesk is a pet-care booking SaaS built with React, TypeScript, Node.js, Express, and SQLite. Businesses get a private workspace and a public booking URL. Clients choose a service, see available times, and submit an appointment request.

## Run locally

Use Node.js 22.16 or newer.

```sh
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Use **Try the demo** to browse sample appointments or **Get started** to register a business. Each account has its own booking link, schedule, services, and client directory. Publish the booking page in Settings when it’s ready to share.

## Booking workflow

- **Workspace** shows the daily schedule, weekly calendar, booking history, client and pet records, and recently completed service revenue.
- **Online booking** lets customers request a timeslot on a business’s public page. The business can confirm, reschedule, complete, or cancel appointments.
- **Settings** control the business name, local time zone, opening hours, and whether the public page is published.
- A workspace has one shared schedule. Appointment times use the workspace’s time zone, and new appointments must fit within business hours, up to 90 days ahead. Prices use USD and are recorded on each booking.

## Production build and PWA

```sh
npm run build
npm start
```

Open [http://localhost:3001](http://localhost:3001). The production build includes the PWA manifest, icons, and service worker. Install from the browser menu or use **Install app** in Pawdesk. The app shell is available offline after a successful online visit. Booking data and changes require a connection.

For a hosted instance, deploy behind HTTPS, set `NODE_ENV=production` and `PAWDESK_ORIGIN` to the public origin, and retain the SQLite database across restarts. The optional environment variables are:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Node HTTP port |
| `PAWDESK_DB` | `data/pawdesk.sqlite` | SQLite file on writable, persistent storage |
| `PAWDESK_ORIGIN` | Request origin | Canonical URL used to check write requests |
| `PAWDESK_TRUST_PROXY` | Off | Set to `1` for exactly one trusted reverse proxy |
| `PAWDESK_DISABLE_DEMO` | Off | Set to `1` to disable new demo workspaces |
| `PAWDESK_OPERATOR` | Pawdesk | Business name displayed in the footer and legal pages |
| `STRIPE_SECRET_KEY` | Unset | Stripe key for subscription checkout and the billing portal |
| `STRIPE_WEBHOOK_SECRET` | Unset | Signing secret for `/api/billing/webhook` |
| `STRIPE_MONTH_PRICE` and `STRIPE_YEAR_PRICE` | Unset | Active fixed USD prices with monthly and annual billing intervals |
| `RESEND_API_KEY` and `PAWDESK_MAIL_FROM` | Unset | Email delivery and verified sender for password recovery and support |
| `PAWDESK_SUPPORT_EMAIL` | Unset | Address that receives support notifications |

Configure all Stripe settings and `PAWDESK_ORIGIN` together to activate subscriptions. Enable the Stripe customer portal and send `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, and `invoice.payment_failed` events to the webhook. The Stripe catalog supplies the public prices, and the app grants eligible workspaces a 14-day trial from signup. Businesses collect payment for their pet-care appointments separately.

Password recovery uses the Resend settings and the public origin. The support form saves requests to SQLite and forwards them when the support email is configured.

## Design references

- Service-first booking and date selection. [Rover on Mobbin](https://mobbin.com/flows/3126179f-08e2-41d0-acfe-8c918862edec)
- Workspace typography, calendar controls, and service information. [Fresha calendar on Mobbin](https://mobbin.com/screens/58f5f0d0-1285-4bbe-b90f-d71d510ba584) · [Fresha service selection on Mobbin](https://mobbin.com/screens/6215e2b9-fff2-495d-a78d-247ff90d313d)
- Available time controls. [Calendly on Mobbin](https://mobbin.com/screens/57876292-340c-408a-9563-fe0ab9f5dcbd)
- Pet photography. [Golden retriever](https://images.unsplash.com/photo-1633722715463-d30f4f325e24) · [Beagle](https://images.unsplash.com/photo-1543466835-00a7907e9de1) · [Cat](https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba) · [French bulldog](https://images.unsplash.com/photo-1583337130417-3346a1be7dee) · [Puppy](https://images.unsplash.com/photo-1552053831-71594a27632d)
