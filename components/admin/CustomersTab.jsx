'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { formatDate, titleCase } from '../../lib/format';
import { errorsFrom, FormError, Pagination, statusTone, TabHeader } from './shared';

export default function CustomersTab({ notify, onUnauthorized, can, orgs, setOrgs }) {
  const [rows, setRows] = useState(orgs || []);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: orgs?.length || 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async (targetPage = page, term = query) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(targetPage) });
      if (term) params.set('q', term);
      const result = await apiRequest(`/admin/organizations?${params.toString()}`);
      const list = rowsOf(result);
      setRows(list);
      setMeta({ page: result.current_page || targetPage, lastPage: result.last_page || 1, total: result.total ?? list.length });
      if (!term && targetPage === 1) setOrgs?.(list);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load customer organisations.');
    } finally {
      setLoading(false);
    }
  }, [page, query, onUnauthorized, setOrgs]);

  useEffect(() => { load(page, query); }, [load, page, query]);

  function submitSearch(event) {
    event.preventDefault();
    setPage(1);
    setQuery(search.trim());
  }

  function openStatus(org) {
    setTarget(org);
    setReason('');
    setFormError('');
    setFieldErrors({});
  }

  async function submitStatus(event) {
    event.preventDefault();
    if (!target) return;
    setBusy(true);
    setFormError('');
    setFieldErrors({});
    const nextStatus = target.status === 'active' ? 'suspended' : 'active';
    try {
      await apiRequest(`/admin/organizations/${target.id}/status`, { method: 'PATCH', body: { status: nextStatus, reason: reason.trim() } });
      setTarget(null);
      notify('success', `${target.name} is now ${nextStatus}. The change was written to the audit log.`);
      await load(page, query);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not update the organisation status.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Customers" title="Organisations" subtitle="Every customer organisation with its member and licence counts. Suspending an organisation blocks new licences and demos; existing records are preserved.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page, query)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
      </TabHeader>

      <form className="admin-search" onSubmit={submitSearch}>
        <div className="admin-search-input">
          <Icon name="search" size={17} />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search organisations by name…" aria-label="Search organisations" />
        </div>
        <button type="submit" className="btn btn-primary btn-sm">Search</button>
        {query ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSearch(''); setQuery(''); setPage(1); }}>Clear</button> : null}
      </form>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page, query)}>Try again</button></Notice> : null}

      <div className="admin-card">
        {loading && rows.length === 0 ? <PageSpinner label="Loading organisations…" /> : rows.length === 0 ? (
          <EmptyState icon="building" title={query ? 'No organisations match that search' : 'No customer organisations yet'}>When someone registers through the customer portal, their organisation appears here.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead><tr><th>Organisation</th><th>Status</th><th>Members</th><th>Licences</th><th>Created</th><th /></tr></thead>
              <tbody>
                {rows.map((org) => (
                  <tr key={org.id}>
                    <td><b>{org.name}</b><small className="cell-sub">ID {org.id}</small></td>
                    <td><Pill tone={statusTone(org.status)}>{titleCase(org.status)}</Pill></td>
                    <td>{org.active_members_count ?? 0} active</td>
                    <td>{org.licenses_count ?? 0}</td>
                    <td>{formatDate(org.created_at)}</td>
                    <td className="cell-actions">
                      {can('customers.manage') ? (
                        <button type="button" className={`btn btn-sm ${org.status === 'active' ? 'btn-danger-soft' : 'btn-secondary'}`} onClick={() => openStatus(org)}>
                          <Icon name={org.status === 'active' ? 'pause' : 'play'} size={14} /> {org.status === 'active' ? 'Suspend' : 'Reactivate'}
                        </button>
                      ) : <span className="muted">Read only</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
      </div>

      <Modal
        open={Boolean(target)}
        onClose={() => { if (!busy) setTarget(null); }}
        title={target?.status === 'active' ? 'Suspend this organisation?' : 'Reactivate this organisation?'}
        subtitle={target?.name || ''}
        size="sm"
        dismissible={!busy}
        footer={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setTarget(null)} disabled={busy}>Cancel</button>
            <button type="submit" form="customer-status-form" className={`btn ${target?.status === 'active' ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>
              {busy ? 'Saving…' : target?.status === 'active' ? 'Suspend organisation' : 'Reactivate organisation'}
            </button>
          </>
        )}
      >
        <form id="customer-status-form" onSubmit={submitStatus} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className={`notice ${target?.status === 'active' ? 'notice-warn' : 'notice-info'}`}>
            <Icon name={target?.status === 'active' ? 'alert' : 'info'} size={18} />
            <div>
              {target?.status === 'active'
                ? 'Suspended organisations cannot be issued new licences or granted demos. Existing licences, subscriptions and local desktop data are not deleted.'
                : 'Reactivating restores the organisation’s ability to receive licences and demos. Any separately suspended licences remain suspended until edited.'}
            </div>
          </div>
          <Field label="Reason" required hint="Recorded in the audit log (at least 8 characters).">
            <textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={target?.status === 'active' ? 'e.g. Abuse report under review' : 'e.g. Review complete — account in good standing'} maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} />
          </Field>
          <FormError>{fieldErrors.reason}</FormError>
        </form>
      </Modal>
    </div>
  );
}
