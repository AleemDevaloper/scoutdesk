'use client';

import { useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { errorsFrom, formatDate, relativeTime, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';

const EMPTY_FORM = { subject: '', category: 'general', priority: 'normal', message: '' };

export default function SupportSection({ orgId, onUnauthorized, flash, refreshOrg }) {
  const supportRes = usePortalResource(() => apiRequest('/portal/support', { organizationId: orgId }), [orgId], onUnauthorized);
  const tickets = supportRes.data?.data || [];
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [openId, setOpenId] = useState('');

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    const errors = {};
    if (form.subject.trim().length < 4) errors.subject = 'Give your request a short, clear subject (at least 4 characters).';
    if (form.message.trim().length < 10) errors.message = 'Describe the issue in at least 10 characters.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      await apiRequest('/portal/support', { method: 'POST', organizationId: orgId, body: { subject: form.subject.trim(), category: form.category, priority: form.priority, message: form.message.trim() } });
      setForm(EMPTY_FORM);
      flash('success', 'Support request submitted. Our team will reply in the portal and notify you here.');
      await supportRes.reload(true);
      refreshOrg(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not submit your support request.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Support"
        title="Talk to the Scoutdesk team."
        subtitle="Open a ticket for licensing, activation, billing or technical questions. Replies and status updates appear on each ticket and in your notifications."
        onRefresh={() => supportRes.reload()}
        busy={supportRes.loading}
      />

      <SectionError message={supportRes.error} onRetry={() => supportRes.reload()} />

      <div className="team-grid">
        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="lifeBuoy" size={18} /> Your requests</h2><Pill tone="indigo">{tickets.length} total</Pill></div>
          {supportRes.loading && tickets.length === 0 ? <p className="muted">Loading support requests…</p> : tickets.length === 0 ? (
            <EmptyState icon="lifeBuoy" title="No support requests yet">Open a ticket using the form and our team will respond here. For urgent licensing issues, include your organisation name and the email you signed in with.</EmptyState>
          ) : (
            <ul className="portal-ticket-list">
              {tickets.map((ticket) => (
                <li key={ticket.id} className="portal-ticket">
                  <button type="button" className="portal-ticket-head" onClick={() => setOpenId(openId === ticket.id ? '' : ticket.id)} aria-expanded={openId === ticket.id}>
                    <span className="icon-tile soft"><Icon name="lifeBuoy" size={17} /></span>
                    <span className="portal-ticket-title">
                      <b>{ticket.subject}</b>
                      <small>{titleCase(ticket.category)} · opened {relativeTime(ticket.created_at)} · {ticket.priority} priority</small>
                    </span>
                    <Pill tone={statusTone(ticket.status)}>{titleCase(ticket.status)}</Pill>
                    <Icon name={openId === ticket.id ? 'chevronDown' : 'chevronRight'} size={16} />
                  </button>
                  {openId === ticket.id ? (
                    <div className="portal-ticket-body">
                      <div className="portal-ticket-message"><small>Your message</small><p>{ticket.message}</p></div>
                      {ticket.admin_response ? (
                        <div className="portal-ticket-reply">
                          <small><Icon name="message" size={13} /> Scoutdesk support · {ticket.responded_at ? formatDate(ticket.responded_at, { time: true }) : ''}</small>
                          <p>{ticket.admin_response}</p>
                        </div>
                      ) : <p className="muted">No reply yet. We usually respond within two business days.</p>}
                      <small className="fine">Opened {formatDate(ticket.created_at, { time: true })}{ticket.resolved_at ? ` · resolved ${formatDate(ticket.resolved_at, { time: true })}` : ''}</small>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="send" size={18} /> Open a new request</h2></div>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <form onSubmit={submit} noValidate className="portal-support-form">
            <Field label="Subject" required>
              <input type="text" value={form.subject} onChange={(event) => update('subject', event.target.value)} placeholder="Brief summary of your request" maxLength={180} aria-invalid={Boolean(fieldErrors.subject)} />
            </Field>
            {fieldErrors.subject ? <span className="field-error">{fieldErrors.subject}</span> : null}
            <div className="form-row">
              <div>
                <Field label="Category" required>
                  <select value={form.category} onChange={(event) => update('category', event.target.value)}>
                    <option value="general">General</option>
                    <option value="technical">Technical</option>
                    <option value="licensing">Licensing &amp; activation</option>
                    <option value="billing">Billing &amp; payments</option>
                    <option value="feature">Feature request</option>
                  </select>
                </Field>
              </div>
              <div>
                <Field label="Priority">
                  <select value={form.priority} onChange={(event) => update('priority', event.target.value)}>
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </Field>
              </div>
            </div>
            <Field label="How can we help?" required>
              <textarea rows={5} value={form.message} onChange={(event) => update('message', event.target.value)} placeholder="Describe what happened, what you expected, and any error message you saw." maxLength={5000} aria-invalid={Boolean(fieldErrors.message)} />
            </Field>
            {fieldErrors.message ? <span className="field-error">{fieldErrors.message}</span> : null}
            <Notice tone="warn"><Icon name="shield" size={16} /> Never paste customer WhatsApp messages, lead lists, passwords, API keys or licence keys into a support ticket. Scoutdesk staff never need your local CRM data.</Notice>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Submitting request…' : 'Submit support request'} {busy ? null : <Icon name="send" size={16} />}</button>
          </form>
        </div>
      </div>
    </section>
  );
}
