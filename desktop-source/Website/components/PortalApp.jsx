'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/Link.jsx';
import { useRouter, useSearchParams } from '@/navigation.js';
import Brand from './Brand';
import NotificationBell from './NotificationBell';
import { Icon } from './icons';
import { Field, KeyReveal, Notice, PageSpinner, PasswordInput } from './ui';
import { apiRequest, clearSession, getAccessToken, logoutSession, setSession } from '../lib/api';
import { FALLBACK_PLANS, PLAN_COPY } from '../lib/content';
import { initials, titleCase } from '../lib/format';
import { usePortalResource } from './portal/shared';
import OverviewSection from './portal/OverviewSection';
import OrganizationSection from './portal/OrganizationSection';
import TeamSection from './portal/TeamSection';
import SubscriptionSection from './portal/SubscriptionSection';
import LicensesSection from './portal/LicensesSection';
import DevicesSection from './portal/DevicesSection';
import UsageSection from './portal/UsageSection';
import ApiAssignmentSection from './portal/ApiAssignmentSection';
import BillingSection from './portal/BillingSection';
import InvoicesSection from './portal/InvoicesSection';
import NotificationsSection from './portal/NotificationsSection';
import SupportSection from './portal/SupportSection';
import SecuritySection from './portal/SecuritySection';

function errorsFrom(err) {
  const result = {};
  const errors = err?.payload?.errors;
  if (errors && typeof errors === 'object') {
    for (const [key, value] of Object.entries(errors)) result[key] = Array.isArray(value) ? value[0] : String(value);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Authentication screens                                              */
/* ------------------------------------------------------------------ */

function AuthShell({ children, footer }) {
  return (
    <div className="portal-auth">
      <div className="portal-auth-bg" aria-hidden="true"><span /><span /></div>
      <div className="portal-auth-top">
        <Brand />
        <div className="portal-auth-toplinks">
          <Link href="/">Back to website</Link>
          <Link href="/contact">Help</Link>
        </div>
      </div>
      <div className="portal-auth-grid">
        <aside className="portal-auth-aside">
          <span className="eyebrow eyebrow-light">Customer portal</span>
          <h1>Your Scoutdesk account, <em>in one calm place.</em></h1>
          <p>Request a guided demo, manage your team, licences, devices and subscription — while your customer data stays on your own PCs.</p>
          <div className="portal-auth-points">
            <div><span><Icon name="sparkles" size={18} /></span><div><b>Guided demo keys</b><small>Request a time-boxed demo for your organisation and receive a one-time licence key.</small></div></div>
            <div><span><Icon name="users" size={18} /></span><div><b>Team &amp; device controls</b><small>Scoutdesk provisions portal users; organisation owners can manage their devices.</small></div></div>
            <div><span><Icon name="shield" size={18} /></span><div><b>No customer data in the cloud</b><small>Your leads and conversations remain in your local Windows workspace.</small></div></div>
          </div>
          <div className="portal-auth-card-mini">
            <Icon name="info" size={18} />
            <p>Online card checkout appears only when a payment provider is configured by Scoutdesk. Otherwise paid plans are activated by our team after payment is verified.</p>
          </div>
        </aside>
        <div className="portal-auth-main">
          {children}
          {footer}
        </div>
      </div>
    </div>
  );
}

function LoginForm({ initialEmail = '', notice = '', onSubmit }) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => { if (initialEmail) setEmail(initialEmail); }, [initialEmail]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    const errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Enter the email address on your account.';
    if (!password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      await onSubmit({ email: email.trim(), password });
    } catch (err) {
      setError(err.message || 'Sign in failed. Please try again.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <div className="auth-card-head">
        <span className="eyebrow">Welcome back</span>
        <h2>Sign in to your portal</h2>
        <p>Use the email address and password provided by Scoutdesk. Administrator accounts open the Super Admin console after signing in.</p>
      </div>
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="Email address" required>
        <input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setFieldErrors((c) => ({ ...c, email: undefined })); }} autoComplete="email" placeholder="you@company.com" aria-invalid={Boolean(fieldErrors.email)} />
      </Field>
      {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
      <Field label="Password" required>
        <PasswordInput value={password} onChange={(event) => { setPassword(event.target.value); setFieldErrors((c) => ({ ...c, password: undefined })); }} autoComplete="current-password" placeholder="Your password" aria-invalid={Boolean(fieldErrors.password)} />
      </Field>
      {fieldErrors.password ? <span className="field-error">{fieldErrors.password}</span> : null}
      <div className="auth-row-between">
        <span className="fine"><Icon name="lock" size={13} /> Secure session · 15-minute access token</span>
        <span className="fine">Need access? Contact Scoutdesk.</span>
      </div>
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} {busy ? null : <Icon name="arrow" size={17} />}</button>
      <p className="auth-switch">Customer accounts and passwords are managed by a Scoutdesk Super Admin.</p>
    </form>
  );
}

