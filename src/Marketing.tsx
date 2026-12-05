import {
  ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, CalendarPlus, Check, ChevronDown, Dog, Footprints,
  Globe2, Heart, Link2, Mail, Menu, PawPrint, Scissors, Smartphone, X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { money } from '../shared/domain';
import { trialDays } from '../shared/site';
import type { BillingInterval, MarketingPath, SiteConfig } from '../shared/site';
import { api } from './api';
import { Brand, Btn, CreatorCredit, ErrorText, Field, useSubmit } from './ui';

const nav = [
  { to: '/features', name: 'Features' },
  { to: '/pricing', name: 'Pricing' },
  { to: '/help', name: 'Help' },
];

const industries = [
  { Icon: Scissors, label: 'Groomers' },
  { Icon: Footprints, label: 'Dog walkers' },
  { Icon: Dog, label: 'Daycares' },
  { Icon: Heart, label: 'Pet sitters' },
];

const planFeatures = [
  'Shareable online booking page',
  'Calendar and appointment management',
  'Service menu, pricing, and booking hours',
  'Client profiles, pets, and care notes',
  'Installable mobile and desktop app',
];

const faqs = [
  { question: 'Can I try Open Paw before paying?', answer: `On the paid service, your first ${trialDays} days start when you create a workspace. You can set up services and accept bookings during the trial. A subscription starts only when you choose a plan and complete checkout.` },
  { question: 'Do my clients need an account?', answer: 'Clients open your booking link, choose a service and an available time, and send a request with their contact and pet details. They can use a phone or computer.' },
  { question: 'Can I run multiple appointment schedules?', answer: 'Each workspace has one shared calendar and accepts one appointment at a time. It works well for a sole operator or a business that manages bookings on one schedule.' },
  { question: 'Can clients pay for appointments through Open Paw?', answer: 'Open Paw records the appointment price. Your business collects payment for services separately. The Open Paw subscription pays for the scheduling software.' },
  { question: 'How do I stop my subscription?', answer: 'Open Billing in your workspace and select Manage subscription. The billing portal lets you turn off renewal and shows when your access ends.' },
];

export function TrialLink({ site, className = '', interval, children }: {
  site: SiteConfig; className?: string; interval?: BillingInterval; children?: ReactNode;
}) {
  const href = interval ? `/signup?interval=${interval}` : '/signup';
  return <Link className={`button primary market-button ${className}`} to={href}>
    {children ?? (site.billingEnabled ? 'Start free trial' : 'Get started')} <ArrowRight size={18} />
  </Link>;
}

function MarketingHeader({ site }: { site: SiteConfig }) {
  const menu = useRef<HTMLUListElement>(null);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const list = menu.current;
    if (!list) return;
    const media = window.matchMedia('(max-width: 760px)');
    const sync = () => {
      if (media.matches && 'showPopover' in HTMLElement.prototype) list.setAttribute('popover', 'auto');
      else list.removeAttribute('popover');
      setFallbackOpen(false);
      setExpanded(false);
    };
    const toggle = () => setExpanded(list.matches(':popover-open'));
    sync();
    list.addEventListener('toggle', toggle);
    media.addEventListener('change', sync);
    return () => {
      list.removeEventListener('toggle', toggle);
      media.removeEventListener('change', sync);
    };
  }, []);

  function close() {
    if (menu.current?.hasAttribute('popover')) menu.current.hidePopover();
    setFallbackOpen(false);
  }

  return <header className="market-header">
    <div className="market-wrap market-topbar">
      <Brand />
      <nav className="market-nav" aria-label="Primary">
        <button className="icon-button market-menu-button" type="button" popoverTarget="market-nav-links" aria-controls="market-nav-links"
          aria-label={expanded || fallbackOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={expanded || fallbackOpen}
          onClick={() => { if (!menu.current?.hasAttribute('popover')) setFallbackOpen(open => !open); }}>
          {expanded || fallbackOpen ? <X size={23} /> : <Menu size={23} />}
        </button>
        <ul id="market-nav-links" ref={menu} className={`market-nav-list ${fallbackOpen ? 'menu-open' : ''}`}>
          {nav.map(item => <li key={item.to}><NavLink to={item.to} onClick={close}>{item.name}</NavLink></li>)}
          <li className="market-nav-mobile"><Link to="/login" onClick={close}>Sign in</Link></li>
          {site.demoEnabled && <li className="market-nav-mobile"><Link to="/demo" onClick={close}>Try the demo</Link></li>}
        </ul>
      </nav>
      <div className="market-top-actions"><Link className="market-login" to="/login">Sign in</Link><TrialLink site={site} /></div>
    </div>
  </header>;
}

