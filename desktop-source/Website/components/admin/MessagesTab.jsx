'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { formatDate, relativeTime, titleCase } from '../../lib/format';
import { Pagination, statusTone, TabHeader } from './shared';

const STATUSES = ['new', 'read', 'replied', 'archived'];
const TOPIC_LABELS = { sales: 'Sales', support: 'Support', partnership: 'Partnership', privacy: 'Privacy', security: 'Security report', other: 'Other' };

export default function MessagesTab({ notify, onUnauthorized }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async (targetPage = page, status = statusFilter) => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ page: String(targetPage) });
      if (status) params.set('status', status);
      const result = await apiRequest(`/admin/contact-messages?${params.toString()}`);
      setRows(rowsOf(result));
      setMeta({ page: result.current_page || targetPage, lastPage: result.last_page || 1, total: result.total ?? rowsOf(result).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load contact messages.');
    } finally { setLoading(false); }
  }, [page, statusFilter, onUnauthorized]);

  useEffect(() => { load(page, statusFilter); }, [load, page, statusFilter]);

  async function setStatus(message, status) {
    setBusyId(message.id);
    try {
      await apiRequest(`/admin/contact-messages/${message.id}`, { method: 'PATCH', body: { status } });
      notify('success', `Message from ${message.name} marked ${status}.`);
      await load(page, statusFilter);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      notify('danger', err.message || 'Could not update the message.');
    } finally { setBusyId(''); }
  }

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Inbox" title="Contact messages" subtitle="Enquiries and reports submitted through the public contact form. Messages are stored by the API; email notification to the team is not configured in this local environment.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page, statusFilter)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
      </TabHeader>

      <div className="admin-filters">
        {['', ...STATUSES].map((status) => (
          <button key={status || 'all'} type="button" className={`admin-filter-chip ${statusFilter === status ? 'is-active' : ''}`} onClick={() => { setStatusFilter(status); setPage(1); }}>
            {status ? titleCase(status) : 'All messages'}
          </button>
        ))}
      </div>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page, statusFilter)}>Try again</button></Notice> : null}

      {loading && rows.length === 0 ? <div className="admin-card"><PageSpinner label="Loading messages…" /></div> : rows.length === 0 ? (
        <div className="admin-card"><EmptyState icon="mail" title="No messages here">When someone submits the contact form, their enquiry appears here with the topic, company and full message.</EmptyState></div>
      ) : (
        <div className="admin-message-list">
          {rows.map((message) => (
            <article className={`admin-message ${message.status === 'new' ? 'is-new' : ''}`} key={message.id}>
              <div className="admin-message-head">
                <div className="admin-message-from">
                  <span className="member-avatar soft">{String(message.name || '?').slice(0, 2).toUpperCase()}</span>
                  <div>
                    <b>{message.name} {message.company ? <span className="muted">· {message.company}</span> : null}</b>
                    <small><a href={`mailto:${message.email}`}>{message.email}</a> · <span title={formatDate(message.created_at, { time: true })}>{relativeTime(message.created_at)}</span></small>
                  </div>
                </div>
                <div className="admin-message-tags">
                  <Pill tone={message.topic === 'security' ? 'red' : message.topic === 'sales' ? 'indigo' : 'neutral'}>{TOPIC_LABELS[message.topic] || titleCase(message.topic)}</Pill>
                  <Pill tone={statusTone(message.status)}>{titleCase(message.status)}</Pill>
                </div>
              </div>
              <p className="admin-message-body">{message.message}</p>
              <div className="admin-message-foot">
                <span className="muted">Received {formatDate(message.created_at, { time: true })}</span>
                <div className="admin-message-actions">
                  <a href={`mailto:${message.email}?subject=${encodeURIComponent(`Re: Your Scoutdesk enquiry (${TOPIC_LABELS[message.topic] || message.topic})`)}`} className="btn btn-secondary btn-sm"><Icon name="mail" size={14} /> Reply by email</a>
                  {message.status !== 'read' ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus(message, 'read')} disabled={busyId === message.id}>Mark read</button> : null}
                  {message.status !== 'replied' ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setStatus(message, 'replied')} disabled={busyId === message.id}>Mark replied</button> : null}
                  {message.status !== 'archived' ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus(message, 'archived')} disabled={busyId === message.id}>Archive</button> : null}
                </div>
              </div>
            </article>
          ))}
          <div className="admin-card admin-card-pagination"><Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} /></div>
        </div>
      )}
    </div>
  );
}
