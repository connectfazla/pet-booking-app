import { ArrowRight, Check, CreditCard, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { money } from '../shared/domain';
import { trialDays } from '../shared/site';
import type { BillingInfo, BillingInterval, SiteConfig } from '../shared/site';
import { api, message } from './api';
import { Btn, ErrorText, SectionHeading } from './ui';

function displayDate(date: number) {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(date);
}

export function Billing({ info, site, onRefresh }: {
  info: BillingInfo | undefined; site: SiteConfig; onRefresh: () => Promise<BillingInfo>;
}) {
  const [params, setParams] = useSearchParams();
  const [interval, setInterval] = useState<BillingInterval>(() => params.get('interval') === 'year' ? 'year' : 'month');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const checkout = params.get('checkout');

  useEffect(() => {
    if (checkout === 'success') void onRefresh().catch(error => setError(message(error)));
  }, [checkout, onRefresh]);

  async function open(kind: 'checkout' | 'portal') {
    setBusy(kind);
    setError('');
    try {
      const { url } = await api<{ url: string }>(`/billing/${kind}`, {
        method: 'POST', body: kind === 'checkout' ? { interval } : {},
      });
      window.location.assign(url);
    } catch (error) {
      setError(message(error));
      setBusy('');
    }
  }

  const paid = info?.subscription === 'active' || info?.subscription === 'trialing';
  const title = paid ? 'Open Paw Studio' : info?.access ? `${trialDays}-day trial` : 'Choose a plan';
  const price = site.prices?.[interval];

  return <>
    <SectionHeading title="Billing" description="Choose a plan, update your payment method, or manage renewal." />
    {checkout && <div className="billing-notice" role="status">
      {checkout === 'cancelled' ? 'Checkout was closed. You can continue using your workspace while your trial is active.'
        : paid ? 'Your subscription is active.' : 'Checkout is being verified. Refresh billing status in a moment.'}
      <Btn className="small" onClick={() => {
        setParams({}, { replace: true });
        void onRefresh().catch(error => setError(message(error)));
      }}>{checkout === 'success' && !paid ? 'Refresh status' : 'Dismiss'}</Btn>
    </div>}
    <section className="panel billing-panel">
      <span className="tile-icon lilac"><CreditCard size={20} /></span>
      {!info ? <><h2>Loading billing</h2><p>Checking your workspace subscription.</p>
        <Btn className="small" onClick={() => { setError(''); void onRefresh().catch(error => setError(message(error))); }}>Refresh status</Btn></>
        : !info.enabled ? <><h2>Billing unavailable</h2><p>Live subscriptions are unavailable for this workspace.</p><Link className="market-text-link" to="/pricing">See pricing <ArrowRight size={16} /></Link></>
          : <>
            <h2>{title}</h2>
            <p>{paid ? `Your ${info.interval === 'year' ? 'annual' : 'monthly'} subscription is active${info.endsAt ? ` until ${displayDate(info.endsAt)}` : ''}.`
              : info.access && info.trialEnds ? `Your trial runs through ${displayDate(info.trialEnds)}.`
                : 'Subscribe to accept new appointments. You can still view and manage existing bookings.'}</p>
            {info.subscription === 'past_due' && <p className="billing-warning">Your latest payment is past due. Update your payment details to restore full access.</p>}
            {info.canManage && info.subscription !== 'canceled' && info.subscription !== 'incomplete_expired' ?
              <Btn className="primary" disabled={Boolean(busy)} onClick={() => void open('portal')}>
                {busy ? 'Opening portal…' : 'Manage subscription'} <ExternalLink size={16} />
              </Btn> : <>
                <fieldset className="billing-options"><legend>Billing interval</legend>
                  {(['month', 'year'] as const).map(item => <label key={item}><input type="radio" name="billing-interval" checked={interval === item}
                    onChange={() => setInterval(item)} /><span>{item === 'year' ? 'Yearly' : 'Monthly'}</span>
                    <strong>{site.prices ? money(site.prices[item]) : 'Unavailable'}</strong></label>)}
                </fieldset>
                <p className="billing-detail"><Check size={16} /> This starts a paid subscription when you complete checkout.</p>
                <Btn className="primary" disabled={Boolean(busy) || price === undefined} onClick={() => void open('checkout')}>
                  {busy ? 'Opening checkout…' : 'Continue to checkout'} <ArrowRight size={16} />
                </Btn>
              </>}
          </>}
      <ErrorText error={error} />
    </section>
  </>;
}