function MarketingFooter({ site }: { site: SiteConfig }) {
  return <footer className="market-footer">
    <div className="market-wrap">
      <div className="market-footer-grid">
        <div className="market-footer-brand"><Brand /><p>Online booking for pet-care businesses.</p></div>
        <div><strong>Product</strong><Link to="/features">Features</Link><Link to="/pricing">Pricing</Link>{site.demoEnabled && <Link to="/demo">Try the demo</Link>}</div>
        <div><strong>Support</strong><Link to="/help">Help center</Link><Link to="/help#contact">Contact</Link><Link to="/login">Sign in</Link></div>
        <div><strong>Legal</strong><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link></div>
      </div>
      <div className="market-footer-end"><small>© {new Date().getFullYear()} {site.operator}</small><CreatorCredit /><a href="#top">Back to top ↑</a></div>
    </div>
  </footer>;
}

export function Marketing({ page, site }: { page?: MarketingPath; site: SiteConfig }) {
  return <div className="marketing" id="top">
    <a className="skip-link" href="#marketing-main">Skip to content</a>
    <MarketingHeader site={site} />
    {page === '/' && <Landing site={site} />}
    {page === '/features' && <Features site={site} />}
    {page === '/pricing' && <Pricing site={site} />}
    {page === '/help' && <Help />}
    {(page === '/privacy' || page === '/terms') && <Legal type={page} site={site} />}
    {!page && <main id="marketing-main" className="market-wrap market-not-found"><h1>We couldn’t find that page.</h1>
      <p>Head back to Open Paw or ask us for help.</p><Link className="button primary" to="/">Back to home <ArrowRight size={17} /></Link></main>}
    <MarketingFooter site={site} />
  </div>;
}

function Landing({ site }: { site: SiteConfig }) {
  return <main id="marketing-main">
    <section className="market-wrap landing-hero">
      <div className="landing-copy">
        <h1>Booking software for <em>pet care</em></h1>
        <p>Give clients a link to book. Manage appointments, services, and pet records in one workspace.</p>
        <div className="market-ctas"><TrialLink site={site} />
          {site.demoEnabled && <Link className="button market-button market-secondary" to="/demo">Try the demo <ArrowUpRight size={18} /></Link>}
        </div>
        <p className="landing-trial"><Check size={16} /> {site.billingEnabled ? `${trialDays} days free. No card to get started.` : 'Set up your workspace in a few steps.'}</p>
      </div>
      <figure className="hero-portrait">
        <img className="hero-pet" src="/images/care-beagle.webp" width="680" height="637" alt="A smiling beagle looking up from a garden path" fetchPriority="high" />
        <figcaption className="hero-service">
          <span className="hero-service-icon"><CalendarDays size={23} /></span>
          <span><small>Tuesday, 9:00 AM</small><strong>Mochi · Bath & brush</strong></span>
          <span className="hero-confirmed"><Check size={13} /> Confirmed</span>
        </figcaption>
        <span className="hero-caption">Example appointment</span>
      </figure>
    </section>
    <div className="industry-strip">
      <div className="market-wrap industry-row"><strong>Made for pet-care businesses</strong>
        <ul>{industries.map(({ Icon, label }) => <li key={label}><Icon size={20} strokeWidth={1.65} /> {label}</li>)}</ul>
      </div>
    </div>
    <section className="market-wrap market-section product-section" aria-labelledby="product-demo-title">
      <header><h2 id="product-demo-title">Your calendar and <em>booking page</em></h2>
        <p>See what the same appointment looks like for your team and the people booking with you.</p></header>
      <ProductPreview />
    </section>
    <section className="market-wrap market-section landing-process" aria-labelledby="workflow-title">
      <div className="process-portrait"><img src="/images/care-frenchie.webp" alt="A French bulldog wearing a yellow coat" width="730" height="640" loading="lazy" /></div>
      <div><h2 id="workflow-title">How bookings work</h2>
        <ol className="process-list">
          <li><span><Link2 size={21} /></span><div><h3>Share your booking page</h3><p>Add your services, prices, and hours. Put your link on your website or in your bio.</p></div></li>
          <li><span><CalendarPlus size={21} /></span><div><h3>Let clients request a visit</h3><p>They choose from open times and tell you who’s coming. The request lands in your workspace.</p></div></li>
          <li><span><PawPrint size={21} /></span><div><h3>Get ready for the pet</h3><p>Confirm the visit, check care notes, and keep the pet’s details handy for next time.</p></div></li>
        </ol>
        <Link className="market-text-link" to="/features">Explore all features <ArrowRight size={17} /></Link>
      </div>
    </section>
    <Callout site={site} />
  </main>;
}

