'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Brand from './Brand';
import { Icon } from './icons';
import { Field, KeyReveal, Notice, PageSpinner } from './ui';
import { apiRequest, clearSession, getAccessToken, logoutSession, setSession, STATIC_PREVIEW } from '../lib/api';
import { FALLBACK_PLANS, PLAN_COPY } from '../lib/content';
import { initials, titleCase } from '../lib/format';
import { usePortalResource } from './portal/shared';
import OverviewSection from './portal/OverviewSection';
import OrganizationSection from './portal/OrganizationSection';
import TeamSection from './portal/TeamSection';
import SubscriptionSection from './portal/SubscriptionSection';
import LicensesSection from './portal/LicensesSection';
import DevicesSection from './portal/DevicesSection';
import DownloadsSection from './portal/DownloadsSection';
import ChatSupportSection from './portal/ChatSupportSection';
import SecuritySection from './portal/SecuritySection';

const INVITE_KEY = 'sd_pending_invite';

function remember(storageKey, value) {
  try { window.sessionStorage.setItem(storageKey, value); } catch { /* per-tab storage unavailable */ }
}
function readRemembered(storageKey) {
  try { return window.sessionStorage.getItem(storageKey) || ''; } catch { return ''; }
}
function forget(storageKey) {
  try { window.sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
}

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
          <Link href="/download">Download</Link>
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
            <div><span><Icon name="users" size={18} /></span><div><b>Team &amp; device controls</b><small>Owners and admins invite colleagues, activate devices and deactivate lost PCs.</small></div></div>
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

function LoginForm({ initialEmail = '', notice = '', onSwitch, onForgot, onSubmit }) {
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
        <p>Use the email and password you registered with. Administrator accounts are taken to the Super Admin console after signing in.</p>
      </div>
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="Email address" required>
        <input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setFieldErrors((c) => ({ ...c, email: undefined })); }} autoComplete="email" placeholder="you@company.com" aria-invalid={Boolean(fieldErrors.email)} />
      </Field>
      {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
      <Field label="Password" required>
        <input type="password" value={password} onChange={(event) => { setPassword(event.target.value); setFieldErrors((c) => ({ ...c, password: undefined })); }} autoComplete="current-password" placeholder="Your password" aria-invalid={Boolean(fieldErrors.password)} />
      </Field>
      {fieldErrors.password ? <span className="field-error">{fieldErrors.password}</span> : null}
      <div className="auth-row-between">
        <span className="fine"><Icon name="lock" size={13} /> Secure session · 15-minute access token</span>
        <button type="button" className="link-btn" onClick={onForgot}>Forgot password?</button>
      </div>
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} {busy ? null : <Icon name="arrow" size={17} />}</button>
      <p className="auth-switch">New to Scoutdesk? <button type="button" className="link-btn" onClick={() => onSwitch('register')}>Create an account</button></p>
    </form>
  );
}

