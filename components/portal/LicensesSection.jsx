'use client';

import { Icon } from '../icons';
import { EmptyState, Notice, Pill } from '../ui';
import { compactNumber, daysLeft, formatDate, SectionHeader, statusTone, titleCase } from './shared';

export default function LicensesSection({ orgData, refreshOrg, setTab, onUnauthorized }) {
  const licenses = orgData.licenses || [];
  const plan = orgData.plan;
  const limits = plan?.limits || {};
  const activeLicenses = licenses.filter((license) => ['active', 'trialing'].includes(license.status));
  const expiredLicenses = licenses.filter((license) => ['expired', 'suspended', 'revoked'].includes(license.status));

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Licenses"
        title="Licences issued to your organisation."
        subtitle="A licence authorises the desktop workspace and its limits. Licence keys are stored only as one-way hashes and can never be displayed again after issue."
        onRefresh={() => refreshOrg()}
      >
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('devices')}><Icon name="monitor" size={15} /> Devices</button>
      </SectionHeader>

      {expiredLicenses.length > 0 && activeLicenses.length === 0 ? (
        <Notice tone="warn">
          <b>No active licence.</b> Your local workspaces and all leads, chats and reports remain on your PCs, but editing is restricted until you renew. <button type="button" className="link-btn" onClick={() => setTab('subscription')}>Renew or upgrade</button>
        </Notice>
      ) : null}

      <div className="dash-stats">
        <div className="dash-stat">
          <span className="dash-stat-icon indigo"><Icon name="key" size={20} /></span>
          <small>Total licences</small>
          <b>{licenses.length}</b>
          <span>issued for this organisation</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon aqua"><Icon name="checkCircle" size={20} /></span>
          <small>Active or trialing</small>
          <b>{activeLicenses.length}</b>
          <span>authorising desktop activation</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon violet"><Icon name="monitor" size={20} /></span>
          <small>Device allowance</small>
          <b>{limits.devices ?? activeLicenses[0]?.max_devices ?? '—'}</b>
          <span>{orgData.counts?.devices ?? 0} currently active</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon teal"><Icon name="sparkles" size={20} /></span>
          <small>AI tokens / month</small>
          <b>{compactNumber(limits.ai_monthly_tokens ?? activeLicenses[0]?.ai_monthly_tokens ?? 0)}</b>
          <span>shared across devices</span>
        </div>
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="key" size={18} /> Licence records</h2><Pill tone="indigo">{licenses.length} total</Pill></div>
        {licenses.length === 0 ? (
          <EmptyState icon="key" title="No licences yet">Request a guided demo or start a subscription. A licence is issued automatically once your demo or subscription becomes active.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Plan</th><th>Status</th><th>Devices</th><th>Users</th><th>AI tokens / month</th><th>Expires</th></tr></thead>
              <tbody>
                {licenses.map((license) => {
                  const left = license.expires_at ? daysLeft(license.expires_at) : null;
                  return (
                    <tr key={license.id}>
                      <td><b>{license.plan || 'Scoutdesk'}</b>{license.plan_code ? <small className="cell-sub">{license.plan_code}</small> : null}</td>
                      <td><Pill tone={statusTone(license.status)}>{titleCase(license.status)}</Pill></td>
                      <td>{license.max_devices}</td>
                      <td>{license.max_users}</td>
                      <td>{compactNumber(license.ai_monthly_tokens)}</td>
                      <td>
                        {license.expires_at ? formatDate(license.expires_at, { time: true }) : 'No expiry'}
                        {['active', 'trialing'].includes(license.status) && left !== null ? <small className="cell-sub">{left > 0 ? `${left} day${left === 1 ? '' : 's'} left` : 'Ended'}</small> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine"><Icon name="info" size={14} /> An expired or suspended licence never deletes local data. The desktop app switches to a restricted read-only mode until the licence is renewed or the subscription is reactivated.</p>
      </div>

      <div className="dash-card dash-download-card">
        <div className="dash-download-copy">
          <span className="icon-tile indigo"><Icon name="lock" size={22} /></span>
          <div>
            <h2>Activating a licence on a PC</h2>
            <p>Download Scoutdesk for Windows, open the activation wizard and sign in with this account — or paste a one-time licence key. The device registers its own key pair; the private key is protected with Windows DPAPI and never leaves the PC.</p>
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setTab('downloads')}>Go to downloads <Icon name="download" size={16} /></button>
      </div>
    </section>
  );
}