const exampleRows = [
  { pet: 'Maple', person: 'Olivia Bennett', time: '9:00 AM', service: 'Full groom', status: 'Confirmed', photo: 'maple' },
  { pet: 'Mochi', person: 'Ethan Brooks', time: '10:30 AM', service: 'Daycare', status: 'Confirmed', photo: 'mochi' },
  { pet: 'Luna', person: 'Ava Mitchell', time: '2:00 PM', service: 'Pet sitting', status: 'Pending', photo: 'luna' },
];

function ProductPreview() {
  const [view, setView] = useState<'calendar' | 'booking'>('calendar');
  return <div className="product-preview">
    <div className="preview-toolbar">
      <div className="preview-switch" aria-label="Product preview">
        <button type="button" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}><CalendarDays size={17} /> Business calendar</button>
        <button type="button" aria-pressed={view === 'booking'} onClick={() => setView('booking')}><Globe2 size={17} /> Client booking page</button>
      </div>
      <span>Example workspace</span>
    </div>
    <div className="preview-window">
      {view === 'calendar' ? <>
        <div className="preview-identity"><img src="/open-paw.svg" width="34" height="34" alt="" /><strong>Sunny Paws Studio</strong></div>
        <div className="preview-title"><div><h3>Tuesday’s schedule</h3><p>3 appointments</p></div><span className="preview-faux-button"><CalendarDays size={15} /> Calendar</span></div>
        <ul className="preview-records">{exampleRows.map(row => <li key={row.pet}>
          <span className="preview-time">{row.time}</span><img src={`/images/${row.photo}.webp`} alt="" width="36" height="36" loading="lazy" />
          <span className="preview-pet"><strong>{row.pet}</strong><small>{row.person}</small></span><span className="preview-service">{row.service}</span>
          <span className={`status ${row.status === 'Pending' ? 'status-pending' : 'status-confirmed'}`}>{row.status}</span>
        </li>)}</ul>
      </> : <>
        <div className="preview-identity"><img src="/open-paw.svg" width="34" height="34" alt="" /><strong>Sunny Paws Studio</strong></div>
        <div className="preview-title"><div><h3>Choose a service</h3><p>Pick a visit for your pet.</p></div><span className="preview-faux-button"><Globe2 size={15} /> Online booking</span></div>
        <ul className="preview-records preview-options">
          <li><span className="tile-icon lilac"><Scissors size={19} /></span><strong>Full groom</strong><span>75 min</span><b>$85</b></li>
          <li><span className="tile-icon mint"><Dog size={19} /></span><strong>Daycare</strong><span>180 min</span><b>$48</b></li>
          <li><span className="tile-icon peach"><Footprints size={19} /></span><strong>Dog walk</strong><span>30 min</span><b>$28</b></li>
        </ul>
      </>}
    </div>
  </div>;
}

function Callout({ site }: { site: SiteConfig }) {
  return <section className="market-wrap market-callout-wrap">
    <div className="market-callout">
      <div><h2>Start taking bookings</h2>
        <p>Set up your services and give pet parents a place to book.</p>
        <div className="market-ctas"><TrialLink site={site} /><Link className="market-text-link" to="/pricing">See pricing <ArrowRight size={17} /></Link></div>
      </div>
      <img src="/images/hero-dog.webp" width="570" height="750" alt="" loading="lazy" />
    </div>
  </section>;
}

const features = [
  { icon: Globe2, name: 'Online booking', id: 'online-booking', text: 'Give your website and socials one booking link. Clients can request an open time and share their pet’s details without an account.' },
  { icon: CalendarDays, name: 'A shared schedule', id: 'calendar', text: 'Check today’s workload or see the whole week. Confirm, reschedule, complete, or cancel appointments from the same workspace.' },
  { icon: Scissors, name: 'Services and availability', id: 'services', text: 'Choose which services people can book, how long they take, and what they cost. Set opening days, hours, and your business time zone.' },
  { icon: PawPrint, name: 'Client and pet records', id: 'pet-records', text: 'Find contact details, breeds, and notes before a visit. Returning clients can use the same email when booking for another pet.' },
  { icon: Smartphone, name: 'Your workspace on the go', id: 'mobile', text: 'Install Open Paw from your supported browser for quick access on your phone or computer. Live bookings use an internet connection.' },
];