/* Portal dashboard                                                    */
/* ------------------------------------------------------------------ */

const NAV = [
  { id: 'overview', label: 'Dashboard', icon: 'grid' },
  { id: 'organization', label: 'My organisation', icon: 'building' },
  { id: 'team', label: 'Team members', icon: 'users' },
  { id: 'subscription', label: 'Subscription', icon: 'layers' },
  { id: 'licenses', label: 'Licenses', icon: 'key' },
  { id: 'devices', label: 'Devices', icon: 'monitor' },
  { id: 'usage', label: 'Usage', icon: 'barChart' },
  { id: 'api', label: 'API assignment', icon: 'sparkles' },
  { id: 'billing', label: 'Billing', icon: 'card' },
  { id: 'invoices', label: 'Invoices', icon: 'fileText' },
  { id: 'notifications', label: 'Notifications', icon: 'inbox' },
  { id: 'support', label: 'Support', icon: 'lifeBuoy' },
  { id: 'security', label: 'Security', icon: 'shield' },
];

const TAB_IDS = new Set(NAV.map((item) => item.id));

function PortalDashboard({ me, onSignOut }) {
  const [tab, setTabState] = useState('overview');
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['overview']));
  const [orgId, setOrgId] = useState(me.organizations[0]?.id || '');
  const [notice, setNotice] = useState(null);
  const [unread, setUnread] = useState(0);
  const [bellItems, setBellItems] = useState([]);
  const [bellLoading, setBellLoading] = useState(false);
  const [issuedKey, setIssuedKey] = useState(null);
  const [paymentCheck, setPaymentCheck] = useState(null);
  const mounted = useRef(true);
  const flashTimer = useRef(null);
  const paymentChecked = useRef(false);

  const onUnauthorized = useCallback(() => { onSignOut({ silent: true }); }, [onSignOut]);
  const orgRes = usePortalResource(() => apiRequest('/portal/organization', { organizationId: orgId }), [orgId], onUnauthorized);
  const orgData = orgRes.data?.data || null;
  const role = orgData?.role || me.organizations.find((item) => item.id === orgId)?.role || 'member';
  const canManage = ['owner', 'admin'].includes(role);

  const flash = useCallback((tone, message) => {
    if (!mounted.current) return;
    setNotice({ tone, message });
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => { if (mounted.current) setNotice(null); }, 8000);
  }, []);

  const refreshOrg = useCallback((quiet = true) => orgRes.reload(quiet), [orgRes.reload]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; window.clearTimeout(flashTimer.current); };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    if (requestedTab && TAB_IDS.has(requestedTab)) {
      setTabState(requestedTab);
      setVisitedTabs((prev) => (prev.has(requestedTab) ? prev : new Set(prev).add(requestedTab)));
    }
  }, []);

  const setTab = useCallback((next) => {
    if (!TAB_IDS.has(next)) return;
    setTabState(next);
    setVisitedTabs((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
    try {
      const params = new URLSearchParams(window.location.search);
      if (next === 'overview') params.delete('tab'); else params.set('tab', next);
      const query = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    } catch { /* history unavailable */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Unread notification badge for the sidebar (populated from /portal/organization counts).
  useEffect(() => {
    if (orgData?.counts?.notifications_unread !== undefined) {
      setUnread(Number(orgData.counts.notifications_unread) || 0);
    }
  }, [orgData?.counts?.notifications_unread]);

  const loadBellNotifications = useCallback(async (quiet = false) => {
    if (!orgId) return;
    if (!quiet) setBellLoading(true);
    try {
      const result = await apiRequest('/portal/notifications', { organizationId: orgId });
      if (!mounted.current) return;
      setBellItems(Array.isArray(result?.data) ? result.data : []);
      if (typeof result?.unread === 'number') setUnread(result.unread);
    } catch (err) {
      if (err?.status === 401) onSignOut({ silent: true });
    } finally {
      if (mounted.current) setBellLoading(false);
    }
  }, [orgId, onSignOut]);

  useEffect(() => {
    if (!orgId) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadBellNotifications(true);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [orgId, loadBellNotifications]);

  async function handleSelectBellItem(item) {
    if (!item.read) {
      setBellItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, read: true } : row)));
      setUnread((prev) => Math.max(0, prev - 1));
      apiRequest(`/portal/notifications/${item.id}/read`, { method: 'POST', organizationId: orgId, body: {} }).catch(() => {});
    }
    if (item.action_url?.startsWith('/portal')) {
      const nextTab = new URLSearchParams(item.action_url.split('?')[1] || '').get('tab');
      if (nextTab && TAB_IDS.has(nextTab)) { setTab(nextTab); return; }
    }
    setTab('notifications');
  }

  async function handleMarkAllBellRead() {
    setBellItems((prev) => prev.map((row) => ({ ...row, read: true })));
    setUnread(0);
    try {
      await apiRequest('/portal/notifications/read-all', { method: 'POST', organizationId: orgId, body: {} });
    } catch (err) {
      if (err?.status === 401) onSignOut({ silent: true });
    }
  }

  // Hosted checkout return: ask the server to verify with the provider. A browser redirect alone never settles.
  useEffect(() => {
    if (paymentChecked.current || !orgId) return;
    const params = new URLSearchParams(window.location.search);
    const paymentId = params.get('payment_id');
    if (!paymentId) return;
    paymentChecked.current = true;
    setTabState('billing');
    (async () => {
      setPaymentCheck({ status: 'checking' });
      try {
        const result = await apiRequest(`/payments/${paymentId}/verify`, { method: 'POST', organizationId: orgId, body: {} });
        const status = result?.data?.status || 'pending';
        if (!mounted.current) return;
        setPaymentCheck({ status });
        flash(status === 'paid' ? 'success' : status === 'failed' ? 'danger' : 'info',
          status === 'paid' ? 'Payment verified with the provider. Your subscription is active.' : status === 'failed' ? 'The provider reported that the payment failed. No subscription was activated.' : 'Payment is still pending provider confirmation. It will activate automatically once confirmed.');
        refreshOrg(true);
      } catch (err) {
        if (!mounted.current) return;
        if (err?.status === 401) { onSignOut({ silent: true }); return; }
        setPaymentCheck({ status: 'error', message: err.message || 'Could not verify the payment with the provider.' });
      } finally {
        try {
          const next = new URLSearchParams(window.location.search);
          next.delete('payment_id');
          next.set('tab', 'billing');
          window.history.replaceState(null, '', `${window.location.pathname}?${next.toString()}`);
        } catch { /* ignore */ }
      }
    })();
  }, [orgId, flash, onSignOut, refreshOrg]);

  function showKey(key, note) {
    setIssuedKey({ key: key || '', note });
  }

  function switchOrg(nextId) {
    setOrgId(nextId);
    setUnread(0);
    setVisitedTabs(new Set([tab]));
  }

  if (!orgId) {
    return (
      <div className="portal-dash"><div className="portal-dash-load">
        <Notice tone="warn">Your account is not assigned to an active organisation. Contact Scoutdesk support to correct your access.</Notice>
      </div></div>
    );
  }

  if (orgRes.loading && !orgData) {
    return <div className="portal-dash"><div className="portal-dash-load"><PageSpinner label="Loading your customer portal…" /></div></div>;
  }

  const common = { orgId, orgData, onUnauthorized, flash, refreshOrg };

  return (
    <div className="portal-dash">
      <header className="dash-header">
        <div className="dash-header-inner">
          <div className="dash-header-left">
            <Brand href="/" />
            <span className="dash-divider" />
            <span className="dash-surface">Customer portal</span>
          </div>
          <div className="dash-header-right">
            <NotificationBell
              items={bellItems}
              unread={unread}
              loading={bellLoading}
              onOpen={() => loadBellNotifications(bellItems.length > 0)}
              onSelectItem={handleSelectBellItem}
              onMarkAllRead={handleMarkAllBellRead}
              onViewAll={() => setTab('notifications')}
            />
            <span className="dash-user">
              <span className="dash-avatar">{initials(me.user.name)}</span>
              <span><b>{me.user.name}</b><small>{me.user.email}</small></span>
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSignOut()}><Icon name="logout" size={15} /> Sign out</button>
          </div>
        </div>
      </header>

      <div className="dash-shell">
        <aside className="dash-side">
          <div className="dash-org-card">
            <span className="eyebrow">Organisation</span>
            {me.organizations.length > 1 ? (
              <select value={orgId} onChange={(event) => switchOrg(event.target.value)} aria-label="Select organisation">
                {me.organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            ) : <b>{orgData?.organization?.name || me.organizations[0]?.name || 'Organisation'}</b>}
            <span className="pill pill-indigo">{titleCase(role)}</span>
          </div>
          <nav className="dash-nav" aria-label="Portal sections">
            {NAV.map((item) => (
              <button key={item.id} type="button" className={`dash-nav-item ${tab === item.id ? 'is-active' : ''}`} onClick={() => setTab(item.id)} aria-current={tab === item.id ? 'page' : undefined}>
                <Icon name={item.icon} size={18} /> <span>{item.label}</span>
                {item.id === 'notifications' && unread > 0 ? <em>{unread}</em> : null}
              </button>
            ))}
          </nav>
          <div className="dash-side-help">
            <span className="icon-tile soft"><Icon name="lifeBuoy" size={19} /></span>
            <b>Need a hand?</b>
            <p>Questions about activation, billing or your plan? Open a ticket from the Support section.</p>
            <button type="button" className="link-btn text-link" onClick={() => setTab('support')}>Go to support <Icon name="arrow" size={14} /></button>
          </div>
        </aside>

        <div className="dash-main">
          {notice ? <Notice tone={notice.tone}>{notice.message}</Notice> : null}
          {paymentCheck?.status === 'error' ? <Notice tone="warn">{paymentCheck.message}</Notice> : null}
          {orgRes.error && orgData ? <Notice tone="warn">{orgRes.error} <button type="button" className="link-btn" onClick={() => orgRes.reload()}>Try again</button></Notice> : null}

          {!orgData ? (
            <div className="dash-panel">
              <Notice tone="danger">{orgRes.error || 'Your organisation could not be loaded right now.'} <button type="button" className="link-btn" onClick={() => orgRes.reload()}>Try again</button></Notice>
            </div>
          ) : null}

          {orgData && (tab === 'overview' || visitedTabs.has('overview')) ? <div hidden={tab !== 'overview'}><OverviewSection {...common} canManage={canManage} setTab={setTab} me={me} showKey={showKey} /></div> : null}
          {orgData && (tab === 'organization' || visitedTabs.has('organization')) ? <div hidden={tab !== 'organization'}><OrganizationSection {...common} me={me} /></div> : null}
          {orgData && (tab === 'team' || visitedTabs.has('team')) ? <div hidden={tab !== 'team'}><TeamSection {...common} canManage={canManage} /></div> : null}
          {orgData && (tab === 'subscription' || visitedTabs.has('subscription')) ? <div hidden={tab !== 'subscription'}><SubscriptionSection {...common} canManage={canManage} showKey={showKey} /></div> : null}
          {orgData && (tab === 'licenses' || visitedTabs.has('licenses')) ? <div hidden={tab !== 'licenses'}><LicensesSection {...common} setTab={setTab} /></div> : null}
          {orgData && (tab === 'devices' || visitedTabs.has('devices')) ? <div hidden={tab !== 'devices'}><DevicesSection {...common} canManage={canManage} /></div> : null}
          {orgData && (tab === 'usage' || visitedTabs.has('usage')) ? <div hidden={tab !== 'usage'}><UsageSection {...common} /></div> : null}
          {orgData && (tab === 'api' || visitedTabs.has('api')) ? <div hidden={tab !== 'api'}><ApiAssignmentSection {...common} setTab={setTab} /></div> : null}
          {orgData && (tab === 'billing' || visitedTabs.has('billing')) ? <div hidden={tab !== 'billing'}><BillingSection {...common} canManage={canManage} setTab={setTab} /></div> : null}
          {orgData && (tab === 'invoices' || visitedTabs.has('invoices')) ? <div hidden={tab !== 'invoices'}><InvoicesSection {...common} setTab={setTab} /></div> : null}
          {orgData && (tab === 'notifications' || visitedTabs.has('notifications')) ? <div hidden={tab !== 'notifications'}><NotificationsSection {...common} onUnreadChange={setUnread} setTab={setTab} /></div> : null}
          {orgData && (tab === 'support' || visitedTabs.has('support')) ? <div hidden={tab !== 'support'}><SupportSection {...common} /></div> : null}
          {orgData && (tab === 'security' || visitedTabs.has('security')) ? <div hidden={tab !== 'security'}><SecuritySection {...common} me={me} onSignOut={onSignOut} setTab={setTab} /></div> : null}
        </div>
      </div>

      <KeyReveal
        open={Boolean(issuedKey)}
        licenseKey={issuedKey?.key || ''}
        title="Your one-time licence key"
        note={issuedKey?.note || 'Keep this key somewhere safe. It is shown once and stored only as a hash — you can activate the desktop app with it or simply sign in during activation.'}
        onClose={() => setIssuedKey(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Root portal component                                               */
/* ------------------------------------------------------------------ */

export default function PortalApp() {
  const router = useRouter();
  const params = useSearchParams();
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    const email = params.get('email') || '';
    if (email) setLoginEmail(email);
    if (params.get('verified') === '1') setVerified(true);
  }, [params]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!getAccessToken()) { setBooting(false); return; }
      try {
        const profile = await apiRequest('/me');
        if (!active) return;
        if (profile?.admin) { setBooting(false); router.replace('/superadmin'); return; }
        setMe(profile);
      } catch {
        clearSession();
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => { active = false; };
  }, [router]);

  async function loadProfile() {
    const profile = await apiRequest('/me');
    if (profile?.admin) {
      clearSession();
      router.push('/superadmin');
      return null;
    }
    setMe(profile);
    return profile;
  }

  async function handleLogin(credentials) {
    const result = await apiRequest('/auth/login', { method: 'POST', auth: false, body: credentials });
    setSession(result);
    // loadProfile redirects administrator accounts to /superadmin (they receive tokens directly).
    await loadProfile();
  }

  const handleSignOut = useCallback(async ({ silent = false } = {}) => {
    if (!silent) await logoutSession(); else clearSession();
    setMe(null);
    setLoginNotice(silent ? 'Your session expired. Please sign in again.' : 'You have been signed out.');
  }, []);

  if (booting) {
    return <div className="portal-boot"><PageSpinner label="Checking your session…" /></div>;
  }

  if (me) {
    return <PortalDashboard me={me} onSignOut={handleSignOut} />;
  }

  return (
    <AuthShell>
      {verified ? <div className="auth-flash"><Notice tone="success">Email verified. You can sign in now.</Notice></div> : null}
      <LoginForm initialEmail={loginEmail} notice={loginNotice} onSubmit={handleLogin} />
    </AuthShell>
  );
}
