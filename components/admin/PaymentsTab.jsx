'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, money, relativeTime, titleCase } from '../../lib/format';
import { errorsFrom, FormError, Pagination, statusTone, TabHeader } from './shared';

const VIEWS = [
  { id: 'payments', label: 'Payments', icon: 'card', visible: (can) => can('payments.read') || can('payments.manage') || can('refunds.manage') },
  { id: 'invoices', label: 'Invoices', icon: 'fileText', visible: (can) => can('invoices.manage') || can('payments.read') || can('payments.manage') },
  { id: 'refunds', label: 'Refunds', icon: 'refresh', visible: (can) => can('refunds.manage') || can('payments.read') || can('payments.manage') },
];

function parseAmountToMinor(value) {
  const numeric = Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.round(numeric * 100);
}

export default function PaymentsTab({ notify, onUnauthorized, can, orgs }) {
  const visibleViews = VIEWS.filter((view) => view.visible(can));
  const [view, setView] = useState(visibleViews[0]?.id || 'payments');
  const [filters, setFilters] = useState({ status: '', organization_id: '' });
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [gatewaysAvailable, setGatewaysAvailable] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundForm, setRefundForm] = useState({ amount: '', reason: '' });
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmForm, setConfirmForm] = useState({ provider_reference: '', reason: '' });
  const [refundUpdateTarget, setRefundUpdateTarget] = useState(null);
  const [refundUpdateForm, setRefundUpdateForm] = useState({ status: 'completed', provider_reference: '' });
  const [reconcileTarget, setReconcileTarget] = useState(null);
  const [detailTarget, setDetailTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async (targetPage = page, activeView = view, activeFilters = filters) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(targetPage) });
      if (activeFilters.organization_id) params.set('organization_id', activeFilters.organization_id);
      if (activeFilters.status) params.set('status', activeFilters.status);
      let path = `/admin/payments?${params.toString()}`;
      if (activeView === 'invoices') path = `/admin/payments/invoices?${params.toString()}`;
      if (activeView === 'refunds') path = `/admin/payments/refunds?page=${targetPage}`;
      const result = await apiRequest(path);
      setRows(result?.data || []);
      setMeta({ page: result?.current_page || targetPage, lastPage: result?.last_page || 1, total: result?.total ?? (result?.data || []).length });
      if (activeView === 'payments' && result?.gateways_available !== undefined) setGatewaysAvailable(Number(result.gateways_available));
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load payment records.');
    } finally {
      setLoading(false);
    }
  }, [page, view, filters, onUnauthorized]);

  useEffect(() => { load(page, view, filters); }, [load, page, view, filters]);

  function resetModal() { setFormError(''); setFieldErrors({}); }

  function switchView(next) {
    setView(next);
    setPage(1);
    setFilters({ status: '', organization_id: '' });
  }

  function applyFilters(next) {
    setPage(1);
    setFilters(next);
  }

  function openRefund(payment) {
    resetModal();
    const remaining = Math.max(0, Number(payment.amount_minor) - Number(payment.refunded_minor || 0));
    setRefundTarget({ ...payment, remaining });
    setRefundForm({ amount: (remaining / 100).toFixed(2), reason: '' });
  }

  async function submitRefund(event) {
    event.preventDefault();
    resetModal();
    const amountMinor = parseAmountToMinor(refundForm.amount);
    const errors = {};
    if (!amountMinor) errors.amount = 'Enter a positive refund amount.';
    else if (amountMinor > refundTarget.remaining) errors.amount = `The remaining refundable balance is ${money(refundTarget.remaining, refundTarget.currency)}.`;
    if (refundForm.reason.trim().length < 4) errors.reason = 'Give a reason of at least 4 characters.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      await apiRequest(`/admin/payments/${refundTarget.id}/refund`, { method: 'POST', body: { amount_minor: amountMinor, reason: refundForm.reason.trim() } });
      setRefundTarget(null);
      notify('success', `Refund request for ${money(amountMinor, refundTarget.currency)} created as pending. Complete it from the Refunds view once the money has been returned. The customer was notified.`);
      await load(page, view, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not create the refund request.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitConfirm(event) {
    event.preventDefault();
    resetModal();
    const errors = {};
    if (confirmForm.provider_reference.trim().length < 3) errors.provider_reference = 'Enter the bank / wallet transfer reference (at least 3 characters).';
    if (confirmForm.reason.trim().length < 8) errors.reason = 'Give a reason of at least 8 characters (recorded in the audit log).';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      await apiRequest(`/admin/payments/${confirmTarget.id}/confirm`, { method: 'POST', body: { provider_reference: confirmForm.provider_reference.trim(), reason: confirmForm.reason.trim() } });
      setConfirmTarget(null);
      notify('success', `Manual payment confirmed with reference ${confirmForm.provider_reference.trim()}. The subscription is now active and the invoice is marked paid.`);
      await load(page, view, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not confirm the manual payment.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitRefundUpdate(event) {
    event.preventDefault();
    resetModal();
    setBusy(true);
    try {
      const body = { status: refundUpdateForm.status };
      if (refundUpdateForm.provider_reference.trim()) body.provider_reference = refundUpdateForm.provider_reference.trim();
      await apiRequest(`/admin/payments/refunds/${refundUpdateTarget.id}`, { method: 'POST', body });
      const wasCompleted = refundUpdateForm.status === 'completed';
      setRefundUpdateTarget(null);
      notify('success', wasCompleted ? `Refund marked completed. The payment and invoice totals were updated and the customer was notified.` : `Refund marked rejected. The payment remains unchanged and the customer was notified.`);
      await load(page, view, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not update the refund.');
    } finally {
      setBusy(false);
    }
  }

  async function runReconcile() {
    if (!reconcileTarget) return;
    resetModal();
    setBusy(true);
    try {
      const body = reconcileTarget.organization_id ? { organization_id: reconcileTarget.organization_id } : {};
      const result = await apiRequest('/admin/payments/reconcile', { method: 'POST', body });
      const summary = result?.data || {};
      setReconcileTarget(null);
      notify('success', `Reconciliation finished: ${summary.checked ?? 0} pending checked · ${summary.paid ?? 0} paid · ${summary.pending ?? 0} still pending · ${summary.failed ?? 0} failed.`);
      await load(page, view, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not reconcile pending payments.');
    } finally {
      setBusy(false);
    }
  }

  const canRefund = can('refunds.manage');
  const canConfirm = can('payments.manage');

  return (
    <div className="admin-tab">
      <TabHeader
        eyebrow="Billing operations"
        title="Payments, invoices &amp; refunds"
        subtitle="Confirm manual transfers after finance verification, reconcile pending gateway payments server-to-server, track refunds and review issued invoices. Card details are never stored and browser redirects are never treated as payment proof."
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page, view, filters)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        {canConfirm ? <button type="button" className="btn btn-primary btn-sm" onClick={() => { resetModal(); setReconcileTarget({ organization_id: filters.organization_id || '' }); }}><Icon name="activity" size={15} /> Reconcile pending</button> : null}
      </TabHeader>

      <Notice tone="info">
        {gatewaysAvailable === null ? 'Payment gateway availability is shown on the Payments view.' : gatewaysAvailable === 0 ? 'No payment gateway is configured on this deployment, so hosted checkout returns payments_unavailable. Manual bank / wallet transfers still work: a customer starts a manual checkout, then finance confirms the transfer reference here.' : `${gatewaysAvailable} payment gateway${gatewaysAvailable === 1 ? ' is' : 's are'} configured and can verify payments server-to-server. Webhooks are authenticated by provider signatures and are idempotent.`}
      </Notice>

      <div className="admin-row-actions admin-view-toggle">
        {visibleViews.map((item) => (
          <button key={item.id} type="button" className={`btn btn-sm ${view === item.id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => switchView(item.id)}><Icon name={item.icon} size={15} /> {item.label}</button>
        ))}
      </div>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page, view, filters)}>Try again</button></Notice> : null}

      <div className="admin-card">
        {view !== 'refunds' ? (
          <div className="admin-filters">
            <div className="admin-filter admin-filter-grow">
              <label htmlFor="pay-org-filter">Organisation</label>
              <select id="pay-org-filter" value={filters.organization_id} onChange={(event) => applyFilters({ ...filters, organization_id: event.target.value })}>
                <option value="">All organisations</option>
                {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
              </select>
            </div>
            <div className="admin-filter">
              <label htmlFor="pay-status-filter">Status</label>
              <select id="pay-status-filter" value={filters.status} onChange={(event) => applyFilters({ ...filters, status: event.target.value })}>
                <option value="">All statuses</option>
                {(view === 'payments' ? ['pending', 'succeeded', 'failed', 'cancelled', 'partially_refunded', 'refunded'] : ['draft', 'issued', 'paid', 'unpaid', 'overdue', 'void', 'partially_refunded', 'refunded']).map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
              </select>
            </div>
          </div>
        ) : null}

        {view === 'payments' ? (
          loading && rows.length === 0 ? <PageSpinner label="Loading payments…" /> : rows.length === 0 ? (
            <EmptyState icon="card" title="No payments found">Payments appear here as soon as a customer starts checkout — manual transfers stay pending until finance confirms them; gateway payments settle only on a verified webhook or server-side reconciliation.</EmptyState>
          ) : (
            <div className="table-scroll">
              <table className="data-table admin-table">
                <thead><tr><th>Started</th><th>Organisation</th><th>Provider</th><th>Purpose / plan</th><th>Amount</th><th>Status</th><th>Reference</th><th /></tr></thead>
                <tbody>
                  {rows.map((payment) => {
                    const remaining = Math.max(0, Number(payment.amount_minor) - Number(payment.refunded_minor || 0));
                    const refundable = ['succeeded', 'partially_refunded'].includes(payment.status) && remaining > 0;
                    return (
                      <tr key={payment.id}>
                        <td>{payment.created_at ? <span title={formatDate(payment.created_at, { time: true })}>{relativeTime(payment.created_at)}</span> : '—'}<small className="cell-sub">{payment.id}</small></td>
                        <td><b>{payment.organization?.name || 'Unknown organisation'}</b></td>
                        <td><b>{titleCase(payment.provider)}</b>{payment.provider === 'manual' ? <small className="cell-sub">manual transfer</small> : null}</td>
                        <td>{titleCase(String(payment.purpose || 'subscription').replace(/_/g, ' '))}<small className="cell-sub">{payment.plan_name || payment.plan_id || '—'} · {payment.billing_interval || '—'}</small></td>
                        <td><b>{money(payment.amount_minor, payment.currency)}</b>{payment.refunded_minor ? <small className="cell-sub">refunded {money(payment.refunded_minor, payment.currency)}</small> : null}</td>
                        <td><Pill tone={statusTone(payment.status)}>{titleCase(payment.status)}</Pill>{payment.failure_reason ? <small className="cell-sub">{payment.failure_reason}</small> : null}</td>
                        <td>{payment.provider_reference ? <code className="inline-code">{payment.provider_reference}</code> : <span className="muted">—</span>}{payment.verified_at ? <small className="cell-sub">verified {formatDate(payment.verified_at, { time: true })}</small> : null}</td>
                        <td className="cell-actions">
                          <div className="admin-row-actions">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailTarget(payment)}><Icon name="eye" size={14} /> View</button>
                            {canConfirm && payment.provider === 'manual' && payment.status === 'pending' ? <button type="button" className="btn btn-primary btn-sm" onClick={() => { resetModal(); setConfirmTarget(payment); setConfirmForm({ provider_reference: '', reason: '' }); }}><Icon name="checkCircle" size={14} /> Confirm transfer</button> : null}
                            {canRefund && refundable ? <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => openRefund(payment)}>Refund</button> : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {view === 'invoices' ? (
          loading && rows.length === 0 ? <PageSpinner label="Loading invoices…" /> : rows.length === 0 ? (
            <EmptyState icon="fileText" title="No invoices found">An invoice is issued automatically when a payment is verified and a subscription is activated or renewed.</EmptyState>
          ) : (
            <div className="table-scroll">
              <table className="data-table admin-table">
                <thead><tr><th>Invoice</th><th>Organisation</th><th>Status</th><th>Amount</th><th>Issued</th><th>Paid</th><th>Payment</th><th /></tr></thead>
                <tbody>
                  {rows.map((invoice) => (
                    <tr key={invoice.id}>
                      <td><b>{invoice.invoice_number}</b><small className="cell-sub">{invoice.id}</small></td>
                      <td>{invoice.organization?.name || '—'}</td>
                      <td><Pill tone={statusTone(invoice.status)}>{titleCase(invoice.status)}</Pill></td>
                      <td><b>{money(invoice.amount_minor, invoice.currency)}</b></td>
                      <td>{invoice.issued_at ? formatDate(invoice.issued_at, { time: true }) : '—'}</td>
                      <td>{invoice.paid_at ? formatDate(invoice.paid_at, { time: true }) : <span className="muted">Unpaid</span>}</td>
                      <td>{invoice.payment ? <>{titleCase(invoice.payment.provider)}<small className="cell-sub">{invoice.payment.provider_reference || invoice.payment.status}</small></> : <span className="muted">—</span>}</td>
                      <td className="cell-actions"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailTarget({ ...invoice, _kind: 'invoice' })}><Icon name="eye" size={14} /> View</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {view === 'refunds' ? (
          loading && rows.length === 0 ? <PageSpinner label="Loading refunds…" /> : rows.length === 0 ? (
            <EmptyState icon="refresh" title="No refund requests">When finance requests a refund from the Payments view, it appears here as pending until the money is actually returned (completed) or the request is rejected.</EmptyState>
          ) : (
            <div className="table-scroll">
              <table className="data-table admin-table">
                <thead><tr><th>Requested</th><th>Payment</th><th>Amount</th><th>Reason</th><th>Status</th><th>Reference</th><th /></tr></thead>
                <tbody>
                  {rows.map((refund) => (
                    <tr key={refund.id}>
                      <td>{refund.created_at ? formatDate(refund.created_at, { time: true }) : '—'}<small className="cell-sub">{refund.id}</small></td>
                      <td>{refund.payment ? <>{titleCase(refund.payment.provider)} · {money(refund.payment.amount_minor, refund.payment.currency)}<small className="cell-sub">{refund.payment.provider_reference || refund.payment_id}</small></> : refund.payment_id}</td>
                      <td><b>{money(refund.amount_minor, refund.payment?.currency || 'USD')}</b></td>
                      <td>{refund.reason}</td>
                      <td><Pill tone={statusTone(refund.status)}>{titleCase(refund.status)}</Pill></td>
                      <td>{refund.provider_reference ? <code className="inline-code">{refund.provider_reference}</code> : <span className="muted">—</span>}</td>
                      <td className="cell-actions">
                        {canRefund && refund.status === 'pending' ? (
                          <div className="admin-row-actions">
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => { resetModal(); setRefundUpdateTarget(refund); setRefundUpdateForm({ status: 'completed', provider_reference: '' }); }}>Complete</button>
                            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { resetModal(); setRefundUpdateTarget(refund); setRefundUpdateForm({ status: 'rejected', provider_reference: '' }); }}>Reject</button>
                          </div>
                        ) : <span className="muted">{refund.status === 'pending' ? 'Finance only' : 'Finalised'}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
      </div>

      <Modal open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)} title={detailTarget?._kind === 'invoice' ? `Invoice ${detailTarget.invoice_number}` : 'Payment details'} subtitle={detailTarget ? (detailTarget.organization?.name || detailTarget.organization_id || '') : ''} size="md">
        {detailTarget ? (
          <div className="admin-form">
            {detailTarget._kind === 'invoice' ? (
              <>
                <dl className="dash-dl">
                  <div><dt>Invoice number</dt><dd>{detailTarget.invoice_number}</dd></div>
                  <div><dt>Status</dt><dd><Pill tone={statusTone(detailTarget.status)}>{titleCase(detailTarget.status)}</Pill></dd></div>
                  <div><dt>Amount</dt><dd>{money(detailTarget.amount_minor, detailTarget.currency)}</dd></div>
                  <div><dt>Issued</dt><dd>{detailTarget.issued_at ? formatDate(detailTarget.issued_at, { time: true }) : '—'}</dd></div>
                  <div><dt>Due</dt><dd>{detailTarget.due_at ? formatDate(detailTarget.due_at, { time: true }) : '—'}</dd></div>
                  <div><dt>Paid</dt><dd>{detailTarget.paid_at ? formatDate(detailTarget.paid_at, { time: true }) : '—'}</dd></div>
                  <div><dt>Payment</dt><dd>{detailTarget.payment ? `${titleCase(detailTarget.payment.provider)} · ${detailTarget.payment.provider_reference || detailTarget.payment.status}` : '—'}</dd></div>
                  <div><dt>Notes</dt><dd>{detailTarget.notes || '—'}</dd></div>
                </dl>
                {Array.isArray(detailTarget.line_items) && detailTarget.line_items.length ? (
                  <><h3 className="admin-section-title">Line items</h3><pre className="admin-json-block">{JSON.stringify(detailTarget.line_items, null, 2)}</pre></>
                ) : null}
              </>
            ) : (
              <>
                <dl className="dash-dl">
                  <div><dt>Payment ID</dt><dd><code className="inline-code">{detailTarget.id}</code></dd></div>
                  <div><dt>Organisation</dt><dd>{detailTarget.organization?.name || detailTarget.organization_id || '—'}</dd></div>
                  <div><dt>Provider</dt><dd>{titleCase(detailTarget.provider)}</dd></div>
                  <div><dt>Purpose</dt><dd>{titleCase(String(detailTarget.purpose || 'subscription').replace(/_/g, ' '))}</dd></div>
                  <div><dt>Plan</dt><dd>{detailTarget.plan_name || detailTarget.plan_id || '—'} · {titleCase(detailTarget.billing_interval || '—')}</dd></div>
                  <div><dt>Amount</dt><dd>{money(detailTarget.amount_minor, detailTarget.currency)}</dd></div>
                  <div><dt>Refunded</dt><dd>{money(detailTarget.refunded_minor || 0, detailTarget.currency)}</dd></div>
                  <div><dt>Status</dt><dd><Pill tone={statusTone(detailTarget.status)}>{titleCase(detailTarget.status)}</Pill></dd></div>
                  <div><dt>Provider reference</dt><dd>{detailTarget.provider_reference ? <code className="inline-code">{detailTarget.provider_reference}</code> : '—'}</dd></div>
                  <div><dt>Created</dt><dd>{detailTarget.created_at ? formatDate(detailTarget.created_at, { time: true }) : '—'}</dd></div>
                  <div><dt>Verified</dt><dd>{detailTarget.verified_at ? formatDate(detailTarget.verified_at, { time: true }) : '—'}</dd></div>
                  <div><dt>Subscription</dt><dd>{detailTarget.subscription_id || '—'}</dd></div>
                  {detailTarget.failure_reason ? <div><dt>Failure reason</dt><dd>{detailTarget.failure_reason}</dd></div> : null}
                </dl>
                {detailTarget.gateway_payload && Object.keys(detailTarget.gateway_payload).length ? (
                  <><h3 className="admin-section-title">Gateway payload</h3><pre className="admin-json-block">{JSON.stringify(detailTarget.gateway_payload, null, 2)}</pre></>
                ) : null}
              </>
            )}
            <Notice tone="warn">Signed card data (PAN, CVV) is never sent to or stored by Scoutdesk. Gateway payloads contain only references, status and signature metadata.</Notice>
            <div className="admin-form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setDetailTarget(null)}>Close</button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal open={Boolean(confirmTarget)} onClose={() => { if (!busy) setConfirmTarget(null); }} title="Confirm manual transfer" subtitle={confirmTarget ? `${confirmTarget.organization?.name || ''} · ${money(confirmTarget.amount_minor, confirmTarget.currency)}` : ''} size="md" dismissible={!busy}>
        <form onSubmit={submitConfirm} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Only confirm after you have verified the money arrived in Scoutdesk&apos;s bank or wallet account. Confirming activates or renews the subscription, marks the invoice paid and notifies the customer. This action is audited with your admin account and reason. It cannot be undone from the console (use a refund if needed).</span></div>
          <dl className="dash-dl">
            <div><dt>Plan</dt><dd>{confirmTarget?.plan_name || confirmTarget?.plan_id || '—'}</dd></div>
            <div><dt>Purpose</dt><dd>{titleCase(String(confirmTarget?.purpose || 'subscription').replace(/_/g, ' '))}</dd></div>
            <div><dt>Customer transfer reference</dt><dd><code className="inline-code">{confirmTarget?.provider_reference || '—'}</code></dd></div>
          </dl>
          <Field label="Verified bank / wallet reference" required hint="The reference from the bank statement or wallet transaction.">
            <input type="text" value={confirmForm.provider_reference} onChange={(event) => setConfirmForm((c) => ({ ...c, provider_reference: event.target.value }))} placeholder="e.g. TRX-2026-000198" maxLength={180} aria-invalid={Boolean(fieldErrors.provider_reference)} />
          </Field>
          <FormError>{fieldErrors.provider_reference}</FormError>
          <Field label="Verification reason" required hint="Minimum 8 characters; stored in the audit log.">
            <textarea rows={3} value={confirmForm.reason} onChange={(event) => setConfirmForm((c) => ({ ...c, reason: event.target.value }))} placeholder="e.g. Matched HBL statement line 14 on 25 Dec 2026" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} />
          </Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmTarget(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Confirming…' : 'Confirm payment received'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(refundTarget)} onClose={() => { if (!busy) setRefundTarget(null); }} title="Request a refund" subtitle={refundTarget ? `${refundTarget.organization?.name || ''} · paid ${money(refundTarget.amount_minor, refundTarget.currency)}` : ''} size="md" dismissible={!busy}>
        <form onSubmit={submitRefund} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <Notice tone="info">This records a <b>pending</b> refund request and notifies the customer. The payment and invoice totals do not change until you mark the refund completed in the Refunds view after returning the money. Pending requests can still be rejected.</Notice>
          <dl className="dash-dl">
            <div><dt>Payment</dt><dd>{refundTarget ? `${titleCase(refundTarget.provider)} · ${refundTarget.provider_reference || refundTarget.id}` : ''}</dd></div>
            <div><dt>Refundable balance</dt><dd>{refundTarget ? money(refundTarget.remaining, refundTarget.currency) : ''}</dd></div>
          </dl>
          <Field label={`Refund amount (${refundTarget?.currency || 'USD'})`} required hint="Up to the remaining refundable balance.">
            <input type="number" min="0.01" step="0.01" value={refundForm.amount} onChange={(event) => setRefundForm((c) => ({ ...c, amount: event.target.value }))} aria-invalid={Boolean(fieldErrors.amount)} />
          </Field>
          <FormError>{fieldErrors.amount}</FormError>
          <Field label="Reason" required hint="Shared with the customer in their invoice history.">
            <textarea rows={3} value={refundForm.reason} onChange={(event) => setRefundForm((c) => ({ ...c, reason: event.target.value }))} placeholder="e.g. Duplicate renewal charged on 24 Dec" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} />
          </Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setRefundTarget(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Requesting refund…' : 'Create refund request'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(refundUpdateTarget)} onClose={() => { if (!busy) setRefundUpdateTarget(null); }} title={refundUpdateForm.status === 'completed' ? 'Mark refund completed' : 'Reject refund request'} subtitle={refundUpdateTarget ? `${money(refundUpdateTarget.amount_minor, refundUpdateTarget.payment?.currency || 'USD')} · ${refundUpdateTarget.payment?.provider || ''}` : ''} size="sm" dismissible={!busy}>
        <form onSubmit={submitRefundUpdate} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className={`notice ${refundUpdateForm.status === 'completed' ? 'notice-info' : 'notice-warn'}`}>
            <Icon name={refundUpdateForm.status === 'completed' ? 'info' : 'alert'} size={18} />
            <span>{refundUpdateForm.status === 'completed' ? 'Confirm only after the money has been returned through the original payment method. The payment and invoice become partially_refunded or refunded automatically, and further refunds are blocked once the balance is used.' : 'Rejecting closes this request without changing the payment. The customer is notified and can contact support.'}</span>
          </div>
          <Field label="Outcome">
            <select value={refundUpdateForm.status} onChange={(event) => setRefundUpdateForm((c) => ({ ...c, status: event.target.value }))}>
              <option value="completed">Completed — money returned</option>
              <option value="rejected">Rejected — not refunded</option>
            </select>
          </Field>
          <Field label="Provider / bank refund reference" hint="Optional. Shown in the audit log.">
            <input type="text" value={refundUpdateForm.provider_reference} onChange={(event) => setRefundUpdateForm((c) => ({ ...c, provider_reference: event.target.value }))} placeholder="e.g. rf_3Nc8… or bank ref" maxLength={180} />
          </Field>
          <FormError>{fieldErrors.provider_reference}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setRefundUpdateTarget(null)} disabled={busy}>Cancel</button>
            <button type="submit" className={`btn ${refundUpdateForm.status === 'completed' ? 'btn-primary' : 'btn-danger'}`} disabled={busy}>{busy ? 'Saving…' : refundUpdateForm.status === 'completed' ? 'Mark completed' : 'Reject request'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(reconcileTarget)} onClose={() => { if (!busy) setReconcileTarget(null); }} title="Reconcile pending payments?" subtitle="Scoutdesk asks each configured gateway directly whether pending payments succeeded." size="sm" dismissible={!busy}>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <Notice tone="info">Only pending payments for configured gateways are checked, up to 50 at a time. Manual transfers are never settled by reconciliation — confirm those from the Payments table. Browser redirects are not used as proof.</Notice>
        <Field label="Limit to organisation" hint="Leave empty to check across all organisations.">
          <select value={reconcileTarget?.organization_id || ''} onChange={(event) => setReconcileTarget((c) => ({ ...c, organization_id: event.target.value }))}>
            <option value="">All organisations</option>
            {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </Field>
        <div className="admin-form-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setReconcileTarget(null)} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={runReconcile} disabled={busy}>{busy ? 'Reconciling…' : 'Run reconciliation'}</button>
        </div>
      </Modal>
    </div>
  );
}