function Features({ site }: { site: SiteConfig }) {
  return <main id="marketing-main">
    <section className="market-wrap market-page-intro feature-intro">
      <div><h1>Manage bookings from <em>request to visit</em></h1><p>Publish a service menu, review appointment requests, and keep each pet’s care notes with their booking history.</p>
        <div className="market-ctas"><TrialLink site={site} /><a href="#feature-list" className="market-text-link">See what’s included <ArrowDown size={17} /></a></div>
      </div>
      <img src="/images/care-golden.webp" alt="A golden retriever sitting in a garden" width="690" height="720" />
    </section>
    <section className="market-wrap market-section feature-directory" id="feature-list">
      <h2>What’s inside Open Paw</h2>
      <div>{features.map(({ icon: Icon, name, id, text }) => <article className="feature-row" key={id} id={id}>
        <span className="feature-icon"><Icon size={24} /></span>
        <h3>{name}</h3><p>{text}</p>
      </article>)}</div>
    </section>
    <section className="market-wrap market-section product-section"><header><h2>The booking experience</h2></header><ProductPreview /></section>
    <Callout site={site} />
  </main>;
}

function FAQ({ items = faqs, title = 'Frequently asked questions' }: { items?: typeof faqs; title?: string }) {
  return <section className="market-faq" aria-label={title}><h2>{title}</h2><div>
    {items.map(item => <details key={item.question}><summary><ChevronDown size={18} />{item.question}</summary><p>{item.answer}</p></details>)}
  </div></section>;
}

function Pricing({ site }: { site: SiteConfig }) {
  const [interval, setInterval] = useState<BillingInterval>('month');
  const price = site.prices?.[interval];
  const savings = site.prices ? Math.round((1 - site.prices.year / (site.prices.month * 12)) * 100) : 0;
  return <main id="marketing-main" className="market-wrap">
    <section className="market-page-intro pricing-intro">
      <h1>One plan for <em>your business</em></h1>
      <p>Give pet parents a booking link and manage the whole visit from one workspace.</p>
    </section>
    <section className="pricing-box" aria-label="Open Paw subscription">
      <div className="pricing-offer">
        <div className="price-switch" aria-label="Billing interval">
          <button type="button" aria-pressed={interval === 'month'} onClick={() => setInterval('month')}>Monthly</button>
          <button type="button" aria-pressed={interval === 'year'} onClick={() => setInterval('year')}>Yearly{savings > 0 && <span>Save {savings}%</span>}</button>
        </div>
        <h2>Open Paw Studio</h2>
        <div className="plan-price" aria-live="polite">{price === undefined
          ? <span className="no-price">Pricing is temporarily unavailable</span>
          : <><strong>{money(price)}</strong><span> / {interval === 'month' ? 'month' : 'year'} USD</span></>}</div>
        <p>{site.billingEnabled ? `${trialDays}-day trial. You choose whether to subscribe.` : 'Launch pricing. Checkout is currently unavailable.'}</p>
        <TrialLink site={site} interval={interval} />
        {site.demoEnabled && <Link to="/demo" className="market-text-link">Explore the demo <ArrowUpRight size={17} /></Link>}
      </div>
      <div className="pricing-included"><h3>Every subscription includes</h3><ul>
        {planFeatures.map(feature => <li key={feature}><Check size={18} /> {feature}</li>)}
      </ul><p>One business, one shared appointment calendar.</p></div>
    </section>
    <FAQ />
  </main>;
}

const setup = [
  { question: 'How do I publish my booking page?', answer: 'Open Services to review your menu, then go to Settings. Set your opening hours and time zone, turn on the booking page, and save. Copy the public link to share it.' },
  { question: 'How do I approve a booking request?', answer: 'Open Bookings and select Pending, then open the request. Confirm the booking when you’re ready to accept it. You can also reschedule or cancel from its details.' },
  { question: 'How do I install Open Paw?', answer: 'In the workspace, choose Install app. On an iPhone or iPad, open Open Paw in Safari and choose Share, then Add to Home Screen.' },
  { question: 'I need to change a pet appointment. Who should I contact?', answer: 'Contact the pet-care business directly. The business manages its own times, services, cancellations, and payments for appointments.' },
];

