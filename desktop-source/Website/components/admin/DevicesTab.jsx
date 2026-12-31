'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, relativeTime, titleCase } from '../../lib/format';
import { errorsFrom, FormError, Pagination, statusTone, TabHeader } from './shared';

const EVENT_TONE = { activated: 'green', validated: 'indigo', register: 'indigo', registered: 'indigo', revoked: 'red', deactivated: 'red', replaced: 'amber', replaced_old: 'amber', challenge: 'neutral' };

export default function DevicesTab({ notify, onUnauthorized, can, orgs }) {
  const canManage = can('devices.manage');
  const [devices, setDevices] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ status: '', organization_id: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activityTarget, setActivityTarget] = useState(null);
  const [activity, setActivity] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');

  const [revokeTarget, setRevokeTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [replaceForm, setReplaceForm] = useState({ label: '', public_key: '' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async (targetPage = page, activeFilters = filters) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(targetPage) });
      if (activeFilters.status) params.set('status', activeFilters.status);
      if (activeFilters.organization_id) params.set('organization_id', activeFilters.organization_id);
      const result = await apiRequest(`/admin/devices?${params.toString()}`);
      setDevices(result?.data || []);
      setMeta({ page: result?.current_page || targetPage, lastPage: result?.last_page || 1, total: result?.total ?? (result?.data || []).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load devices.');
    } finally {
      setLoading(false);
    }
  }, [page, filters, onUnauthorized]);

  useEffect(() => { load(page, filters); }, [load, page, filters]);

  function resetModal() { setFormError(''); setFieldErrors({}); setReason(''); }

  function applyFilters(next) {
    setPage(1);
    setFilters(next);
  }

  async function openActivity(device) {
    setActivityTarget(device);
    setActivity([]);
    setActivityError('');
    setActivityLoading(true);
    try {
      const result = await apiRequest(`/admin/devices/${device.id}/activity`);
      const rows = result?.activity || [];
      setActivity(rows);
      if (result?.data) setActivityTarget(result.data);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setActivityError(err.message || 'Could not load device activity.');
    } finally {
      setActivityLoading(false);
    }
  }

  async function confirmRevoke(event) {
    event.preventDefault();
    resetModal();
    if (reason.trim().length < 8) { setFieldErrors({ reason: 'Give a reason of at least 8 characters (recorded in the audit log).' }); return; }
    setBusy(true);
    try {
      await apiRequest(`/admin/devices/${revokeTarget.id}/revoke`, { method: 'POST', body: { reason: reason.trim() } });
      setRevokeTarget(null);
      notify('success', `Device ${revokeTarget.label || revokeTarget.id} revoked. Its next validation returns a revoked lease.`);
      await load(page, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not revoke the device.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(event) {
    event.preventDefault();
    resetModal();
    if (reason.trim().length < 8) { setFieldErrors({ reason: 'Give a reason of at least 8 characters (recorded in the audit log).' }); return; }
    setBusy(true);
    try {
      await apiRequest(`/admin/devices/${deleteTarget.id}`, { method: 'DELETE', body: { reason: reason.trim() } });
      const removed = deleteTarget;
      setDeleteTarget(null);
      notify('success', `Device ${removed.label || removed.id} deleted from the device list. Its audit history is retained.`);
      await load(page, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not delete the device.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmReplace(event) {
    event.preventDefault();
    resetModal();
    const errors = {};
    if (!replaceForm.label.trim()) errors.label = 'Enter a label for the replacement device.';
    if (replaceForm.public_key.trim().length < 200) errors.public_key = 'Paste the PEM public key generated by the replacement device (at least 200 characters).';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const result = await apiRequest(`/admin/devices/${replaceTarget.id}/replace`, {
        method: 'POST', body: { label: replaceForm.label.trim(), public_key: replaceForm.public_key.trim(), reason: reason.trim() },
      });
      const replaced = replaceTarget;
      setReplaceTarget(null);
      notify('success', `Device slot ${replaced.label || replaced.id} reset to pending for ${replaceForm.label.trim()}. A fresh activation challenge was issued; the old private key can no longer satisfy challenges.`);
      await load(page, filters);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not replace the device key.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  const isActive = (device) => ['active', 'trialing'].includes(device.status) || (!device.revoked_at && !['revoked', 'deactivated', 'pending'].includes(device.status));
  const activeCount = devices.filter(isActive).length;
  const revokedCount = devices.filter((device) => ['revoked', 'deactivated', 'deleted'].includes(device.status)).length;

  return (
    <div className="admin-tab">
      <TabHeader
        eyebrow="Device management"
        title="Activated devices"
        subtitle="Every desktop activation registers an RSA device public key against a licence. Revoke a lost or tampered PC, inspect its activation history, or reset a slot to a new key when hardware is replaced."
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page, filters)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
      </TabHeader>

      <Notice tone="info">
        {canManage ? 'Revocation, replacement and deletion are recorded in the licence activation history and admin audit log. Deletion hides the device from the default list but retains its history. Local workspace data is never deleted.' : 'Your role can view devices and their history. Revoking, replacing or deleting a device requires the devices.manage authority.'}
      </Notice>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page, filters)}>Try again</button></Notice> : null}

      <div className="admin-kpi-grid admin-device-kpi">
        <div className="admin-kpi"><span className="admin-kpi-icon indigo"><Icon name="monitor" size={20} /></span><div className="admin-kpi-body"><small>Devices on this page</small><b>{devices.length}</b><span>{meta.total} registered in total</span></div></div>
        <div className="admin-kpi"><span className="admin-kpi-icon green"><Icon name="checkCircle" size={20} /></span><div className="admin-kpi-body"><small>Active or trialing</small><b>{activeCount}</b><span>authorised to validate</span></div></div>
        <div className="admin-kpi"><span className="admin-kpi-icon red"><Icon name="lock" size={20} /></span><div className="admin-kpi-body"><small>Revoked / deactivated</small><b>{revokedCount}</b><span>blocked on next validation</span></div></div>
      </div>

      <div className="admin-card">
        <div className="admin-filters">
          <div className="admin-filter admin-filter-grow">
            <label htmlFor="device-org-filter">Organisation</label>
            <select id="device-org-filter" value={filters.organization_id} onChange={(event) => applyFilters({ ...filters, organization_id: event.target.value })}>
              <option value="">All organisations</option>
              {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
            </select>
          </div>
          <div className="admin-filter">
            <label htmlFor="device-status-filter">Status</label>
            <select id="device-status-filter" value={filters.status} onChange={(event) => applyFilters({ ...filters, status: event.target.value })}>
              <option value="">All statuses</option>
              {['active', 'pending', 'suspended', 'revoked', 'deactivated', 'deleted'].map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
            </select>
          </div>
        </div>

        {loading && devices.length === 0 ? <PageSpinner label="Loading devices…" /> : devices.length === 0 ? (
          <EmptyState icon="monitor" title="No devices match these filters">Devices appear here as soon as a customer activates the desktop app with a licence or signs in during the activation wizard.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead><tr><th>Device</th><th>Organisation</th><th>Licence</th><th>Status</th><th>Activated</th><th>Last seen</th><th>Replaced</th><th /></tr></thead>
              <tbody>
                {devices.map((device) => (
                  <tr key={device.id}>
                    <td>
                      <b>{device.label || 'Unnamed device'}</b>
                      <small className="cell-sub"><code className="inline-code">{device.id}</code></small>
                      {device.revoked_reason ? <small className="cell-sub">Reason: {device.revoked_reason}</small> : null}
                      {device.public_key ? <small className="cell-sub">Key fingerprint <code className="inline-code">{String(device.public_key).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '').slice(0, 16)}…</code></small> : null}
                    </td>
                    <td>{device.organization?.name || '—'}</td>
                    <td>{device.license ? <><Pill tone={statusTone(device.license.status)}>{titleCase(device.license.status)}</Pill><small className="cell-sub">ends {device.license.expires_at ? formatDate(device.license.expires_at) : '—'}</small></> : '—'}</td>
                    <td><Pill tone={statusTone(device.status)}>{titleCase(device.status)}</Pill>{device.revoked_at ? <small className="cell-sub">{formatDate(device.revoked_at, { time: true })}</small> : null}</td>
                    <td>{device.activated_at ? formatDate(device.activated_at, { time: true }) : <span className="muted">Not yet</span>}</td>
                    <td>{device.last_seen_at ? <span title={formatDate(device.last_seen_at, { time: true })}>{relativeTime(device.last_seen_at)}</span> : '—'}</td>
                    <td>{device.replacements ? <Pill tone="amber">{device.replacements}×</Pill> : <span className="muted">—</span>}</td>
                    <td className="cell-actions">
                      <div className="admin-row-actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openActivity(device)}><Icon name="activity" size={14} /> History</button>
                        {canManage && device.status !== 'revoked' && device.status !== 'deactivated' ? <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { resetModal(); setRevokeTarget(device); }}>Revoke</button> : null}
                        {canManage ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { resetModal(); setReplaceTarget(device); setReplaceForm({ label: device.label || '', public_key: '' }); }}>Replace</button> : null}
                        {canManage && device.status !== 'deleted' ? <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { resetModal(); setDeleteTarget(device); }}>Delete</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
      </div>

      <Modal open={Boolean(activityTarget)} onClose={() => setActivityTarget(null)} title={activityTarget ? `Device history · ${activityTarget.label || 'Scoutdesk device'}` : 'Device history'} subtitle={activityTarget ? `${activityTarget.organization?.name || ''} · ${activityTarget.id}` : ''} size="md">
        {activityError ? <Notice tone="danger">{activityError}</Notice> : null}
        {activityLoading ? <PageSpinner label="Loading activation history…" /> : activity.length === 0 ? (
          <EmptyState icon="activity" title="No activation events yet">Registering, challenging, activating, validating, revoking and replacing a device are all recorded here.</EmptyState>
        ) : (
          <ul className="admin-activity-timeline">
            {activity.map((event) => (
              <li key={event.id}>
                <span className={`admin-activity-dot tone-${EVENT_TONE[event.event] || 'neutral'}`} aria-hidden="true" />
                <div>
                  <b>{titleCase(String(event.event || 'event').replace(/_/g, ' '))}</b>
                  <small>{event.created_at ? `${formatDate(event.created_at, { time: true })} · ${relativeTime(event.created_at)}` : '—'}</small>
                  {event.license_id ? <small>Licence <code className="inline-code">{event.license_id}</code></small> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="admin-form-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setActivityTarget(null)}>Close</button>
        </div>
      </Modal>

      <Modal open={Boolean(revokeTarget)} onClose={() => { if (!busy) setRevokeTarget(null); }} title="Revoke this device?" subtitle={revokeTarget ? `${revokeTarget.label || 'Scoutdesk device'} · ${revokeTarget.organization?.name || ''}` : ''} size="sm" dismissible={!busy}>
        <form onSubmit={confirmRevoke} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Revoking is immediate. The device status becomes <b>revoked</b>, it no longer counts as an active activation, and its next validation is refused a lease. Local data on that PC is never deleted. Use replacement instead if the customer is moving to new hardware and should keep the same slot.</span></div>
          <Field label="Reason" required hint="Minimum 8 characters; shown in the audit log.">
            <textarea rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setFieldErrors({}); }} placeholder="e.g. Reported lost by customer" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} />
          </Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setRevokeTarget(null)} disabled={busy}>Keep device</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? 'Revoking…' : 'Revoke device'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => { if (!busy) setDeleteTarget(null); }} title="Delete this device?" subtitle={deleteTarget ? `${deleteTarget.label || 'Scoutdesk device'} · ${deleteTarget.organization?.name || ''}` : ''} size="sm" dismissible={!busy}>
        <form onSubmit={confirmDelete} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>This immediately blocks the device and removes it from the default device list. Its activation and audit history are retained. Local workspace data on that PC is not deleted.</span></div>
          <Field label="Reason" required hint="Minimum 8 characters; recorded in the audit log.">
            <textarea rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setFieldErrors({}); }} placeholder="e.g. Duplicate device registration" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} />
          </Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>Keep device</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? 'Deleting…' : 'Delete device'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(replaceTarget)} onClose={() => { if (!busy) setReplaceTarget(null); }} title="Replace the device key" subtitle={replaceTarget ? `${replaceTarget.label || 'Scoutdesk device'} · ${replaceTarget.organization?.name || ''}` : ''} size="md" dismissible={!busy}>
        <form onSubmit={confirmReplace} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Replacement resets this slot to <b>pending</b> with a new RSA public key (minimum 2048 bits) and invalidates the old key and any outstanding challenge. The same device slot is reused, so the licence device limit is not increased. The replacement PC must complete activation with the new private key.</span></div>
          <Field label="Device label" required><input type="text" value={replaceForm.label} onChange={(event) => setReplaceForm((c) => ({ ...c, label: event.target.value }))} placeholder="Reception PC" maxLength={160} aria-invalid={Boolean(fieldErrors.label)} /></Field>
          <FormError>{fieldErrors.label}</FormError>
          <Field label="New device public key (PEM)" required hint="Generated on the replacement PC during activation. Only the public key is pasted here — never a private key.">
            <textarea rows={5} value={replaceForm.public_key} onChange={(event) => setReplaceForm((c) => ({ ...c, public_key: event.target.value }))} placeholder="-----BEGIN PUBLIC KEY-----" spellCheck={false} className="admin-code-input" aria-invalid={Boolean(fieldErrors.public_key)} />
          </Field>
          <FormError>{fieldErrors.public_key}</FormError>
          <Field label="Reason" required hint="Minimum 8 characters; recorded in the audit log and activation history.">
            <textarea rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setFieldErrors((c) => ({ ...c, reason: undefined })); }} placeholder="e.g. Laptop motherboard replaced under warranty" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} />
          </Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setReplaceTarget(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || replaceForm.public_key.trim().length < 200 || reason.trim().length < 8}>{busy ? 'Replacing…' : 'Reset slot with new key'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