function RegisterForm({ plan, onSwitch, onSubmit }) {
  const [form, setForm] = useState({ name: '', email: '', organization_name: '', password: '', password_confirmation: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const planCopy = plan ? PLAN_COPY[plan] : null;
  const planName = plan ? (FALLBACK_PLANS.find((item) => item.code === plan)?.name || plan) : '';

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    const errors = {};
    if (form.name.trim().length < 2) errors.name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address.';
    if (form.organization_name.trim().length < 2) errors.organization_name = 'Enter your organisation or business name.';
    if (form.password.length < 12) errors.password = 'Use at least 12 characters for your password.';
    if (form.password !== form.password_confirmation) errors.password_confirmation = 'The passwords do not match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      await onSubmit({
        name: form.name.trim(), email: form.email.trim(), organization_name: form.organization_name.trim(),
        password: form.password, password_confirmation: form.password_confirmation,
      });
    } catch (err) {
      setError(err.message || 'Registration failed. Please check the form and try again.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <div className="auth-card-head">
        <span className="eyebrow">Create your account</span>
        <h2>Start with a guided demo</h2>
        <p>Create your organisation and owner account. We&apos;ll email a verification link before you can sign in.</p>
      </div>
      {planName ? <div className="auth-plan-note"><Icon name="card" size={17} /><span>Registering for the <b>{planName}</b> plan{planCopy?.tagline ? ` · ${planCopy.tagline}` : ''}. You can request a demo first and choose a plan later.</span></div> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="form-row">
        <div>
          <Field label="Your name" required>
            <input type="text" value={form.name} onChange={(event) => update('name', event.target.value)} autoComplete="name" placeholder="Ayesha Khan" aria-invalid={Boolean(fieldErrors.name)} />
          </Field>
          {fieldErrors.name ? <span className="field-error">{fieldErrors.name}</span> : null}
        </div>
        <div>
          <Field label="Organisation name" required>
            <input type="text" value={form.organization_name} onChange={(event) => update('organization_name', event.target.value)} autoComplete="organization" placeholder="Khan & Co." aria-invalid={Boolean(fieldErrors.organization_name)} />
          </Field>
          {fieldErrors.organization_name ? <span className="field-error">{fieldErrors.organization_name}</span> : null}
        </div>
      </div>
      <div>
        <Field label="Work email" required>
          <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} autoComplete="email" placeholder="you@company.com" aria-invalid={Boolean(fieldErrors.email)} />
        </Field>
        {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
      </div>
      <div className="form-row">
        <div>
          <Field label="Password" required hint="At least 12 characters.">
            <input type="password" value={form.password} onChange={(event) => update('password', event.target.value)} autoComplete="new-password" placeholder="12+ characters" aria-invalid={Boolean(fieldErrors.password)} />
          </Field>
          {fieldErrors.password ? <span className="field-error">{fieldErrors.password}</span> : null}
        </div>
        <div>
          <Field label="Confirm password" required>
            <input type="password" value={form.password_confirmation} onChange={(event) => update('password_confirmation', event.target.value)} autoComplete="new-password" placeholder="Repeat password" aria-invalid={Boolean(fieldErrors.password_confirmation)} />
          </Field>
          {fieldErrors.password_confirmation ? <span className="field-error">{fieldErrors.password_confirmation}</span> : null}
        </div>
      </div>
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'} {busy ? null : <Icon name="arrow" size={17} />}</button>
      <p className="auth-terms">By creating an account you agree to our <Link href="/legal#terms">Terms</Link> and <Link href="/legal#privacy">Privacy Policy</Link>.</p>
      <p className="auth-switch">Already have an account? <button type="button" className="link-btn" onClick={() => onSwitch('login')}>Sign in</button></p>
    </form>
  );
}

function ForgotForm({ onBack, onSubmit }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter the email address on your account.'); return; }
    setBusy(true);
    try {
      const result = await onSubmit(email.trim());
      setSent(result?.message || 'If that email belongs to an account, password reset instructions will be sent.');
    } catch (err) {
      setError(err.message || 'Could not request a reset. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <div className="auth-card-head">
        <span className="eyebrow">Account recovery</span>
        <h2>Forgot your password?</h2>
        <p>Enter your account email and we&apos;ll send a secure link to set a new password. The link returns you to this portal.</p>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {sent ? (
        <>
          <Notice tone="success">{sent}</Notice>
          <p className="fine">Didn&apos;t receive it? Check your spam folder, or contact support if your organisation&apos;s email is misconfigured.</p>
          <button type="button" className="btn btn-secondary btn-block" onClick={onBack}>Back to sign in</button>
        </>
      ) : (
        <>
          <Field label="Email address" required>
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@company.com" />
          </Field>
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Sending link…' : 'Send reset link'} {busy ? null : <Icon name="mail" size={17} />}</button>
          <p className="auth-switch"><button type="button" className="link-btn" onClick={onBack}>Back to sign in</button></p>
        </>
      )}
    </form>
  );
}

function ResetForm({ token, email, onDone }) {
  const [form, setForm] = useState({ email: email || '', password: '', password_confirmation: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    const errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter your account email.';
    if (form.password.length < 12) errors.password = 'Use at least 12 characters.';
    if (form.password !== form.password_confirmation) errors.password_confirmation = 'The passwords do not match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST', auth: false,
        body: { token, email: form.email.trim(), password: form.password, password_confirmation: form.password_confirmation },
      });
      onDone(form.email.trim());
    } catch (err) {
      setError(err.message || 'This reset link is invalid or has expired. Request a new one.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <div className="auth-card-head">
        <span className="eyebrow">Choose a new password</span>
        <h2>Reset your password</h2>
        <p>Resetting your password signs out existing sessions. Use at least 12 characters.</p>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div>
        <Field label="Account email" required>
          <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} autoComplete="email" />
        </Field>
        {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
      </div>
      <Field label="New password" required>
        <input type="password" value={form.password} onChange={(event) => update('password', event.target.value)} autoComplete="new-password" placeholder="At least 12 characters" />
      </Field>
      {fieldErrors.password ? <span className="field-error">{fieldErrors.password}</span> : null}
      <Field label="Confirm new password" required>
        <input type="password" value={form.password_confirmation} onChange={(event) => update('password_confirmation', event.target.value)} autoComplete="new-password" placeholder="Repeat new password" />
      </Field>
      {fieldErrors.password_confirmation ? <span className="field-error">{fieldErrors.password_confirmation}</span> : null}
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Saving password…' : 'Save new password'} {busy ? null : <Icon name="arrow" size={17} />}</button>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Portal dashboard                                                    */
/* ------------------------------------------------------------------ */

const NAV = [
  { id: 'overview', label: 'Dashboard', icon: 'grid' },
  { id: 'organization', label: 'My organisation', icon: 'building' },
  { id: 'team', label: 'Team members', icon: 'users' },
  { id: 'subscription', label: 'Subscription', icon: 'layers' },
  { id: 'licenses', label: 'Licenses', icon: 'key' },
  { id: 'devices', label: 'Devices', icon: 'monitor' },
  { id: 'downloads', label: 'Downloads', icon: 'download' },
  { id: 'support', label: 'Chat support', icon: 'message' },
  { id: 'security', label: 'Security', icon: 'shield' },
];

const TAB_IDS = new Set(NAV.map((item) => item.id));

function PortalDashboard({ me, onSignOut, onRefreshMe }) {
  const [tab, setTabState] = useState('overview');
  const [orgId, setOrgId] = useState(me.organizations[0]?.id || '');
  const [notice, setNotice] = useState(null);
  const [unread, setUnread] = useState(0);
  const [issuedKey, setIssuedKey] = useState(null);
  const [pendingInvite, setPendingInvite] = useState('');
  const [inviteAcceptBusy, setInviteAcceptBusy] = useState(false);
  const [inviteAcceptError, setInviteAcceptError] = useState('');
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
    if (requestedTab && TAB_IDS.has(requestedTab)) setTabState(requestedTab);
    const token = params.get('invite') || readRemembered(INVITE_KEY);
    if (token) setPendingInvite(token);
  }, []);

  const setTab = useCallback((next) => {
    if (!TAB_IDS.has(next)) return;
    setTabState(next);
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete('invite');
      params.delete('mode');
      if (next === 'overview') params.delete('tab'); else params.set('tab', next);
      const query = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    } catch { /* history unavailable */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Unread support-chat badge for the sidebar, refreshed with the organisation summary and chat reads.
  useEffect(() => {
    if (orgData?.counts) setUnread(Number(orgData.counts.support_unread || 0));
  }, [orgData?.counts?.support_unread, orgData?.organization?.id]);

  // While the customer is on another portal tab, poll the unread counter so new replies from
  // Scoutdesk Support show up on the Chat support nav item without a page refresh.
  useEffect(() => {
    if (!orgId || tab === 'support') return undefined;
    let cancelled = false;
    let timer = null;
    async function check() {
      try {
        const result = await apiRequest('/portal/support/chat', { organizationId: orgId });
        if (!cancelled) setUnread(Number(result?.data?.unread || 0));
      } catch (err) {
        if (err?.status === 401) { onSignOut({ silent: true }); return; }
      }
      if (!cancelled) timer = window.setTimeout(check, 20000);
    }
    check();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [orgId, tab, onSignOut]);

  // Hosted checkout return: ask the server to verify with the provider. A browser redirect alone never settles.
  useEffect(() => {
    if (paymentChecked.current || !orgId) return;
    const params = new URLSearchParams(window.location.search);
    const paymentId = params.get('payment_id');
    if (!paymentId) return;
    paymentChecked.current = true;
    setTabState('subscription');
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
          next.set('tab', 'subscription');
          window.history.replaceState(null, '', `${window.location.pathname}?${next.toString()}`);
        } catch { /* ignore */ }
      }
    })();
  }, [orgId, flash, onSignOut, refreshOrg]);

  const acceptInvite = useCallback(async () => {
    if (!pendingInvite) return;
    setInviteAcceptError('');
    setInviteAcceptBusy(true);
    try {
      const result = await apiRequest('/invitations/accept', { method: 'POST', body: { token: pendingInvite } });
      forget(INVITE_KEY);
      setPendingInvite('');
      flash('success', `You joined ${result.organization?.name || 'the organisation'} as ${result.role || 'member'}.`);
      await onRefreshMe();
      await orgRes.reload(true);
    } catch (err) {
      if (err?.status === 401) { onSignOut({ silent: true }); return; }
      setInviteAcceptError(err.message || 'This invitation could not be accepted.');
    } finally {
      setInviteAcceptBusy(false);
    }
  }, [pendingInvite, flash, onRefreshMe, orgRes, onSignOut]);

  function dismissInvite() {
    forget(INVITE_KEY);
    setPendingInvite('');
    setInviteAcceptError('');
  }

  function showKey(key, note) {
    setIssuedKey({ key: key || '', note });
  }

  function switchOrg(nextId) {
    setOrgId(nextId);
    setUnread(0);
  }

  if (!orgId) {
    return (
      <div className="portal-dash"><div className="portal-dash-load">
        <Notice tone="warn">Your account is not an active member of any organisation yet. Accept your team invitation or contact support.</Notice>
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
            <Link href="/download" className="dash-head-link"><Icon name="download" size={16} /> Download app</Link>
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
                {item.id === 'support' && unread > 0 ? <em>{unread}</em> : null}
              </button>
            ))}
          </nav>
          <div className="dash-side-help">
            <span className="icon-tile soft"><Icon name="lifeBuoy" size={19} /></span>
            <b>Need a hand?</b>
            <p>Questions about activation, billing or your plan? Chat directly with our team from Chat support.</p>
            <button type="button" className="link-btn text-link" onClick={() => setTab('support')}>Open chat <Icon name="arrow" size={14} /></button>
          </div>
        </aside>

        <div className="dash-main">
          {pendingInvite ? (
            <div className="invite-banner">
              <span className="icon-tile indigo"><Icon name="mail" size={20} /></span>
              <div>
                <b>You have a team invitation</b>
                <p>Accept it to join the organisation. Sign in with the invited email address — invitations are single-use and expire after seven days.</p>
                {inviteAcceptError ? <span className="field-error">{inviteAcceptError}</span> : null}
              </div>
              <div className="invite-banner-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={acceptInvite} disabled={inviteAcceptBusy}>{inviteAcceptBusy ? 'Joining…' : 'Accept invitation'}</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={dismissInvite}>Dismiss</button>
              </div>
            </div>
          ) : null}

          {notice ? <Notice tone={notice.tone}>{notice.message}</Notice> : null}
          {paymentCheck?.status === 'error' ? <Notice tone="warn">{paymentCheck.message}</Notice> : null}
          {orgRes.error && orgData ? <Notice tone="warn">{orgRes.error} <button type="button" className="link-btn" onClick={() => orgRes.reload()}>Try again</button></Notice> : null}

          {!orgData ? (
            <div className="dash-panel">
              <Notice tone="danger">{orgRes.error || 'Your organisation could not be loaded right now.'} <button type="button" className="link-btn" onClick={() => orgRes.reload()}>Try again</button></Notice>
            </div>
          ) : null}

          {orgData && tab === 'overview' ? <OverviewSection {...common} canManage={canManage} setTab={setTab} me={me} showKey={showKey} /> : null}
          {orgData && tab === 'organization' ? <OrganizationSection {...common} me={me} /> : null}
          {orgData && tab === 'team' ? <TeamSection {...common} canManage={canManage} /> : null}
          {orgData && tab === 'subscription' ? <SubscriptionSection {...common} canManage={canManage} showKey={showKey} /> : null}
          {orgData && tab === 'licenses' ? <LicensesSection {...common} setTab={setTab} /> : null}
          {orgData && tab === 'devices' ? <DevicesSection {...common} canManage={canManage} /> : null}
          {orgData && tab === 'downloads' ? <DownloadsSection {...common} /> : null}
          {orgData && tab === 'support' ? <ChatSupportSection {...common} onUnreadChange={setUnread} /> : null}
          {orgData && tab === 'security' ? <SecuritySection {...common} me={me} onSignOut={onSignOut} setTab={setTab} /> : null}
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
  const [mode, setMode] = useState('login');
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [verified, setVerified] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState('');

  useEffect(() => {
    const modeParam = params.get('mode');
    const invite = params.get('invite');
    const reset = params.get('reset_token');
    const email = params.get('email') || '';
    const plan = params.get('plan') || '';
    if (invite) remember(INVITE_KEY, invite);
    if (plan) setSelectedPlan(plan);
    if (reset) { setResetToken(reset); setMode('reset'); if (email) setLoginEmail(email); }
    else if (modeParam === 'register') setMode('register');
    else if (modeParam === 'forgot') setMode('forgot');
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

  async function handleRegister(payload) {
    const result = await apiRequest('/auth/register', { method: 'POST', auth: false, body: payload });
    setLoginEmail(payload.email);
    setVerified(false);
    setMode('registered');
    return result;
  }

  async function handleSignOut({ silent = false } = {}) {
    if (!silent) await logoutSession(); else clearSession();
    setMe(null);
    setLoginNotice(silent ? 'Your session expired. Please sign in again.' : 'You have been signed out.');
    setMode('login');
  }

  async function refreshMe() {
    try { const profile = await apiRequest('/me'); setMe(profile); } catch { /* keep current profile */ }
  }

  if (STATIC_PREVIEW) {
    return (
      <AuthShell>
        <div className="auth-card">
          <div className="auth-card-head">
            <span className="eyebrow">Static website preview</span>
            <h2>Portal sign-in is not connected here</h2>
            <p>This copy of the Scoutdesk website is served as a static frontend. Product pages, pricing and the Windows download work here, but the customer portal needs the Scoutdesk account service, which is not connected to this preview.</p>
          </div>
          <Notice tone="info">Already using Scoutdesk on Windows? Open the customer portal from your own Scoutdesk installation, or download the app to get started.</Notice>
          <div className="auth-preview-actions">
            <Link href="/download" className="btn btn-primary btn-lg btn-block">Download for Windows <Icon name="arrow" size={17} /></Link>
            <Link href="/" className="btn btn-secondary btn-lg btn-block">Back to website</Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  if (booting) {
    return <div className="portal-boot"><PageSpinner label="Checking your session…" /></div>;
  }

  if (me) {
    return <PortalDashboard me={me} onSignOut={handleSignOut} onRefreshMe={refreshMe} />;
  }

  return (
    <AuthShell>
      {verified ? <div className="auth-flash"><Notice tone="success">Email verified. You can sign in now.</Notice></div> : null}
      {mode === 'login' ? (
        <LoginForm initialEmail={loginEmail} notice={loginNotice} onSwitch={setMode} onForgot={() => setMode('forgot')} onSubmit={handleLogin} />
      ) : null}
      {mode === 'register' ? (
        <RegisterForm plan={selectedPlan} onSwitch={setMode} onSubmit={handleRegister} />
      ) : null}
      {mode === 'registered' ? (
        <div className="auth-card auth-verify">
          <span className="auth-verify-icon"><Icon name="mail" size={30} /></span>
          <span className="eyebrow">One more step</span>
          <h2>Check your email to verify</h2>
          <p>We sent a verification link to <b>{loginEmail}</b>. Open it to activate your account, then come back and sign in.</p>
          <div className="notice notice-info"><Icon name="info" size={18} /><span>The link is time-limited and signed. If you don&apos;t see the email, check your spam folder or contact support.</span></div>
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => { setMode('login'); setLoginNotice(''); }}>Go to sign in <Icon name="arrow" size={17} /></button>
          <p className="auth-switch">Wrong email address? <button type="button" className="link-btn" onClick={() => setMode('register')}>Register again</button></p>
        </div>
      ) : null}
      {mode === 'forgot' ? (
        <ForgotForm onBack={() => setMode('login')} onSubmit={(email) => apiRequest('/auth/password/forgot', { method: 'POST', auth: false, body: { email } })} />
      ) : null}
      {mode === 'reset' ? (
        <ResetForm token={resetToken} email={loginEmail} onDone={(email) => { setLoginEmail(email); setLoginNotice('Password updated. Sign in with your new password.'); setResetToken(''); setMode('login'); router.replace('/portal'); }} />
      ) : null}
    </AuthShell>
  );
}