function Help() {
  const { busy, error, submit } = useSubmit();
  const [received, setReceived] = useState<string>();
  return <main id="marketing-main" className="market-wrap">
    <section className="market-page-intro help-intro"><h1>How can we <em>help?</em></h1><p>Get your workspace set up, find an answer, or send us a message.</p></section>
    <div className="help-grid">
      <FAQ items={setup} title="Using Open Paw" />
      <section className="contact-section" id="contact"><span className="feature-icon"><Mail size={23} /></span><h2>Contact support</h2>
        <p>For questions about Open Paw, billing, or account data.</p>
        {received ? <div className="support-success" role="status"><Check size={19} /><div><strong>Message received</strong><p>Your reference is {received}.</p></div></div>
          : <form onSubmit={event => void submit(event, async data => {
            const result = await api<{ id?: string }>('/support', { method: 'POST', body: Object.fromEntries(data) });
            setReceived(result.id?.slice(0, 8).toUpperCase() ?? 'SENT');
          })}>
            <div className="form-grid"><Field label="Your name"><input name="name" autoComplete="name" required maxLength={80} /></Field>
              <Field label="Email"><input name="email" type="email" autoComplete="email" required maxLength={150} /></Field></div>
            <Field label="Topic"><select name="topic"><option>Product question</option><option>Workspace help</option><option>Billing</option><option>Privacy and data</option></select></Field>
            <Field label="Message"><textarea name="message" rows={4} required minLength={5} maxLength={4000} /></Field>
            <div hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            <ErrorText error={error} /><Btn type="submit" className="primary" disabled={busy}>{busy ? 'Sending…' : 'Send message'} <ArrowRight size={17} /></Btn>
          </form>}
      </section>
    </div>
  </main>;
}

function Legal({ type, site }: { type: '/privacy' | '/terms'; site: SiteConfig }) {
  const contact = <Link to="/help#contact">contact support</Link>;
  const privacy = type === '/privacy';
  const sections: { title: string; content: ReactNode }[] = privacy ? [
    { title: 'Who handles your information', content: <>{site.operator} operates Open Paw. When a pet-care business uses Open Paw to manage its clients and appointments, the business decides how it uses those booking records. If your request concerns a specific appointment, contact the business first.</> },
    { title: 'Information we receive', content: <>Open Paw processes account names, email addresses, business details, and booking information, including pet details and care notes you enter. We also receive information you provide in support requests. Stripe receives payment details when you pay for a subscription. Open Paw receives subscription and billing status from Stripe.</> },
    { title: 'How it is used and shared', content: <>We use this information to provide bookings, secure accounts, process subscriptions, and respond to requests. The business receiving a booking can see the information submitted for that visit. Hosting, Stripe, and email delivery providers process relevant information to supply their services. We may disclose information when required by law.</> },
    { title: 'Cookies and your device', content: <>Open Paw uses a session cookie to keep you signed in. If you use the installable app, its service worker caches the application files so the app can open when you’re offline. Live account and booking information requires an internet connection.</> },
    { title: 'Retention and requests', content: <>We retain data as needed to provide the service, keep business records, and meet legal obligations. Depending on where you are, you may have rights to access, correct, or delete information about you. For an account or privacy request, {contact}. We may need to confirm your identity.</> },
  ] : [
    { title: 'The service', content: <>Open Paw is booking and scheduling software provided by {site.operator}. Pet-care businesses are responsible for the services they offer, their booking and cancellation policies, and their interactions with clients.</> },
    { title: 'Your account and workspace', content: <>Use accurate account information and protect your credentials. Only upload information you have a right to use. You are responsible for the information your business collects and for giving your clients the notices or choices required by applicable law.</> },
    { title: 'Trial, subscriptions, and cancellation', content: <>When subscription billing is enabled, eligible new workspaces start with a {trialDays}-day trial. An order is placed when you complete checkout. Paid subscriptions renew at the selected interval unless you turn off renewal in the billing portal. The price and any applicable tax are shown before you pay. Cancellation takes effect at the end of the paid period unless applicable law requires otherwise.</> },
    { title: 'Acceptable use', content: <>Use Open Paw lawfully. Do not attempt unauthorized access, interfere with another workspace, submit fraudulent bookings, or send spam through the service. We may restrict access when necessary to protect the service or its users.</> },
    { title: 'Support and changes', content: <>For questions about the service or subscription, {contact}. If these terms change, the current version will be available on this page. Rights that cannot be excluded under applicable law remain in effect.</> },
  ];
  return <main id="marketing-main" className="market-wrap legal-page"><div>
    <Link to="/help" className="market-text-link">Help & contact <ArrowUpRight size={16} /></Link>
    <h1>{privacy ? 'Privacy policy' : 'Terms of service'}</h1>
    {sections.map((section, index) => <section key={section.title} aria-labelledby={`legal-${index}`}>
      <h2 id={`legal-${index}`}>{section.title}</h2><p>{section.content}</p>
    </section>)}
  </div></main>;
}
