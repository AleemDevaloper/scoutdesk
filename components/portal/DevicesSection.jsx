'use client';

import { useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Modal, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, relativeTime, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';

function licenseExpiryLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return `licence expiry: ${value}`;
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  return date.getTime() <= Date.now() ? `licence expired ${when}` : `licence expires ${when}`;
}

export default function DevicesSection({ orgId, orgData, canManage, onUnauthorized, flash, refreshOrg }) {
  const devicesRes = usePortalResource(() => apiRequest('/portal/devices', { organizationId: orgId }), [orgId], onUnauthorized);
  const devices = devicesRes.data?.data || [];
  const manageable = Boolean(devicesRes.data?.can_manage ?? canManage);
  const deviceLimit = Number(orgData?.plan?.limits?.devices ?? 0);
  const activeCount = devices.filter((device) => device.is_active).length;
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirmDeactivate(event) {
    event.preventDefault();
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/portal/devices/${target.id}/deactivate`, { method: 'POST', organizationId: orgId, body: {} });
      setTarget(null);
      flash('success', `${target.label || 'Device'} deactivated. A freed device slot can be used to activate another PC.`);
      await devicesRes.reload(true);
      await refreshOrg(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not deactivate this device.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Devices"
        title="Registered Windows devices."
        subtitle="Device status shows whether a device record is active; it does not show whether its licence is still within its expiry. Deactivating a device revokes its lease at the next validation. Local data on that PC is kept."
        onRefresh={() => devicesRes.reload()}
        busy={devicesRes.loading}
      >
        {deviceLimit ? <Pill tone={activeCount >= deviceLimit ? 'amber' : 'indigo'}>{activeCount} of {deviceLimit} device slots used</Pill> : null}
      </SectionHeader>

      <SectionError message={devicesRes.error} onRetry={() => devicesRes.reload()} />

      {!manageable ? <Notice tone="info">You can view devices for your organisation. Only owners and admins can deactivate a device.</Notice> : null}

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="monitor" size={18} /> Registered devices</h2><Pill tone="indigo">{devices.length} total</Pill></div>
        {devicesRes.loading && devices.length === 0 ? <p className="muted">Loading devices…</p> : devices.length === 0 ? (
          <EmptyState icon="monitor" title="No devices registered yet">Install Scoutdesk on a Windows PC and complete activation with this organisation&apos;s licence. The device appears here with its label, activation time and last validation.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Device</th><th>Plan</th><th>Status</th><th>Activated</th><th>Last seen</th><th /></tr></thead>
              <tbody>
                {devices.map((device) => (
                  <tr key={device.id}>
                    <td>
                      <b>{device.label || 'Scoutdesk device'}</b>
                      <small className="cell-sub">{device.id}</small>
                      {device.revoked_reason ? <small className="cell-sub">Revoked: {device.revoked_reason}</small> : null}
                    </td>
                    <td>{device.plan || '—'}{device.license_expires_at ? <small className="cell-sub">{licenseExpiryLabel(device.license_expires_at)}</small> : null}</td>
                    <td>
                      <Pill tone={statusTone(device.status)}>{titleCase(device.status)}</Pill>
                      {device.license_expires_at && Date.parse(device.license_expires_at) <= Date.now() ? <small className="cell-sub">Licence expired</small> : null}
                    </td>
                    <td>{device.activated_at ? formatDate(device.activated_at) : formatDate(device.created_at)}</td>
                    <td>{device.last_seen_at ? relativeTime(device.last_seen_at) : '—'}</td>
                    <td className="cell-actions">
                      {manageable && device.is_active ? (
                        <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { setTarget(device); setError(''); }}>Deactivate</button>
                      ) : <span className="muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine"><Icon name="info" size={14} /> Replaced or broken PC? Deactivate the old device here to free a slot, then activate Scoutdesk on the new PC with the same account. Licences and devices are managed centrally; contact support if a device appears that you do not recognise.</p>
      </div>

      <Modal
        open={Boolean(target)}
        onClose={() => { if (!busy) setTarget(null); }}
        title="Deactivate this device?"
        subtitle={target ? `${target.label || 'Scoutdesk device'} · ${target.plan || 'licence'}` : ''}
        size="sm"
        dismissible={!busy}
        footer={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setTarget(null)} disabled={busy}>Keep device</button>
            <button type="button" className="btn btn-danger" onClick={confirmDeactivate} disabled={busy}>{busy ? 'Deactivating…' : 'Deactivate device'}</button>
          </>
        )}
      >
        <div className="notice notice-warn"><Icon name="alert" size={18} /><span>The device is revoked immediately and cannot activate again without a new activation. The desktop app on that PC moves to restricted mode at its next validation. Local leads, chats and reports on that PC are <b>not</b> deleted.</span></div>
        {error ? <span className="field-error">{error}</span> : null}
      </Modal>
    </section>
  );
}
