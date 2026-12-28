'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import { EmptyState, Modal, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, formatInterval, money, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';

export default function BillingSection({ orgId, orgData, canManage, onUnauthorized, flash, refreshOrg, setTab }) {
  const billingRes = usePortalResource(() => apiRequest('/portal/billing', { organizationId: orgId }), [orgId], onUnauthorized);
  const billing = billingRes.data?.data || null;
  const subscriptions = billing?.subscriptions || [];
  const invoices = billing?.invoices || [];
  const pending = billing?.pending_payments || [];
  const gateways = billing?.gateways || [];
  const manageable = Boolean(billing?.can_manage ?? canManage);
  const [verifyTarget, setVerifyTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function verifyPayment() {
    if (!verifyTarget) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest(`/payments/${verifyTarget.id}/verify`, { method: 'POST', organizationId: orgId, body: {} });
      const status = result?.data?.status || 'pending';
      setVerifyTarget(null);
      if (status === 'paid') {
        flash('success', 'Payment confirmed by the provider. Your subscription is now active.');
        await refreshOrg(true);
      } else if (status === 'failed') {
        flash('danger', 'The provider reported that this payment failed. No subscription was activated.');
      } else {
        flash('info', 'The provider has not confirmed this payment yet. It remains pending — nothing was charged twice.');
      }
      await billingRes.reload(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not verify this payment with the provider.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Billing"
        title="Billing overview."
        subtitle="Subscriptions, invoices and pending payments for your organisation. Payment confirmation always comes from the provider's signed notification or finance verification — never from a browser redirect."
        onRefresh={() => { billingRes.reload(); refreshOrg(true); }}
        busy={billingRes.loading}
      >
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('subscription')}><Icon name="card" size={15} /> Renew or change plan</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('invoices')}><Icon name="fileText" size={15} /> Invoices</button>
      </SectionHeader>

      <SectionError message={billingRes.error} onRetry={() => billingRes.reload()} />

      {!manageable ? <Notice tone="info">You can view billing details for your organisation. Only owners and admins can start checkout, confirm transfers or cancel a subscription.</Notice> : null}

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="card" size={18} /> Payment methods</h2><Pill tone={gateways.length ? 'green' : 'amber'}>{gateways.length ? `${gateways.length} available` : 'None configured'}</Pill></div>
        {gateways.length === 0 ? (
          <div className="portal-notice portal-notice-inline">
            <Icon name="card" size={19} />
            <div>
              <b>No payment gateway is configured on this deployment.</b>
              <p>Checkout is unavailable and returns <code className="inline-code">payments_unavailable</code> — no charge can be made. To activate a paid plan, <Link href="/contact?topic=sales" className="text-link">contact sales</Link>. Our team can provision a subscription and licence after verifying your bank transfer or wallet payment.</p>
            </div>
          </div>
        ) : (
          <div className="portal-gateway-row">
            {gateways.map((gateway) => (
              <span key={gateway.code} className="portal-gateway-pill"><Icon name={gateway.code === 'manual' ? 'building' : gateway.code === 'jazzcash' ? 'phone' : 'card'} size={16} /> <b>{gateway.label}</b>{gateway.default ? <Pill tone="indigo">Default</Pill> : null}</span>
            ))}
            <span className="fine">Default currency: {billing?.default_currency || 'USD'}. Card details are never stored by Scoutdesk.</span>
          </div>
        )}
      </div>

      {pending.length > 0 ? (
        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="clock" size={18} /> Pending payments</h2><Pill tone="amber">{pending.length}</Pill></div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Started</th><th>Provider</th><th>Purpose</th><th>Amount</th><th>Reference</th><th /></tr></thead>
              <tbody>
                {pending.map((payment) => (
                  <tr key={payment.id}>
                    <td>{payment.created_at ? formatDate(payment.created_at, { time: true }) : '—'}</td>
                    <td><b>{titleCase(payment.provider)}</b></td>
                    <td>{titleCase(String(payment.purpose || 'subscription').replace(/_/g, ' '))}</td>
                    <td>{money(payment.amount_minor, payment.currency)}</td>
                    <td><code className="inline-code">{payment.provider_reference || '—'}</code></td>
                    <td className="cell-actions">
                      {payment.provider === 'manual' ? (
                        <span className="fine">Awaiting finance verification</span>
                      ) : manageable ? (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setVerifyTarget(payment); setError(''); }}>Check status</button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine"><Icon name="info" size={14} /> Checking status asks the provider directly (server-to-server) whether the payment succeeded. Browser return URLs are never trusted as proof of payment.</p>
        </div>
      ) : null}

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="refresh" size={18} /> Subscriptions</h2><Pill tone="indigo">{subscriptions.length} total</Pill></div>
        {billingRes.loading && !billing ? <p className="muted">Loading billing…</p> : subscriptions.length === 0 ? (
          <EmptyState icon="card" title="No subscriptions yet">When you subscribe or our team activates a paid plan, the billing periods and status appear here.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Plan</th><th>Status</th><th>Term</th><th>Amount</th><th>Period</th><th>Provider</th></tr></thead>
              <tbody>
                {subscriptions.map((sub) => (
                  <tr key={sub.id}>
                    <td><b>{sub.plan_name || orgData?.plan?.name || 'Scoutdesk'}</b></td>
                    <td><Pill tone={statusTone(sub.status)}>{titleCase(sub.status)}</Pill></td>
                    <td>{formatInterval(sub.billing_interval)}</td>
                    <td>{money(sub.amount_minor, sub.currency)}</td>
                    <td>{sub.period_starts_at ? formatDate(sub.period_starts_at) : '—'} → {sub.period_ends_at ? formatDate(sub.period_ends_at) : '—'}{sub.grace_ends_at ? <small className="cell-sub">grace until {formatDate(sub.grace_ends_at)}</small> : null}</td>
                    <td>{titleCase(sub.provider || '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="fileText" size={18} /> Recent invoices</h2><button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('invoices')}>View all <Icon name="arrow" size={14} /></button></div>
        {invoices.length === 0 ? <p className="muted">No invoices have been issued yet.</p> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Invoice</th><th>Plan</th><th>Status</th><th>Amount</th><th>Issued</th></tr></thead>
              <tbody>
                {invoices.slice(0, 5).map((invoice) => (
                  <tr key={invoice.id}>
                    <td><b>{invoice.invoice_number}</b></td>
                    <td>{invoice.plan || '—'}</td>
                    <td><Pill tone={statusTone(invoice.status)}>{titleCase(invoice.status)}</Pill></td>
                    <td>{money(invoice.amount_minor, invoice.currency)}</td>
                    <td>{invoice.issued_at ? formatDate(invoice.issued_at) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => { if (!busy) setVerifyTarget(null); }}
        title="Check payment status?"
        subtitle={verifyTarget ? `${titleCase(verifyTarget.provider)} · ${money(verifyTarget.amount_minor, verifyTarget.currency)}` : ''}
        size="sm"
        dismissible={!busy}
        footer={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setVerifyTarget(null)} disabled={busy}>Close</button>
            <button type="button" className="btn btn-primary" onClick={verifyPayment} disabled={busy}>{busy ? 'Checking with provider…' : 'Check status'}</button>
          </>
        )}
      >
        <Notice tone="info">Scoutdesk will ask the payment provider directly whether this payment succeeded. If it is still pending, nothing changes and no second charge is made.</Notice>
        {error ? <span className="field-error">{error}</span> : null}
      </Modal>
    </section>
  );
}
