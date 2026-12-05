import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from './api';
import { Brand, Btn, ErrorText, Field, useSubmit } from './ui';

export function Recovery({ reset = false, enabled }: { reset?: boolean; enabled: boolean }) {
  const { hash } = useLocation();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token'));
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit();

  useEffect(() => {
    if (reset && hash) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [hash, reset]);

  return <main className="auth-page">
    <section className="auth-main"><Brand />
      <div className="auth-form-wrap">
        <h1>{sent ? reset ? 'Password updated' : 'Check your email' : reset ? 'Set a new password' : 'Reset your password'}</h1>
        {sent ? <><p>{reset ? 'Sign in with your new password.' : 'If your email belongs to an account, we’ll send a reset link.'}</p>
          <Link to="/login" className="button primary">Back to sign in <ArrowRight size={16} /></Link></> :
          (reset ? token : enabled) ? <>
            <p>{reset ? 'Use at least 10 characters.' : 'We’ll email a link to reset your Open Paw password.'}</p>
            <form className="auth-form" onSubmit={event => void submit(event, async form => {
              await api(reset ? '/auth/reset-password' : '/auth/forgot-password', {
                method: 'POST', body: reset ? { token, password: form.get('password') } : { email: form.get('email') },
              });
              setSent(true);
            })}>
              {reset ? <Field label="New password"><input name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" /></Field>
                : <Field label="Email"><input name="email" type="email" required maxLength={150} autoComplete="email" /></Field>}
              <ErrorText error={error} />
              <Btn type="submit" className="primary" disabled={busy}>{busy ? 'Working…' : reset ? 'Save new password' : 'Send reset link'} <ArrowRight size={17} /></Btn>
            </form>
            <p className="auth-alternative"><Link to={reset ? '/forgot-password' : '/login'}>{reset ? 'Request another link' : 'Back to sign in'}</Link></p>
          </> : <><p>{reset ? 'Open the link from your reset email, or request another one.' : 'Contact support for help with your account.'}</p>
            <div className="market-ctas"><Link className="button" to={reset ? '/forgot-password' : '/help#contact'}>{reset ? 'Request a new link' : 'Contact support'}</Link><Link to="/login" className="button">Sign in</Link></div>
          </>}
      </div>
    </section>
    <aside className="auth-art" aria-hidden="true"><span /><img src="/images/hero-dog.webp" width="570" height="750" alt="" /></aside>
  </main>;
}
