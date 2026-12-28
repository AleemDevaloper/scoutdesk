'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, relativeTime, titleCase } from '../../lib/format';
import { errorsFrom, FormError, Pagination, statusTone, TabHeader } from './shared';

const EMPTY_BROADCAST = { organization_id: '', title: '', body: '', action_url: '' };

export default function SupportTab({ notify, onUnauthorized, can, orgs }) {
  const [view, setView] = useState('tickets');
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ status: '', organization_id: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [target, setTarget] = useState(null);
  const [draft, setDraft] = useState({ status: 'open', priority: 'normal', admin_response: '' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const [broadcast, setBroadcast] = useState(EMPTY_BROADCAST);
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const [broadcastError, setBroadcastError] = useState('');
  const [broadcastErrors, setBroadcastErrors] = useState({});
  const [lastBroadcast, setLastBroadcast] = useState(null);

  const load = useCallback(async (targetPage = page, activeFilters = filters) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(targetPage) });
      if (activeFilters.status) params.set('status', activeFilters.status);
      if (activeFilters.organization_id) params.set('organization_id', activeFilters.organization_id);
      const result = await apiRequest(`/admin/support?${params.toString()}`);
      setRows(result?.data || []);
      setMeta({ page: result?.current_page || targetPage, lastPage: result?.last_page || 1, total: result?.total ?? (result?.data || []).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load support requests.');
    } finally {
      setLoading(false);
    }
  }, [page, filters, onUnauthorized]);

  useEffect(() => { load(page, filters); }, [load, page, filters]);

  function applyFilters(next) { setPage(1); setFilters(next); }

  function openTicket(ticket) {
    setFormError(''); setFieldErrors({});
    setTarget(ticket);
    setDraft({ status: ticket.status || 'open', priority: ticket.priority || 'normal', admin_response: ticket.admin_response || '' });
  }

  async function saveTicket(event) {
    event.preventDefault();
    setFormError(''); setFieldErrors({});
    if (draft.admin_response.trim().length > 0 && draft.admin_response.trim().length < 4) {
      setFieldErrors({ admin_response: 'Reply with at least 4 characters, or leave empty to only change status.' });
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/admin/support/${target.id}`, {
        method: 'PATCH',
        body: { status: draft.status, priority: draft.priority, admin_response: draft.admin_response.trim() || null },
      });
      setTarget(null);
      notify('success', `Support request updated to ${draft.status}. The customer was notified in their portal.`);
      await load(page, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not update the support request.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  async function sendBroadcast(event) {
    event.preventDefault();
    setBroadcastError(''); setBroadcastErrors({}); setLastBroadcast(null);
    const errors = {};
    if (broadcast.title.trim().length < 3) errors.title = 'Enter a title of at least 3 characters.';
    if (broadcast.body.trim().length < 3) errors.body = 'Write a message of at least 3 characters.';
    if (broadcast.action_url.trim() && !broadcast.action_url.trim().startsWith('/')) errors.action_url = 'Action links must start with "/" (for example /portal?tab=billing).';
    setBroadcastErrors(errors);
    if (Object.keys(errors).length) return;
    setBroadcastBusy(true);
    try {
      const payload = { title: broadcast.title.trim(), body: broadcast.body.trim() };
      if (broadcast.organization_id) payload.organization_id = broadcast.organization_id;
      if (broadcast.action_url.trim()) payload.action_url = broadcast.action_url.trim();
      const result = await apiRequest('/admin/notifications/broadcast', { method: 'POST', body: payload });
      setLastBroadcast({ recipients: result?.recipients ?? 0, title: payload.title, target: broadcast.organization_id ? (orgs.find((org) => org.id === broadcast.organization_id)?.name || 'One organisation') : 'All active organisations' });
      setBroadcast(EMPTY_BROADCAST);
      notify('success', `Notification sent to ${result?.recipients ?? 0} organisation${Number(result?.recipients) === 1 ? '' : 's'}.`);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setBroadcastError(err.message || 'Could not send the notification.');
      setBroadcastErrors(errorsFrom(err));
    } finally {
      setBroadcastBusy(false);
    }
  }

  const canBroadcast = can('support.manage');

  return (
    <div className="admin-tab">
      <TabHeader
        eyebrow="Customer care"
        title="Support &amp; notifications"
        subtitle="Triage customer support requests, reply from the console and send in-portal notices about maintenance, billing changes or new releases. Replies are delivered to the customer's portal notifications."
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page, filters)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
      </TabHeader>

      <div className="admin-row-actions admin-view-toggle">
        <button type="button" className={`btn btn-sm ${view === 'tickets' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('tickets')}><Icon name="lifeBuoy" size={15} /> Support requests</button>
        <button type="button" className={`btn btn-sm ${view === 'broadcast' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('broadcast')}><Icon name="send" size={15} /> Send notification</button>
      </div>

      {view === 'tickets' ? (
        <>
          {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page, filters)}>Try again</button></Notice> : null}
          <div className="admin-card">
            <div className="admin-filters">
              <div className="admin-filter admin-filter-grow">
                <label htmlFor="support-org-filter">Organisation</label>
                <select id="support-org-filter" value={filters.organization_id} onChange={(event) => applyFilters({ ...filters, organization_id: event.target.value })}>
                  <option value="">All organisations</option>
                  {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
                </select>
              </div>
              <div className="admin-filter">
                <label htmlFor="support-status-filter">Status</label>
                <select id="support-status-filter" value={filters.status} onChange={(event) => applyFilters({ ...filters, status: event.target.value })}>
                  <option value="">All statuses</option>
                  {['open', 'pending', 'resolved', 'closed'].map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
                </select>
              </div>
            </div>
            {loading && rows.length === 0 ? <PageSpinner label="Loading support requests…" /> : rows.length === 0 ? (
              <EmptyState icon="lifeBuoy" title="No support requests match these filters">When a customer opens a ticket from their portal Support section it appears here with its category, priority and message.</EmptyState>
            ) : (
              <div className="table-scroll">
                <table className="data-table admin-table">
                  <thead><tr><th>Opened</th><th>Customer</th><th>Subject</th><th>Category</th><th>Priority</th><th>Status</th><th>Replied</th><th /></tr></thead>
                  <tbody>
                    {rows.map((ticket) => (
                      <tr key={ticket.id}>
                        <td title={ticket.created_at ? formatDate(ticket.created_at, { time: true }) : ''}>{ticket.created_at ? relativeTime(ticket.created_at) : '—'}<small className="cell-sub">{ticket.id}</small></td>
                        <td><b>{ticket.organization?.name || '—'}</b><small className="cell-sub">{ticket.user?.name || ''}{ticket.user?.email ? ` · ${ticket.user.email}` : ''}</small></td>
                        <td><b>{ticket.subject}</b><small className="cell-sub admin-ticket-preview">{String(ticket.message || '').slice(0, 90)}{String(ticket.message || '').length > 90 ? '…' : ''}</small></td>
                        <td>{titleCase(ticket.category || 'general')}</td>
                        <td><Pill tone={ticket.priority === 'high' ? 'red' : ticket.priority === 'low' ? 'neutral' : 'amber'}>{titleCase(ticket.priority || 'normal')}</Pill></td>
                        <td><Pill tone={statusTone(ticket.status)}>{titleCase(ticket.status)}</Pill></td>
                        <td>{ticket.responded_at ? <>{relativeTime(ticket.responded_at)}<small className="cell-sub">{ticket.admin_response ? String(ticket.admin_response).slice(0, 48) + (String(ticket.admin_response).length > 48 ? '…' : '') : ''}</small></> : <span className="muted">No reply</span>}</td>
                        <td className="cell-actions"><button type="button" className="btn btn-primary btn-sm" onClick={() => openTicket(ticket)}><Icon name={ticket.admin_response ? 'edit' : 'message'} size={14} /> {ticket.admin_response ? 'Update' : 'Respond'}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
          </div>
        </>
      ) : (
        <>
          {!canBroadcast ? <Notice tone="warn">Your role can view support requests but cannot send notifications (support.manage required).</Notice> : null}
          <div className="admin-grid-2 admin-support-grid">
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="send" size={18} /> Compose an in-portal notification</h2></div>
              {lastBroadcast ? <Notice tone="success"><b>Sent to {lastBroadcast.recipients} organisation{lastBroadcast.recipients === 1 ? '' : 's'}.</b> “{lastBroadcast.title}” · {lastBroadcast.target}. Customers see it under Notifications with an unread badge.</Notice> : null}
              {broadcastError ? <Notice tone="danger">{broadcastError}</Notice> : null}
              <form onSubmit={sendBroadcast} noValidate className="admin-form">
                <Field label="Recipient" hint="Leave empty to notify every active organisation.">
                  <select value={broadcast.organization_id} onChange={(event) => setBroadcast((c) => ({ ...c, organization_id: event.target.value }))}>
                    <option value="">All active organisations</option>
                    {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
                  </select>
                </Field>
                <Field label="Title" required hint="Shown as the notification headline. Do not include customer data or secrets.">
                  <input type="text" value={broadcast.title} onChange={(event) => { setBroadcast((c) => ({ ...c, title: event.target.value })); setBroadcastErrors((c) => ({ ...c, title: undefined })); }} placeholder="e.g. Planned maintenance on Sunday 02:00 UTC" maxLength={180} aria-invalid={Boolean(broadcastErrors.title)} />
                </Field>
                <FormError>{broadcastErrors.title}</FormError>
                <Field label="Message" required hint="Plain text. Keep it about service, billing or licensing — never request passwords, licence keys or customer records.">
                  <textarea rows={5} value={broadcast.body} onChange={(event) => { setBroadcast((c) => ({ ...c, body: event.target.value })); setBroadcastErrors((c) => ({ ...c, body: undefined })); }} placeholder="What is changing, when, and what the customer needs to do." maxLength={2000} aria-invalid={Boolean(broadcastErrors.body)} />
                </Field>
                <FormError>{broadcastErrors.body}</FormError>
                <Field label="Action link (optional)" hint="A path in the portal or website, e.g. /portal?tab=billing or /download. Must start with /.">
                  <input type="text" value={broadcast.action_url} onChange={(event) => { setBroadcast((c) => ({ ...c, action_url: event.target.value })); setBroadcastErrors((c) => ({ ...c, action_url: undefined })); }} placeholder="/portal?tab=downloads" maxLength={255} aria-invalid={Boolean(broadcastErrors.action_url)} />
                </Field>
                <FormError>{broadcastErrors.action_url}</FormError>
                <Notice tone="warn">Notifications are stored per organisation and shown in the customer portal. Never include customer CRM data, WhatsApp messages, API keys or licence keys in a notification. Every broadcast is recorded in the audit log with the recipient count.</Notice>
                <div className="admin-form-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => { setBroadcast(EMPTY_BROADCAST); setBroadcastErrors({}); setBroadcastError(''); }} disabled={broadcastBusy}>Clear</button>
                  <button type="submit" className="btn btn-primary" disabled={broadcastBusy || !canBroadcast}>{broadcastBusy ? 'Sending…' : 'Send notification'} {broadcastBusy ? null : <Icon name="send" size={15} />}</button>
                </div>
              </form>
            </div>
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="inbox" size={18} /> How notifications work</h2></div>
              <ul className="tick-list">
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Each active organisation (or the one you select) receives its own copy with an unread badge in the portal sidebar.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Customers can mark notifications read individually or all at once; the unread count is shown on the badge.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Billing events — payment confirmed, refund requested/completed/rejected — and support replies send notifications automatically.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Notifications are commercial metadata only; they never contain local CRM records or WhatsApp content.</span></li>
              </ul>
              <p className="admin-card-note">Need to message one person instead of a whole organisation? Reply on their support ticket — that sends a personal portal notification.</p>
            </div>
          </div>
        </>
      )}

      <Modal open={Boolean(target)} onClose={() => { if (!busy) setTarget(null); }} title={target ? `Respond · ${target.subject}` : 'Support request'} subtitle={target ? `${target.organization?.name || 'Customer'} · ${target.user?.name || ''} ${target.user?.email ? `· ${target.user.email}` : ''}` : ''} size="md" dismissible={!busy}>
        {target ? (
          <form onSubmit={saveTicket} noValidate className="admin-form">
            {formError ? <Notice tone="danger">{formError}</Notice> : null}
            <div className="portal-ticket-message">
              <small>Customer message · {target.created_at ? formatDate(target.created_at, { time: true }) : ''}</small>
              <p>{target.message}</p>
            </div>
            <p className="fine">Category: {titleCase(target.category || 'general')} · Opened {target.created_at ? relativeTime(target.created_at) : '—'}{target.responded_at ? ` · Last reply ${formatDate(target.responded_at, { time: true })}` : ''}</p>
            <div className="form-row">
              <div>
                <Field label="Status" required>
                  <select value={draft.status} onChange={(event) => setDraft((c) => ({ ...c, status: event.target.value }))}>
                    <option value="open">Open</option>
                    <option value="pending">Pending customer</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </Field>
              </div>
              <div>
                <Field label="Priority" required>
                  <select value={draft.priority} onChange={(event) => setDraft((c) => ({ ...c, priority: event.target.value }))}>
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </Field>
              </div>
            </div>
            <Field label="Reply to customer" hint="Plain text, up to 5000 characters. Appears on the ticket and in the customer's notifications. Never ask for passwords, licence keys or local CRM data.">
              <textarea rows={6} value={draft.admin_response} onChange={(event) => { setDraft((c) => ({ ...c, admin_response: event.target.value })); setFieldErrors((c) => ({ ...c, admin_response: undefined })); }} placeholder="Write your reply…" maxLength={5000} aria-invalid={Boolean(fieldErrors.admin_response)} />
            </Field>
            <FormError>{fieldErrors.admin_response}</FormError>
            <Notice tone="info">Saving notifies the customer that the request is now <b>{draft.status}</b>{draft.admin_response.trim() ? ' and includes a preview of your reply' : ''}. The action is written to the audit log.</Notice>
            <div className="admin-form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setTarget(null)} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save & notify customer'}</button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
