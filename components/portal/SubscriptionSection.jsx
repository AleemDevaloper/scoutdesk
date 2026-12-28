'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { FALLBACK_PLANS, PLAN_COPY } from '../../lib/content';
import { compactNumber, daysLeft, formatDate, formatInterval, money, priceOf, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';

const GATEWAY_ICONS = { manual: 'building', stripe: 'card', jazzcash: 'phone' };

function checkoutErrorMessage(err) {
  const code = err?.code || err?.payload?.error?.code || '';
  if (code === 'payments_unavailable' || err?.status === 503) {
    return 'Online checkout is not enabled yet. No payment provider is configured, so no charge was made. Contact sales to arrange a bank transfer or wallet payment.';
  }
  if (code === 'price_unavailable') return 'That billing term or currency is not available for this plan yet. Choose another term or contact sales.';
  if (code === 'provider_credential_invalid') return 'The selected payment provider is not configured correctly. Contact support.';
  return err?.message || 'Checkout could not be started. No charge was made.';
}

function RedirectForm({ checkout }) {
  const formRef = useRef(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current) return;
    submitted.current = true;
    formRef.current?.submit();
  }, []);
  return (
    <form ref={formRef} method="post" action={checkout.endpoint} className="portal-gateway-form">
      {Object.entries(checkout.fields || {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={String(value ?? '')} />
      ))}
      <p className="fine">Redirecting you to the payment provider&apos;s secure page… If nothing happens, use the button below.</p>
      <button type="submit" className="btn btn-primary">Continue to payment <Icon name="external" size={15} /></button>
    </form>
  );
}

function PlanCard({ plan, currentSubscription, onSubscribe, onRenew, onSwitch, busyKey }) {
  const copy = PLAN_COPY[plan.code] || {};
  const limits = plan.limits || {};
  const prices = plan.prices || [];
  const monthly = priceOf(plan, 'month');
  const yearly = priceOf(plan, 'year');
  const isPaid = plan.code !== 'trial';
  const isCurrent = currentSubscription && currentSubscription.plan_id === plan.id;
  return (
    <div className={`portal-plan ${plan.code === 'team' ? 'is-featured' : ''}`}>
      <div className="portal-plan-head">
        <span className="portal-plan-tag">{isCurrent ? 'Your current plan' : copy.tagline || (isPaid ? 'Paid plan' : 'Demo plan')}</span>
        <h3>{plan.name}</h3>
        <p>{plan.description}</p>
      </div>
      {isPaid ? (
        <div className="portal-plan-price">
          {monthly ? <><b>{money(monthly.amount_minor, monthly.currency)}</b><span>/month</span></> : <b>Contact us</b>}
        </div>
      ) : <div className="portal-plan-price"><b>Time-boxed</b><span>demo</span></div>}
      {isPaid && yearly ? <p className="fine">or {money(yearly.amount_minor, yearly.currency)} per year</p> : null}
      <ul className="portal-plan-list">
        <li><Icon name="users" size={15} /> {limits.users ?? '—'} team {Number(limits.users) === 1 ? 'member' : 'members'}</li>
        <li><Icon name="monitor" size={15} /> {limits.devices ?? '—'} desktop {Number(limits.devices) === 1 ? 'device' : 'devices'}</li>
        <li><Icon name="sparkles" size={15} /> {compactNumber(limits.ai_monthly_tokens)} AI tokens / month</li>
        <li><Icon name="send" size={15} /> {compactNumber(limits.campaigns)} active campaigns</li>
        <li><Icon name="wifiOff" size={15} /> {plan.offline_grace_hours ?? 24}h offline grace</li>
      </ul>
      {isPaid ? (
        <div className="portal-plan-actions">
          {currentSubscription && ['active', 'trialing', 'grace_period', 'past_due', 'cancelled'].includes(currentSubscription.status) ? (
            <>
              {isCurrent ? (
                <button type="button" className="btn btn-primary btn-block" disabled={busyKey === `renew-${plan.id}`} onClick={() => onRenew(plan)}>
                  {busyKey === `renew-${plan.id}` ? 'Starting renewal…' : 'Renew this plan'} <Icon name="refresh" size={15} />
                </button>
              ) : ['active', 'trialing', 'grace_period', 'past_due'].includes(currentSubscription.status) ? (
                <button type="button" className="btn btn-primary btn-block" disabled={prices.length === 0} onClick={() => onSwitch(plan)}>
                  Switch to {plan.name} <Icon name="arrow" size={15} />
                </button>
              ) : (
                <button type="button" className="btn btn-secondary btn-block" disabled={prices.length === 0} onClick={() => onSubscribe(plan)}>
                  Subscribe to {plan.name} <Icon name="arrow" size={15} />
                </button>
              )}
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-block" disabled={prices.length === 0} onClick={() => onSubscribe(plan)}>
              {prices.length === 0 ? 'Pricing not published' : `Subscribe to ${plan.name}`} {prices.length === 0 ? null : <Icon name="arrow" size={15} />}
            </button>
          )}
        </div>
      ) : <span className="portal-plan-note">Used for guided demos</span>}
    </div>
  );
}

