'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Brand from './Brand';
import AdminConsole from './admin/AdminConsole';
import { Icon } from './icons';
import { Field, Notice, PageSpinner } from './ui';
import { apiRequest, clearSession, getAccessToken, logoutSession, setSession, STATIC_PREVIEW } from '../lib/api';

export default function SuperAdminApp() {
  const router = useRouter();
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState(null);
  const [loginNotice, setLoginNotice] = useState('');
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (getAccessToken()) {
          try {
            const profile = await apiRequest('/me');
            if (profile?.admin && mounted.current) setMe(profile);
            else clearSession();
          } catch { clearSession(); }
        }
      } finally {
        if (mounted.current) setBooting(false);
      }
    })();
  }, []);

  const handleLogin = useCallback(async (event) => {
    event.preventDefault();
    setError('');
    setLoginNotice('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) {
      setError('Enter your administrator email and password.');
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest('/auth/login', { method: 'POST', auth: false, body: { email: email.trim(), password } });
      if (!result?.access_token) {
        setError('Unexpected response from the authentication service. Please try again.');
        return;
      }
      setSession(result);
      let profile;
      try {
        profile = await apiRequest('/me');
      } catch (err) {
        clearSession();
        throw err;
      }
      if (!profile?.admin) {
        // A customer account has no admin_users row. Never keep its token in the admin console.
        await logoutSession();
        setError('This account does not have administrator access. Sign in through the customer portal instead.');
        return;
      }
      router.replace('/superadmin');
      if (mounted.current) {
        setMe(profile);
        setPassword('');
      }
    } catch (err) {
      setError(err.message || 'Sign-in failed. Check your credentials and try again.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [email, password, router]);

  const handleSignOut = useCallback(async ({ silent = false } = {}) => {
    if (!silent) await logoutSession(); else clearSession();
    if (mounted.current) {
      setMe(null);
      setPassword('');
      setLoginNotice(silent ? 'Your session expired. Please sign in again.' : 'You have been signed out of the Super Admin console.');
      setError('');
      router.replace('/superadmin');
    }
  }, [router]);

  if (booting) {
    return <div className="admin-boot"><PageSpinner label="Loading the Super Admin console…" /></div>;
  }

  if (me?.admin) {
    return <AdminConsole me={me} onSignOut={handleSignOut} />;
  }

  return (
    <div className="admin-auth">
      <div className="admin-auth-bg" aria-hidden="true"><span /><span /><span /></div>
      <header className="admin-auth-top">
        <Brand light />
        <div>
          <Link href="/">Back to website</Link>
          <Link href="/portal">Customer portal</Link>
        </div>
      </header>
      <div className="admin-auth-grid">
        <aside className="admin-auth-aside">
          <span className="eyebrow eyebrow-light">Restricted area</span>
          <h1>The control room for <em>Scoutdesk.</em></h1>
          <p>One console for licences, customers, plans, demos, subscriptions, API credentials, settings and administrator authorities.</p>
          <div className="admin-auth-list">
            <div><span><Icon name="key" size={18} /></span><div><b>Issue and govern licences</b><small>One-time keys, limits, expiry and offline grace bounded by a global ceiling.</small></div></div>
            <div><span><Icon name="card" size={18} /></span><div><b>Run the commercial catalog</b><small>Monthly and annual prices, entitlements, demos, trials and subscription transitions.</small></div></div>
            <div><span><Icon name="shield" size={18} /></span><div><b>Every authority, audited</b><small>Role-based administrator accounts with an audit trail for every sensitive action.</small></div></div>
          </div>
          <div className="admin-auth-warn">
            <Icon name="alert" size={18} />
            <p>Administrator access is restricted. Do not attempt to sign in with a customer account. Sessions are kept per tab and expire automatically.</p>
          </div>
        </aside>

        <div className="admin-auth-main">
          {STATIC_PREVIEW ? (
            <div className="admin-login-card admin-login-static">
              <div className="admin-login-icon"><Icon name="shield" size={26} /></div>
              <span className="eyebrow">Super Admin console</span>
              <h2>Console not connected here</h2>
              <p>This copy of the Scoutdesk website is served as a static frontend. The Super Admin console needs the Scoutdesk licensing service, which is not connected to this preview.</p>
              <Notice tone="info">Administrator sign-in works on a connected Scoutdesk portal deployment, not on the static website mirror.</Notice>
              <Link href="/" className="btn btn-primary btn-lg btn-block">Back to website</Link>
              <div className="admin-login-foot">
                <span><Icon name="lock" size={14} /> Static website preview</span>
                <Link href="/portal">Customer portal</Link>
              </div>
            </div>
          ) : (
          <form className="admin-login-card" onSubmit={handleLogin} noValidate>
            <div className="admin-login-icon"><Icon name="shield" size={26} /></div>
            <span className="eyebrow">Super Admin console</span>
            <h2>Administrator sign in</h2>
            <p>Use your administrator email and password to open the console.</p>
            {loginNotice ? <Notice tone="info">{loginNotice}</Notice> : null}
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Field label="Administrator email" required>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" placeholder="admin@yourdomain.com" autoFocus />
            </Field>
            <Field label="Password" required>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" placeholder="Your password" />
            </Field>
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to console'} {busy ? null : <Icon name="arrow" size={17} />}</button>
            <div className="admin-login-foot">
              <span><Icon name="lock" size={14} /> Passwords hashed · tokens expire in 15 minutes</span>
              <Link href="/portal">Customer sign in</Link>
            </div>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}
