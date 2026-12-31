'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Notice, PageSpinner } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { formatDate, titleCase } from '../../lib/format';
import { MetadataCell, Pagination, TabHeader } from './shared';

const QUICK_ACTIONS = ['', 'license.', 'trial.', 'subscription.', 'organization.', 'plan.', 'settings.', 'provider.', 'admin.', 'contact_message.'];

export default function AuditTab({ notify, onUnauthorized, orgs }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [actionDraft, setActionDraft] = useState('');
  const [orgId, setOrgId] = useState('');

  const load = useCallback(async (targetPage = page, actionValue = action, orgValue = orgId) => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ page: String(targetPage) });
      if (actionValue) params.set('action', actionValue);
      if (orgValue) params.set('organization_id', orgValue);
      const result = await apiRequest(`/admin/audit-logs?${params.toString()}`);
      setRows(rowsOf(result));
      setMeta({ page: result.current_page || targetPage, lastPage: result.last_page || 1, total: result.total ?? rowsOf(result).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load audit logs.');
    } finally { setLoading(false); }
  }, [page, action, orgId, onUnauthorized]);

  useEffect(() => { load(page, action, orgId); }, [load, page, action, orgId]);

  function applyAction(event) {
    event.preventDefault();
    setPage(1);
    setAction(actionDraft.trim());
  }

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Accountability" title="Audit logs" subtitle="Sensitive commercial and governance actions are appended with actor, subject, reason and metadata. Entries are read-only through the API.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page, action, orgId)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
      </TabHeader>

      <form className="admin-filters" onSubmit={applyAction}>
        <label className="admin-filter"><span>Action prefix</span>
          <input type="text" list="audit-action-prefixes" value={actionDraft} onChange={(event) => setActionDraft(event.target.value)} placeholder="e.g. license." />
          <datalist id="audit-action-prefixes">{QUICK_ACTIONS.filter(Boolean).map((prefix) => <option key={prefix} value={prefix} />)}</datalist>
        </label>
        <label className="admin-filter admin-filter-grow"><span>Organisation</span>
          <select value={orgId} onChange={(event) => { setOrgId(event.target.value); setPage(1); }}>
            <option value="">All organisations (including platform events)</option>
            {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </label>
        <button type="submit" className="btn btn-primary btn-sm">Apply filters</button>
        {(action || orgId || actionDraft) ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAction(''); setActionDraft(''); setOrgId(''); setPage(1); }}>Clear</button> : null}
      </form>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page, action, orgId)}>Try again</button></Notice> : null}

      <div className="admin-card">
        {loading && rows.length === 0 ? <PageSpinner label="Loading audit logs…" /> : rows.length === 0 ? (
          <EmptyState icon="fileText" title="No audit events match these filters">Issuing licences, granting demos, changing subscriptions, plans, settings and administrator access all create audit records.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table admin-audit-table">
              <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Organisation</th><th>Subject</th><th>Details</th></tr></thead>
              <tbody>
                {rows.map((event) => (
                  <tr key={event.id}>
                    <td className="cell-nowrap">{formatDate(event.created_at, { time: true })}</td>
                    <td><code className="inline-code">{event.action}</code></td>
                    <td><b>{event.actor_name || (event.actor_kind === 'system' ? 'System' : titleCase(event.actor_kind || 'Admin'))}</b>{event.actor_email ? <small className="cell-sub">{event.actor_email}</small> : null}</td>
                    <td>{event.organization_name || <span className="muted">Platform</span>}</td>
                    <td>{titleCase(event.subject_type || '—')}<small className="cell-sub">{event.subject_id ? String(event.subject_id).slice(0, 13) : '—'}</small></td>
                    <td className="cell-details"><MetadataCell metadata={event.metadata} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
      </div>
    </div>
  );
}
