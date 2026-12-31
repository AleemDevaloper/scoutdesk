'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, KeyReveal, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { formatDate, money, titleCase } from '../../lib/format';
import { errorsFrom, FormError, Pagination, planOptionLabel, statusTone, TabHeader } from './shared';

const TRANSITIONS = {
  pending: ['trialing', 'active', 'cancelled', 'suspended'],
  trialing: ['active', 'past_due', 'cancelled', 'expired', 'suspended'],
  active: ['past_due', 'grace_period', 'cancelled', 'suspended', 'expired'],
  past_due: ['active', 'grace_period', 'cancelled', 'suspended', 'expired'],
  grace_period: ['active', 'cancelled', 'suspended', 'expired'],
  cancelled: ['active', 'expired'],
  suspended: ['active', 'cancelled', 'expired'],
  expired: [],
};

const TRANSITION_HELP = {
  trialing: 'Marks the subscription as trialing. No payment record is created.',
  active: 'Records a succeeded manual payment with the reference below and reactivates the subscription. A licence is issued on first activation.',
  past_due: 'Marks payment as overdue so follow-up can begin.',
  grace_period: 'Starts the configured grace window before access expires.',
  cancelled: 'Cancels the subscription. Existing paid access is not extended.',
  suspended: 'Suspends the subscription and its licences immediately.',
  expired: 'Expires the subscription and its licences. This is a terminal state.',
};

const EMPTY_CREATE = { organization_id: '', plan_id: '', billing_interval: 'month', currency: 'USD', reason: '' };