export default function SubscriptionSection({ orgId, orgData, canManage, onUnauthorized, flash, refreshOrg, showKey, onIssuedKeyClose }) {
  const orgRes = orgData;
  const billingRes = usePortalResource(() => apiRequest('/portal/billing', { organizationId: orgId }), [orgId], onUnauthorized);
  const plansRes = usePortalResource(() => apiRequest('/plans', { auth: false }), [], onUnauthorized);
  const plans = plansRes.data ? rowsOf(plansRes.data) : [];
  const billing = billingRes.data?.data || null;
  const subscriptions = billing?.subscriptions || (orgRes.subscription ? [orgRes.subscription] : []);
  const currentSub = subscriptions.find((sub) => ['active', 'trialing', 'grace_period', 'past_due'].includes(sub.status)) || subscriptions.find((sub) => sub.status === 'pending') || subscriptions[0] || null;
  const activeSub = currentSub && ['active', 'trialing', 'grace_period', 'past_due'].includes(currentSub.status) ? currentSub : null;
  const trial = orgRes.trial;
  const activeTrial = trial && trial.status === 'active' && trial.ends_at && new Date(trial.ends_at).getTime() > Date.now() ? trial : null;
  const paidPlans = useMemo(() => plans.filter((plan) => plan.code !== 'trial'), [plans]);

  const [trialBusy, setTrialBusy] = useState(false);
  const [checkoutCtx, setCheckoutCtx] = useState(null);
  const [choice, setChoice] = useState({ interval: 'month', currency: 'USD', gateway: '' });
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutResult, setCheckoutResult] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const gateways = billing?.gateways || [];
  const defaultCurrency = billing?.default_currency || 'USD';
  const ctxPlan = checkoutCtx?.plan || null;
  const ctxPrices = useMemo(() => {
    if (!ctxPlan) return [];
    const prices = ctxPlan.prices || [];
    if (checkoutCtx.purpose === 'renewal' && checkoutCtx.subscription) {
      return prices.filter((price) => price.interval === checkoutCtx.subscription.billing_interval && price.currency === checkoutCtx.subscription.currency);
    }
    return prices;
  }, [ctxPlan, checkoutCtx]);
  const intervals = useMemo(() => [...new Set(ctxPrices.map((price) => price.interval))], [ctxPrices]);
  const currencies = useMemo(() => [...new Set(ctxPrices.filter((price) => price.interval === choice.interval).map((price) => price.currency))], [ctxPrices, choice.interval]);
  const selectedPrice = ctxPrices.find((price) => price.interval === choice.interval && price.currency === choice.currency) || null;

  function openCheckout(purpose, plan, subscription = null) {
    const prices = plan.prices || [];
    let interval = 'month';
    let currency = defaultCurrency;
    if (purpose === 'renewal' && subscription) {
      interval = subscription.billing_interval;
      currency = subscription.currency;
    }
    if (!prices.some((price) => price.interval === interval && price.currency === currency)) {
      const fallback = prices.find((price) => price.interval === interval) || prices[0];
      if (fallback) { interval = fallback.interval; currency = fallback.currency; }
    }
    const preferred = gateways.find((gateway) => gateway.default) || gateways[0];
    setChoice({ interval, currency, gateway: preferred?.code || '' });
    setCheckoutError('');
    setCheckoutCtx({ purpose, plan, subscription });
  }

  async function submitCheckout(event) {
    event.preventDefault();
    if (!checkoutCtx) return;
    setCheckoutError('');
    if (!selectedPrice) { setCheckoutError('Choose an available billing term and currency.'); return; }
    setCheckoutBusy(true);
    try {
      const key = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const body = {
        organization_id: orgId, plan_id: ctxPlan.id, billing_interval: choice.interval, currency: choice.currency,
        purpose: checkoutCtx.purpose, idempotency_key: key,
      };
      if (choice.gateway) body.gateway = choice.gateway;
      if (checkoutCtx.subscription?.id) body.subscription_id = checkoutCtx.subscription.id;
      const result = await apiRequest('/subscriptions/checkout', { method: 'POST', organizationId: orgId, body });
      const payload = result?.data || {};
      setCheckoutCtx(null);
      const checkout = payload.checkout || {};
      if (checkout.type === 'redirect' && checkout.redirect_url) {
        flash('info', 'Redirecting you to the secure payment page…');
        window.location.href = checkout.redirect_url;
        return;
      }
      setCheckoutResult(payload);
      billingRes.reload(true);
      refreshOrg(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setCheckoutError(checkoutErrorMessage(err));
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function requestTrial() {
    setTrialBusy(true);
    try {
      const result = await apiRequest('/trials/request', { method: 'POST', organizationId: orgId, body: { organization_id: orgId } });
      showKey(result.license_key, `Your ${result.trial?.trial_days || ''}-day guided demo is active. Save this one-time licence key and use it to activate the desktop app.`);
      flash('success', 'Guided demo started. Save the one-time licence key shown.');
      await refreshOrg();
      await billingRes.reload(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      flash('danger', err.message || 'Could not start the guided demo.');
    } finally {
      setTrialBusy(false);
    }
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    setCancelError('');
    if (cancelReason.trim().length < 4) { setCancelError('Tell us briefly why you are cancelling (at least 4 characters).'); return; }
    setCancelBusy(true);
    try {
      await apiRequest('/subscriptions/cancel', { method: 'POST', organizationId: orgId, body: { subscription_id: cancelTarget.id, reason: cancelReason.trim() } });
      setCancelTarget(null);
      setCancelReason('');
      flash('success', 'Subscription cancelled. It will not renew; paid access remains through the end of the period.');
      await billingRes.reload(true);
      await refreshOrg(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setCancelError(err.message || 'Could not cancel the subscription.');
    } finally {
      setCancelBusy(false);
    }
  }

  const loading = billingRes.loading && !billing;
  const resultType = checkoutResult?.checkout?.type;
  const resultPayment = checkoutResult?.payment;

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Subscription"
        title="Plans, renewals and billing terms."
        subtitle="Monthly and annual prices are loaded live from Scoutdesk. Payments are confirmed by the payment provider or by our finance team — never by the browser."
        onRefresh={() => { billingRes.reload(); plansRes.reload(true); refreshOrg(true); }}
        busy={billingRes.loading}
      />

      <SectionError message={billingRes.error || plansRes.error} onRetry={() => { billingRes.reload(); plansRes.reload(); }} />

      {loading ? <div className="dash-card"><p className="muted">Loading subscription details…</p></div> : (
        <>
          {gateways.length === 0 ? (
            <div className="portal-notice">
              <Icon name="card" size={19} />
              <div>
                <b>Online checkout is not enabled yet.</b>
                <p>No payment provider is configured, so checkout will respond with <code className="inline-code">payments_unavailable</code> and no charge can be made. You can still pick a plan and <Link href="/contact?topic=sales" className="text-link">contact sales</Link> to arrange a bank transfer or wallet payment. Scoutdesk finance activates the subscription once payment is verified.</p>
              </div>
            </div>
          ) : (
            <div className="portal-gateway-row">
              <span className="fine"><Icon name="lock" size={14} /> Available payment methods:</span>
              {gateways.map((gateway) => (
                <Pill key={gateway.code} tone={gateway.default ? 'indigo' : 'neutral'}>
                  {gateway.label}{gateway.default ? ' · default' : ''}
                </Pill>
              ))}
            </div>
          )}

          <div className="dash-two-col">
            <div className="dash-card">
              <div className="dash-card-head">
                <h2><Icon name="card" size={18} /> Current subscription</h2>
                <Pill tone={currentSub ? statusTone(currentSub.status) : 'neutral'}>{currentSub ? titleCase(currentSub.status) : 'None yet'}</Pill>
              </div>
              {currentSub ? (
                <>
                  <dl className="dash-dl">
                    <div><dt>Plan</dt><dd>{currentSub.plan_name || orgRes.plan?.name || planName(paidPlans, currentSub.plan_id)}</dd></div>
                    <div><dt>Status</dt><dd>{titleCase(currentSub.status)}</dd></div>
                    <div><dt>Billing term</dt><dd>{formatInterval(currentSub.billing_interval)} · {money(currentSub.amount_minor, currentSub.currency)}</dd></div>
                    <div><dt>Current period</dt><dd>{currentSub.period_starts_at ? formatDate(currentSub.period_starts_at) : 'Pending'} → {currentSub.period_ends_at ? formatDate(currentSub.period_ends_at) : 'Pending'}</dd></div>
                    <div><dt>Grace period ends</dt><dd>{currentSub.grace_ends_at ? formatDate(currentSub.grace_ends_at, { time: true }) : '—'}</dd></div>
                    <div><dt>Renewal</dt><dd>{activeSub ? 'Renews on the period end date unless cancelled' : currentSub.status === 'cancelled' ? 'Will not renew' : titleCase(currentSub.status)}</dd></div>
                  </dl>
                  <div className="dash-card-actions">
                    {activeSub && canManage ? (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => { const plan = paidPlans.find((item) => item.id === activeSub.plan_id); if (plan) openCheckout('renewal', plan, activeSub); else flash('info', 'This subscription is not linked to a published plan. Contact sales to renew.'); }} disabled={gateways.length === 0}>
                          <Icon name="refresh" size={15} /> Renew now
                        </button>
                        <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { setCancelTarget(activeSub); setCancelReason(''); setCancelError(''); }}>Cancel subscription</button>
                      </>
                    ) : null}
                  </div>
                  {!canManage ? <p className="fine">Only organisation owners and admins can renew or cancel a subscription.</p> : null}
                </>
              ) : (
                <>
                  <p className="dash-lead">No subscription is attached to {orgRes.organization.name} yet. Choose a plan below, or request a guided demo to evaluate Scoutdesk first.</p>
                  {orgRes.plan ? <Notice tone="info">Your organisation currently has an admin-provisioned <b>{orgRes.plan.name}</b> licence. Subscribing replaces manual provisioning with a self-service billing cycle.</Notice> : null}
                </>
              )}
            </div>

            <div className="dash-card">
              <div className="dash-card-head">
                <h2><Icon name="sparkles" size={18} /> Guided demo</h2>
                <Pill tone={activeTrial ? 'green' : trial ? 'neutral' : 'indigo'}>{activeTrial ? 'Active' : trial ? titleCase(trial.status) : 'Not started'}</Pill>
              </div>
              {activeTrial ? (
                <>
                  <p className="dash-lead">Demo active until <b>{formatDate(activeTrial.ends_at, { time: true })}</b> ({daysLeft(activeTrial.ends_at)} days left).</p>
                  <div className="trial-progress"><span style={{ width: `${Math.min(100, Math.max(4, 100 - ((daysLeft(activeTrial.ends_at) || 0) / 14) * 100))}%` }} /></div>
                  <p className="fine">Demo duration and limits are set centrally by Scoutdesk. When the demo ends, desktop editing becomes restricted, but your local workspace data is never deleted.</p>
                  <div className="dash-card-actions">
                    <Link href="/contact?topic=sales" className="btn btn-primary btn-sm">Upgrade to a paid plan <Icon name="arrow" size={15} /></Link>
                  </div>
                </>
              ) : trial ? (
                <>
                  <p className="dash-lead">This organisation has already used its guided demo ({titleCase(trial.status)}). Each organisation is eligible for one demo.</p>
                  <div className="dash-card-actions">
                    <Link href="/contact?topic=sales" className="btn btn-primary btn-sm">Talk to sales <Icon name="arrow" size={15} /></Link>
                  </div>
                </>
              ) : (
                <>
                  <p className="dash-lead">Try the full workspace before subscribing. A demo issues a one-time licence key for desktop activation and is limited to one per organisation.</p>
                  {canManage ? (
                    <button type="button" className="btn btn-primary" onClick={requestTrial} disabled={trialBusy}>{trialBusy ? 'Starting demo…' : 'Request guided demo'} {trialBusy ? null : <Icon name="sparkles" size={17} />}</button>
                  ) : <Notice tone="info">Only an owner or admin can request a demo.</Notice>}
                </>
              )}
            </div>
          </div>

          <h2 className="dash-subtitle">Paid plans</h2>
          {plans.length === 0 ? <Notice tone="warn">The live plan catalogue could not be loaded. Showing standard launch planning values — contact us to confirm current pricing.</Notice> : null}
          <div className="portal-plans">
            {(paidPlans.length ? paidPlans : FALLBACK_PLANS.filter((plan) => plan.code !== 'trial')).map((plan) => (
              <PlanCard
                key={plan.id || plan.code}
                plan={plan}
                currentSubscription={currentSub}
                busyKey={checkoutBusy ? 'checkout' : ''}
                onSubscribe={(target) => { if (!canManage) { flash('danger', 'Only organisation owners and admins can start checkout.'); return; } openCheckout('subscription', target); }}
                onRenew={(target) => { if (!canManage) { flash('danger', 'Only organisation owners and admins can renew a subscription.'); return; } openCheckout('renewal', target, activeSub || currentSub); }}
                onSwitch={(target) => { if (!canManage) { flash('danger', 'Only organisation owners and admins can change the plan.'); return; } openCheckout('change_plan', target, activeSub); }}
              />
            ))}
          </div>

          <h2 className="dash-subtitle">Your subscriptions</h2>
          <div className="dash-card">
            {subscriptions.length === 0 ? (
              <EmptyState icon="card" title="No subscriptions yet">When you start a subscription — or our team activates a paid plan for your organisation — it appears here with its billing period and status.</EmptyState>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Plan</th><th>Status</th><th>Billing</th><th>Amount</th><th>Period</th><th /></tr></thead>
                  <tbody>
                    {subscriptions.map((sub) => (
                      <tr key={sub.id}>
                        <td><b>{sub.plan_name || planName(paidPlans, sub.plan_id)}</b>{sub.provider ? <small className="cell-sub">via {titleCase(sub.provider)}</small> : null}</td>
                        <td><Pill tone={statusTone(sub.status)}>{titleCase(sub.status)}</Pill></td>
                        <td>{formatInterval(sub.billing_interval)}</td>
                        <td>{money(sub.amount_minor, sub.currency)}</td>
                        <td>{sub.period_starts_at ? formatDate(sub.period_starts_at) : '—'} → {sub.period_ends_at ? formatDate(sub.period_ends_at) : '—'}</td>
                        <td>
                          {['active', 'trialing', 'past_due', 'grace_period'].includes(sub.status) && canManage ? (
                            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { setCancelTarget(sub); setCancelReason(''); setCancelError(''); }}>Cancel</button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <Modal
        open={Boolean(checkoutCtx)}
        onClose={() => { if (!checkoutBusy) setCheckoutCtx(null); }}
        title={checkoutCtx?.purpose === 'renewal' ? 'Renew your subscription' : checkoutCtx?.purpose === 'change_plan' ? 'Switch plan' : 'Start your subscription'}
        subtitle={ctxPlan ? `${ctxPlan.name} · ${orgRes.organization.name}` : ''}
        size="md"
        dismissible={!checkoutBusy}
      >
        {checkoutCtx ? (
          <form onSubmit={submitCheckout} noValidate className="admin-form">
            {checkoutError ? <Notice tone="danger">{checkoutError}</Notice> : null}
            {checkoutCtx.purpose === 'change_plan' ? <Notice tone="info">Switching plans starts a new paid period on {ctxPlan.name} from the moment payment is verified. The unused time on your current plan is not prorated automatically — contact support if you need a manual adjustment.</Notice> : null}
            {intervals.length > 1 ? (
              <div className="form-row">
                <div>
                  <Field label="Billing term" required>
                    <div className="portal-term-toggle">
                      {intervals.map((interval) => (
                        <button key={interval} type="button" className={choice.interval === interval ? 'is-active' : ''} onClick={() => {
                          const nextPrices = ctxPrices.filter((price) => price.interval === interval);
                          const keepCurrency = nextPrices.some((price) => price.currency === choice.currency) ? choice.currency : nextPrices[0]?.currency || 'USD';
                          setChoice((current) => ({ ...current, interval, currency: keepCurrency }));
                        }}>{formatInterval(interval)}{priceOf(ctxPlan, interval) ? ` · ${money(priceOf(ctxPlan, interval).amount_minor, priceOf(ctxPlan, interval).currency)}` : ''}</button>
                      ))}
                    </div>
                  </Field>
                </div>
                <div>
                  <Field label="Currency" required>
                    <select value={choice.currency} onChange={(event) => setChoice((current) => ({ ...current, currency: event.target.value }))}>
                      {currencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                    </select>
                  </Field>
                </div>
              </div>
            ) : (
              <div className="form-row">
                <div>
                  <Field label="Billing term" required>
                    <input type="text" value={formatInterval(choice.interval)} readOnly />
                  </Field>
                </div>
                <div>
                  <Field label="Currency" required>
                    <select value={choice.currency} onChange={(event) => setChoice((current) => ({ ...current, currency: event.target.value }))}>
                      {currencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                    </select>
                  </Field>
                </div>
              </div>
            )}
            <Field label="Payment method" required hint={gateways.length ? 'You will finish payment on the provider’s secure page or receive transfer instructions.' : 'No payment gateway is configured.'}>
              <select value={choice.gateway} onChange={(event) => setChoice((current) => ({ ...current, gateway: event.target.value }))} disabled={gateways.length === 0}>
                {gateways.length === 0 ? <option value="">No gateway configured</option> : null}
                {gateways.map((gateway) => <option key={gateway.code} value={gateway.code}>{gateway.label}{gateway.default ? ' (default)' : ''}</option>)}
              </select>
            </Field>
            <div className="portal-checkout-summary">
              <span>Amount due today</span>
              <b>{selectedPrice ? money(selectedPrice.amount_minor, selectedPrice.currency) : '—'}</b>
              <small>{ctxPlan.name} · {formatInterval(choice.interval)} billing{checkoutCtx.purpose === 'renewal' ? ' · renews from the current period end' : ''}</small>
            </div>
            <Notice tone="info">Scoutdesk never stores card details and never treats a browser redirect as payment proof. Subscriptions activate only after the provider&apos;s signed confirmation or finance verification.</Notice>
            <div className="admin-form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setCheckoutCtx(null)} disabled={checkoutBusy}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={checkoutBusy || !selectedPrice}>{checkoutBusy ? 'Starting checkout…' : 'Continue to payment'}</button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(checkoutResult)}
        onClose={() => setCheckoutResult(null)}
        title={resultType === 'manual' ? 'Complete your bank transfer' : resultType === 'form_post' ? 'Continue to JazzCash' : 'Checkout started'}
        subtitle={resultPayment ? `${resultPayment.provider} · ${money(resultPayment.amount_minor, resultPayment.currency)}` : ''}
        size="md"
      >
        {checkoutResult ? (
          <div className="admin-form portal-checkout-result">
            {resultType === 'manual' ? (
              <>
                <Notice tone="info">Your subscription stays <b>pending</b> until our finance team verifies the transfer. You can track its status in the subscriptions list below → Pending payments.</Notice>
                <dl className="dash-dl">
                  <div><dt>Transfer reference</dt><dd><code className="inline-code">{checkoutResult.checkout.reference}</code></dd></div>
                  <div><dt>Amount</dt><dd>{money(checkoutResult.checkout.amount_minor, checkoutResult.checkout.currency)}</dd></div>
                  <div><dt>Status</dt><dd><Pill tone="amber">{titleCase(resultPayment?.status || 'pending')}</Pill></dd></div>
                </dl>
                {checkoutResult.checkout.instructions ? <div className="portal-transfer-box"><b>Transfer instructions</b><p>{checkoutResult.checkout.instructions}</p></div> : null}
                <p className="fine">{checkoutResult.checkout.note || 'Send the transfer with the reference above. Your subscription activates once finance verifies the payment.'}</p>
              </>
            ) : null}
            {resultType === 'form_post' && checkoutResult.checkout.endpoint ? (
              <>
                <Notice tone="info">{checkoutResult.checkout.note || 'You will be redirected to the payment provider to complete the payment. The subscription activates only after the provider confirms the transaction.'}</Notice>
                <RedirectForm checkout={checkoutResult.checkout} />
              </>
            ) : null}
            {resultType !== 'manual' && resultType !== 'form_post' ? (
              <Notice tone="info">Follow the payment provider&apos;s instructions. Your subscription updates automatically once the signed provider confirmation arrives.</Notice>
            ) : null}
            <div className="admin-form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setCheckoutResult(null)}>Close</button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => { if (!cancelBusy) { setCancelTarget(null); setCancelError(''); } }}
        title="Cancel this subscription?"
        subtitle={cancelTarget ? `${cancelTarget.plan_name || 'Subscription'} · ${formatInterval(cancelTarget.billing_interval)} billing` : ''}
        size="sm"
        dismissible={!cancelBusy}
        footer={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => { setCancelTarget(null); setCancelError(''); }} disabled={cancelBusy}>Keep subscription</button>
            <button type="button" className="btn btn-danger" onClick={confirmCancel} disabled={cancelBusy}>{cancelBusy ? 'Cancelling…' : 'Cancel at period end'}</button>
          </>
        )}
      >
        <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Cancellation takes effect at the end of the current paid period. You keep access through time you have already paid for, and your local data on your PC is never deleted.</span></div>
        <Field label="Reason for cancelling" required>
          <textarea rows={3} value={cancelReason} onChange={(event) => { setCancelReason(event.target.value); setCancelError(''); }} placeholder="Tell us what didn’t work so we can improve." maxLength={500} />
        </Field>
        {cancelError ? <span className="field-error">{cancelError}</span> : null}
      </Modal>
    </section>
  );
}

function planName(plans, planId) {
  return plans.find((plan) => plan.id === planId)?.name || 'Scoutdesk plan';
}
