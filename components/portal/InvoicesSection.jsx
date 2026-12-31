'use client';

import { useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Modal, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, formatInterval, money, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';

export default function InvoicesSection({ orgId, orgData, onUnauthorized, setTab }) {
  const invoicesRes = usePortalResource(() => apiRequest('/portal/invoices', { organizationId: orgId }), [orgId], onUnauthorized);
  const invoices = invoicesRes.data?.data || [];
  const [selected, setSelected] = useState(null);

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Invoices"
        title="Invoices and payment history."
        subtitle="Every subscription payment creates an invoice with its provider reference. Refund requests and their completion are tracked here as well."
        onRefresh={() => invoicesRes.reload()}
        busy={invoicesRes.loading}
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('billing')}><Icon name="card" size={15} /> Billing</button>
      </SectionHeader>

      <SectionError message={invoicesRes.error} onRetry={() => invoicesRes.reload()} />

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="fileText" size={18} /> Invoice history</h2><Pill tone="indigo">{invoices.length} total</Pill></div>
        {invoicesRes.loading && invoices.length === 0 ? <p className="muted">Loading invoices…</p> : invoices.length === 0 ? (
          <EmptyState icon="fileText" title="No invoices yet">Invoices appear here after a subscription payment is verified. If you have an admin-provisioned licence without a subscription, there is no invoice to show.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Invoice</th><th>Plan</th><th>Status</th><th>Amount</th><th>Issued</th><th>Paid</th><th>Payment</th><th /></tr></thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td><b>{invoice.invoice_number}</b><small className="cell-sub">{invoice.id}</small></td>
                    <td>{invoice.plan || '—'}</td>
                    <td><Pill tone={statusTone(invoice.status)}>{titleCase(invoice.status)}</Pill></td>
                    <td>{money(invoice.amount_minor, invoice.currency)}{invoice.payment?.refunded_minor ? <small className="cell-sub">refunded {money(invoice.payment.refunded_minor, invoice.currency)}</small> : null}</td>
                    <td>{invoice.issued_at ? formatDate(invoice.issued_at) : '—'}</td>
                    <td>{invoice.paid_at ? formatDate(invoice.paid_at) : '—'}</td>
                    <td>{invoice.payment ? <>{titleCase(invoice.payment.provider)}<small className="cell-sub">{invoice.payment.reference || '—'}</small></> : <span className="muted">—</span>}</td>
                    <td className="cell-actions"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(invoice)}><Icon name="eye" size={14} /> View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine"><Icon name="info" size={14} /> Invoice numbers are issued by Scoutdesk and are unique per organisation. Payments are recorded only after provider confirmation or finance verification.</p>
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `Invoice ${selected.invoice_number}` : 'Invoice'} subtitle={selected ? `${selected.plan || 'Scoutdesk'} · issued ${formatDate(selected.issued_at)}` : ''} size="md">
        {selected ? (
          <div className="portal-invoice">
            <div className="portal-invoice-head">
              <div><small>Billed to</small><b>{orgData?.organization?.name || 'Your organisation'}</b></div>
              <div className="portal-invoice-total"><small>Total</small><b>{money(selected.amount_minor, selected.currency)}</b><Pill tone={statusTone(selected.status)}>{titleCase(selected.status)}</Pill></div>
            </div>
            <table className="data-table portal-invoice-table">
              <thead><tr><th>Description</th><th>Qty</th><th>Unit</th><th>Amount</th></tr></thead>
              <tbody>
                {(Array.isArray(selected.line_items) && selected.line_items.length ? selected.line_items : [{ description: `${selected.plan || 'Scoutdesk'} subscription`, quantity: 1, amount_minor: selected.amount_minor }]).map((item, index) => (
                  <tr key={index}>
                    <td>{item.description || item.label || 'Subscription'}{item.period_start && item.period_end ? <small className="cell-sub">{formatDate(item.period_start)} → {formatDate(item.period_end)}</small> : null}</td>
                    <td>{item.quantity ?? 1}</td>
                    <td>{money(item.unit_amount_minor ?? item.amount_minor ?? selected.amount_minor, selected.currency)}</td>
                    <td>{money(item.amount_minor ?? selected.amount_minor, selected.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="dash-dl">
              <div><dt>Invoice number</dt><dd>{selected.invoice_number}</dd></div>
              <div><dt>Issued</dt><dd>{selected.issued_at ? formatDate(selected.issued_at, { time: true }) : '—'}</dd></div>
              <div><dt>Due</dt><dd>{selected.due_at ? formatDate(selected.due_at) : '—'}</dd></div>
              <div><dt>Paid</dt><dd>{selected.paid_at ? formatDate(selected.paid_at, { time: true }) : '—'}</dd></div>
              {selected.payment ? (
                <>
                  <div><dt>Payment method</dt><dd>{titleCase(selected.payment.provider)}</dd></div>
                  <div><dt>Payment reference</dt><dd><code className="inline-code">{selected.payment.reference || '—'}</code></dd></div>
                  <div><dt>Payment status</dt><dd>{titleCase(selected.payment.status)}</dd></div>
                  {selected.payment.refunded_minor ? <div><dt>Refunded</dt><dd>{money(selected.payment.refunded_minor, selected.currency)}</dd></div> : null}
                </>
              ) : null}
              {selected.notes ? <div><dt>Notes</dt><dd>{selected.notes}</dd></div> : null}
            </dl>
            {selected.subscription_id ? <p className="fine">Billing term: {titleCase(selected.line_items?.billing_interval || selected.billing_interval || 'subscription')} · {formatInterval(selected.billing_interval || 'month')}</p> : null}
            <div className="admin-form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