export default function SubscriptionsTab({ notify, onUnauthorized, orgs, plans }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState(EMPTY_CREATE);
  const [transitionTarget, setTransitionTarget] = useState(null);
  const [nextStatus, setNextStatus] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [issuedKey, setIssuedKey] = useState(null);

  const load = useCallback(async (targetPage = page) => {
    setLoading(true); setError('');
    try {
      const result = await apiRequest(`/admin/subscriptions?page=${targetPage}`);
      setRows(rowsOf(result));
      setMeta({ page: result.current_page || targetPage, lastPage: result.last_page || 1, total: result.total ?? rowsOf(result).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load subscriptions.');
    } finally { setLoading(false); }
  }, [page, onUnauthorized]);

  useEffect(() => { load(page); }, [load, page]);

  function openCreate() {
    const firstPaid = plans.find((plan) => plan.code !== 'trial') || plans[0];
    setCreateDraft({ ...EMPTY_CREATE, plan_id: firstPaid?.id || '' });
    setFormError(''); setFieldErrors({}); setCreateOpen(true);
  }

  async function submitCreate(event) {
    event.preventDefault();
    setBusy(true); setFormError(''); setFieldErrors({});
    try {
      await apiRequest('/admin/subscriptions', { method: 'POST', body: { ...createDraft, currency: createDraft.currency.trim().toUpperCase() } });
      setCreateOpen(false);
      notify('success', 'Pending subscription created. Record a manual payment to activate it.');
      await load(1); setPage(1);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not create the subscription.');
      setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  function openTransition(subscription) {
    const allowed = TRANSITIONS[subscription.status] || [];
    setTransitionTarget(subscription);
    setNextStatus(allowed[0] || '');
    setPaymentReference('');
    setReason('');
    setFormError(''); setFieldErrors({});
  }

  async function submitTransition(event) {
    event.preventDefault();
    if (!transitionTarget) return;
    setBusy(true); setFormError(''); setFieldErrors({});
    try {
      const result = await apiRequest(`/admin/subscriptions/${transitionTarget.id}/transition`, {
        method: 'POST',
        body: { status: nextStatus, reason: reason.trim(), payment_reference: nextStatus === 'active' ? paymentReference.trim() : null },
      });
      setTransitionTarget(null);
      if (result.license_key) setIssuedKey(result.license_key);
      notify('success', `Subscription moved to ${titleCase(nextStatus)}.${nextStatus === 'active' ? ' Manual payment recorded.' : ''}`);
      await load(page);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not change the subscription status.');
      setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  const allowedNext = transitionTarget ? (TRANSITIONS[transitionTarget.status] || []) : [];

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Billing operations" title="Subscriptions" subtitle="Create pending subscriptions, record verified offline payments and move subscriptions through their lifecycle. Online card checkout is not live, so activation is always sales-assisted and manual.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Icon name="plus" size={15} /> New subscription</button>
      </TabHeader>

      <Notice tone="info">Moving a subscription to <b>active</b> records a manual payment with your reference, sets the paid period and issues a licence (with a one-time key) if none exists yet. No card data is ever collected or stored.</Notice>
      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page)}>Try again</button></Notice> : null}

      <div className="admin-card">
        {loading && rows.length === 0 ? <PageSpinner label="Loading subscriptions…" /> : rows.length === 0 ? (
          <EmptyState icon="refresh" title="No subscriptions yet">Create a pending subscription for a customer organisation, then activate it once payment is verified.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead><tr><th>Organisation / plan</th><th>Status</th><th>Billing</th><th>Amount</th><th>Current period</th><th>Grace ends</th><th /></tr></thead>
              <tbody>
                {rows.map((sub) => (
                  <tr key={sub.id}>
                    <td><b>{sub.organization?.name || 'Unknown organisation'}</b><small className="cell-sub">{sub.plan?.name || 'Plan'}</small></td>
                    <td><Pill tone={statusTone(sub.status)}>{titleCase(sub.status)}</Pill></td>
                    <td>{titleCase(sub.billing_interval)}</td>
                    <td><b>{money(sub.amount_minor, sub.currency)}</b><small className="cell-sub">{sub.provider || 'No payment provider yet'}</small></td>
                    <td>{sub.period_starts_at ? formatDate(sub.period_starts_at) : <span className="muted">Not started</span>} → {sub.period_ends_at ? formatDate(sub.period_ends_at) : <span className="muted">—</span>}</td>
                    <td>{sub.grace_ends_at ? formatDate(sub.grace_ends_at, { time: true }) : <span className="muted">—</span>}</td>
                    <td className="cell-actions">
                      {allowedNext.length ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => openTransition(sub)}><Icon name="workflow" size={14} /> Transition</button> : <span className="muted">Terminal</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
      </div>

      <Modal open={createOpen} onClose={() => { if (!busy) setCreateOpen(false); }} title="Create a pending subscription" subtitle="No payment is taken and no licence is issued until you activate it." size="lg" dismissible={!busy}>
        <form onSubmit={submitCreate} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="form-row">
            <div>
              <Field label="Customer organisation" required>
                <select value={createDraft.organization_id} onChange={(event) => setCreateDraft((c) => ({ ...c, organization_id: event.target.value }))} aria-invalid={Boolean(fieldErrors.organization_id)}>
                  <option value="">Select an organisation…</option>
                  {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}{org.status !== 'active' ? ' (suspended)' : ''}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.organization_id}</FormError>
            </div>
            <div>
              <Field label="Plan" required hint="Only plans with an active price for the chosen interval and currency can be subscribed.">
                <select value={createDraft.plan_id} onChange={(event) => setCreateDraft((c) => ({ ...c, plan_id: event.target.value }))} aria-invalid={Boolean(fieldErrors.plan_id)}>
                  <option value="">Select a plan…</option>
                  {plans.filter((plan) => plan.code !== 'trial').map((plan) => <option key={plan.id} value={plan.id}>{planOptionLabel(plan)}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.plan_id}</FormError>
            </div>
          </div>
          <div className="form-row">
            <div>
              <Field label="Billing interval" required>
                <select value={createDraft.billing_interval} onChange={(event) => setCreateDraft((c) => ({ ...c, billing_interval: event.target.value }))}>
                  <option value="month">Monthly</option>
                  <option value="year">Annual</option>
                </select>
              </Field>
              <FormError>{fieldErrors.billing_interval}</FormError>
            </div>
            <div>
              <Field label="Currency" required hint="Three-letter ISO code matching an active plan price, e.g. USD.">
                <input type="text" value={createDraft.currency} onChange={(event) => setCreateDraft((c) => ({ ...c, currency: event.target.value.toUpperCase().slice(0, 3) }))} maxLength={3} placeholder="USD" aria-invalid={Boolean(fieldErrors.currency)} />
              </Field>
              <FormError>{fieldErrors.currency}</FormError>
            </div>
          </div>
          <Field label="Reason" required hint="Recorded in the audit log (at least 8 characters)."><textarea rows={2} value={createDraft.reason} onChange={(event) => setCreateDraft((c) => ({ ...c, reason: event.target.value }))} placeholder="e.g. Customer confirmed Team annual plan by email" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create pending subscription'} {busy ? null : <Icon name="check" size={16} />}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(transitionTarget)} onClose={() => { if (!busy) setTransitionTarget(null); }}
        title="Transition subscription" subtitle={transitionTarget ? `${transitionTarget.organization?.name || 'Organisation'} · ${transitionTarget.plan?.name || 'Plan'} · currently ${titleCase(transitionTarget.status)}` : ''}
        size="md" dismissible={!busy}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setTransitionTarget(null)} disabled={busy}>Cancel</button><button type="submit" form="subscription-transition-form" className={`btn ${['suspended', 'expired', 'cancelled'].includes(nextStatus) ? 'btn-danger' : 'btn-primary'}`} disabled={busy || !nextStatus}>{busy ? 'Saving…' : `Move to ${titleCase(nextStatus || '…')}`}</button></>}
      >
        <form id="subscription-transition-form" onSubmit={submitTransition} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <Field label="New status" required>
            <select value={nextStatus} onChange={(event) => { setNextStatus(event.target.value); setFormError(''); }} aria-invalid={Boolean(fieldErrors.status)}>
              {allowedNext.map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
            </select>
          </Field>
          <FormError>{fieldErrors.status}</FormError>
          <div className="notice notice-info"><Icon name="info" size={18} /><span>{TRANSITION_HELP[nextStatus] || 'Choose the next lifecycle status.'}</span></div>
          {nextStatus === 'active' ? (
            <>
              <Field label="Manual payment reference" required hint="For example a bank transfer ID, invoice number or receipt reference. Stored with the payment record.">
                <input type="text" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="e.g. BANK-TRF-2026-0142" maxLength={180} aria-invalid={Boolean(fieldErrors.payment_reference)} />
              </Field>
              <FormError>{fieldErrors.payment_reference}</FormError>
            </>
          ) : null}
          <Field label="Reason" required hint="Recorded in the audit log (at least 8 characters)."><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain the commercial or operational reason for this transition." maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
          <FormError>{fieldErrors.reason}</FormError>
        </form>
      </Modal>

      <KeyReveal open={Boolean(issuedKey)} licenseKey={issuedKey || ''} title="Subscription licence key issued" note="This key belongs to the newly activated subscription and is shown once. Share it only with the customer organisation." onClose={() => setIssuedKey(null)} />
    </div>
  );
}
