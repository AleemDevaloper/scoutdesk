'use client';

import { useState } from 'react';
import Link from '@/Link.jsx';
import { Icon } from '../icons';
import { EmptyState, Modal, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, initials, relativeTime, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';
import { metadataSummary } from '../admin/shared';

export default function SecuritySection({ orgId, orgData, me, onUnauthorized, flash, onSignOut, setTab }) {
  const securityRes = usePortalResource(() => apiRequest('/portal/security', { organizationId: orgId }), [orgId], onUnauthorized);
  const data = securityRes.data?.data || null;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const org = orgData?.organization;
  const activeSessions = (data?.sessions || []).filter((session) => session.status === 'active');

  async function revokeOthers() {
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest('/portal/security/revoke-sessions', { method: 'POST', organizationId: orgId, body: {} });
      setConfirmOpen(false);
      flash('success', `Signed out other sessions (${result.sessions ?? 0} session${result.sessions === 1 ? '' : 's'}, ${result.tokens ?? 0} token${result.tokens === 1 ? '' : 's'} revoked). This tab stays signed in.`);
      await securityRes.reload(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not revoke the other sessions.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Security"
        title="Profile, sessions and account activity."
        subtitle="Review how this account signs in, which sessions are active and the security-relevant actions taken in your organisation."
        onRefresh={() => securityRes.reload()}
        busy={securityRes.loading}
      />

      <SectionError message={securityRes.error} onRetry={() => securityRes.reload()} />

      <div className="dash-two-col">
        <div className="dash-card profile-card">
          <div className="dash-card-head"><h2><Icon name="user" size={18} /> Profile</h2><Pill tone="green">Signed in</Pill></div>
          <div className="profile-block">
            <span className="profile-avatar" aria-hidden="true">{initials(me.user.name)}</span>
            <div className="profile-identity">
              <b>{me.user.name}</b>
              <small className="profile-email">{me.user.email}</small>
            </div>
          </div>
          <dl className="dash-dl profile-facts">
            <div><dt>Organisation</dt><dd>{org?.name || '—'}</dd></div>
            <div><dt>Role</dt><dd>{titleCase(orgData?.role || 'member')}</dd></div>
            <div><dt>Memberships</dt><dd>{me.organizations?.length || 0}</dd></div>
          </dl>
          <div className="profile-protection">
            <h3><Icon name="shield" size={15} /> Session protection</h3>
            <ul>
              <li>
                <span className="profile-protection-icon" aria-hidden="true"><Icon name="key" size={16} /></span>
                <div><b>Access token</b><small>Short-lived (15 minutes), refreshed automatically once per rotation.</small></div>
              </li>
              <li>
                <span className="profile-protection-icon" aria-hidden="true"><Icon name="monitor" size={16} /></span>
                <div><b>Browser session storage</b><small>Per-tab session storage only; cleared when you sign out or close the tab.</small></div>
              </li>
              <li>
                <span className="profile-protection-icon" aria-hidden="true"><Icon name="lock" size={16} /></span>
                <div><b>Desktop credentials</b><small>Protected on-device with Windows DPAPI; private device keys never leave the PC.</small></div>
              </li>
            </ul>
          </div>
          <div className="dash-card-actions profile-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSignOut()}><Icon name="logout" size={15} /> Sign out of this tab</button>
            <Link href="/legal#privacy" className="profile-privacy-link">Privacy policy <Icon name="arrowUpRight" size={13} /></Link>
          </div>
        </div>

        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="shield" size={18} /> Protection summary</h2><Pill tone="indigo">{data?.device_summary?.active ?? 0} active device{(data?.device_summary?.active ?? 0) === 1 ? '' : 's'}</Pill></div>
          <ul className="tick-list">
            <li><span className="tick"><Icon name="check" size={12} /></span><span>{data?.local_data_notice || 'Leads, conversations, bookings, sales and WhatsApp messages stay only on your Windows devices. Scoutdesk cloud never stores or syncs them.'}</span></li>
            <li><span className="tick"><Icon name="check" size={12} /></span><span>{data?.token_storage || 'Desktop credentials are protected with Windows DPAPI; browser sessions use short-lived tokens with rotating refresh credentials.'}</span></li>
            <li><span className="tick"><Icon name="check" size={12} /></span><span>Licence keys are stored only as one-way hashes; provider API keys never reach this portal.</span></li>
            <li><span className="tick"><Icon name="check" size={12} /></span><span>Every payment, licence, device and security action is written to the audit log.</span></li>
          </ul>
          <div className="portal-security-counts">
            <div><small>Active devices</small><b>{data?.device_summary?.active ?? 0}</b></div>
            <div><small>Revoked devices</small><b>{data?.device_summary?.revoked ?? 0}</b></div>
            <div><small>Active sessions</small><b>{activeSessions.length}</b></div>
          </div>
          <div className="dash-card-actions">
            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { setConfirmOpen(true); setError(''); }} disabled={activeSessions.length === 0 && (data?.sessions || []).length === 0}><Icon name="logout" size={15} /> Sign out other sessions</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('devices')}>Manage devices</button>
          </div>
        </div>
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="monitor" size={18} /> Recent sessions</h2><Pill tone="indigo">{(data?.sessions || []).length} shown</Pill></div>
        {securityRes.loading && !data ? <p className="muted">Loading sessions…</p> : (data?.sessions || []).length === 0 ? <EmptyState icon="monitor" title="No sessions recorded">Sign-in sessions for this account appear here with their rotation and expiry times.</EmptyState> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Session</th><th>Status</th><th>Created</th><th>Last rotated</th><th>Expires</th><th>Revoked</th></tr></thead>
              <tbody>
                {data.sessions.map((session) => (
                  <tr key={session.id}>
                    <td><code className="inline-code">{String(session.id).slice(0, 8)}…</code></td>
                    <td><Pill tone={statusTone(session.status)}>{titleCase(session.status)}</Pill></td>
                    <td>{session.created_at ? formatDate(session.created_at, { time: true }) : '—'}</td>
                    <td>{session.rotated_at ? relativeTime(session.rotated_at) : '—'}</td>
                    <td>{session.expires_at ? formatDate(session.expires_at, { time: true }) : '—'}</td>
                    <td>{session.revoked_at ? formatDate(session.revoked_at, { time: true }) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine"><Icon name="info" size={14} /> Revoking other sessions keeps this tab signed in. Rotating or revoked refresh credentials cannot be reused.</p>
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="fileText" size={18} /> Account activity</h2><Pill tone="indigo">{data?.audit?.length || 0} recent</Pill></div>
        {securityRes.loading && !data ? <p className="muted">Loading activity…</p> : (data?.audit || []).length === 0 ? <EmptyState icon="fileText" title="No activity recorded yet">Licence, payment, support and security actions in your organisation will be listed here.</EmptyState> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>When</th><th>Action</th><th>Subject</th><th>Details</th></tr></thead>
              <tbody>
                {data.audit.map((row, index) => (
                  <tr key={index}>
                    <td title={row.created_at ? formatDate(row.created_at, { time: true }) : ''}>{row.created_at ? relativeTime(row.created_at) : '—'}</td>
                    <td><b>{titleCase(String(row.action || '').replace(/[._]/g, ' '))}</b><small className="cell-sub">{row.action}</small></td>
                    <td>{titleCase(String(row.subject_type || '—').replace(/_/g, ' '))}</td>
                    <td>{metadataSummary(row.metadata) || <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => { if (!busy) setConfirmOpen(false); }}
        title="Sign out other sessions?"
        subtitle="Refresh credentials and access tokens for this account on other browsers and devices will be revoked."
        size="sm"
        dismissible={!busy}
        footer={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmOpen(false)} disabled={busy}>Keep sessions</button>
            <button type="button" className="btn btn-danger" onClick={revokeOthers} disabled={busy}>{busy ? 'Revoking…' : 'Sign out other sessions'}</button>
          </>
        )}
      >
        <Notice tone="warn">This tab stays signed in. Your desktop app session is separate and is not affected; deactivate desktop devices from the Devices section if a PC was lost.</Notice>
        {error ? <span className="field-error">{error}</span> : null}
      </Modal>
    </section>
  );
}
