'use client';

import { Icon } from '../icons';
import { Pill } from '../ui';
import { FEATURE_LABELS } from '../../lib/content';
import { compactNumber, formatDate, formatInterval, statusTone, titleCase, SectionHeader } from './shared';

export default function OrganizationSection({ orgData, refreshOrg, me, onUnauthorized }) {
  const org = orgData.organization;
  const plan = orgData.plan;
  const limits = plan?.limits || {};
  const features = plan?.features || [];
  const licenses = orgData.licenses || [];

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="My organisation"
        title={org.name}
        subtitle="The commercial identity tied to your licence, devices and team. Your local CRM and WhatsApp records are not stored here."
        onRefresh={() => refreshOrg()}
      />

      <div className="dash-two-col">
        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="building" size={18} /> Organisation details</h2><Pill tone={statusTone(org.status)}>{titleCase(org.status)}</Pill></div>
          <dl className="dash-dl">
            <div><dt>Organisation name</dt><dd>{org.name}</dd></div>
            <div><dt>Organisation ID</dt><dd><code className="inline-code">{org.id}</code></dd></div>
            <div><dt>Your role</dt><dd>{titleCase(orgData.role)}</dd></div>
            <div><dt>Member since</dt><dd>{org.created_at ? formatDate(org.created_at) : '—'}</dd></div>
            <div><dt>Support level</dt><dd>{titleCase(orgData.support_level || plan?.support_level || 'standard')}</dd></div>
            <div><dt>Signed in as</dt><dd>{me.user.name} · {me.user.email}</dd></div>
          </dl>
        </div>

        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="users" size={18} /> People &amp; devices</h2></div>
          <dl className="dash-dl">
            <div><dt>Active team members</dt><dd>{orgData.counts?.members ?? 0}{limits.users ? ` of ${limits.users} seats` : ''}</dd></div>
            <div><dt>Pending invitations</dt><dd>{orgData.counts?.pending_invitations ?? 0}</dd></div>
            <div><dt>Active devices</dt><dd>{orgData.counts?.devices ?? 0}{limits.devices ? ` of ${limits.devices}` : ''}</dd></div>
            <div><dt>Registered devices (all time)</dt><dd>{orgData.counts?.devices_total ?? 0}</dd></div>
            <div><dt>Local business data</dt><dd>Stored only on your Windows devices</dd></div>
            <div><dt>Cloud data stored</dt><dd>Account, licence, device keys, billing and usage metadata</dd></div>
          </dl>
        </div>
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="layers" size={18} /> Plan entitlements</h2>{plan ? <Pill tone="indigo">{plan.name}</Pill> : <Pill tone="neutral">No plan</Pill>}</div>
        {!plan ? (
          <p className="dash-lead">No plan is attached to this organisation yet. Once a demo or paid subscription is active, its limits and features appear here.</p>
        ) : (
          <>
            <div className="portal-limit-grid">
              <div><span className="icon-tile soft"><Icon name="users" size={18} /></span><b>{limits.users ?? '—'} seats</b><small>team members</small></div>
              <div><span className="icon-tile soft"><Icon name="monitor" size={18} /></span><b>{limits.devices ?? '—'} devices</b><small>simultaneous activations</small></div>
              <div><span className="icon-tile soft"><Icon name="sparkles" size={18} /></span><b>{compactNumber(limits.ai_monthly_tokens)} tokens</b><small>AI usage per month</small></div>
              <div><span className="icon-tile soft"><Icon name="send" size={18} /></span><b>{compactNumber(limits.campaigns)} campaigns</b><small>active at the same time</small></div>
            </div>
            <h3 className="portal-subhead">Included features</h3>
            {features.length === 0 ? <p className="muted">No feature entitlements are enabled on this plan yet.</p> : (
              <div className="portal-chip-wrap">
                {features.map((feature) => (
                  <span key={feature} className="portal-chip"><Icon name="check" size={13} /> {FEATURE_LABELS[feature] || titleCase(String(feature).replace(/_/g, ' '))}</span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="key" size={18} /> Licences</h2><Pill tone="indigo">{licenses.length} total</Pill></div>
        {licenses.length === 0 ? <p className="muted">No licences have been issued for this organisation yet.</p> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Plan</th><th>Status</th><th>Devices</th><th>Users</th><th>AI tokens / month</th><th>Expires</th></tr></thead>
              <tbody>
                {licenses.map((license) => (
                  <tr key={license.id}>
                    <td><b>{license.plan || 'Scoutdesk'}</b>{license.plan_code ? <small className="cell-sub">{license.plan_code}</small> : null}</td>
                    <td><Pill tone={statusTone(license.status)}>{titleCase(license.status)}</Pill></td>
                    <td>{license.max_devices}</td>
                    <td>{license.max_users}</td>
                    <td>{compactNumber(license.ai_monthly_tokens)}</td>
                    <td>{license.expires_at ? formatDate(license.expires_at) : 'No expiry'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {orgData.subscription ? (
          <p className="fine"><Icon name="info" size={14} /> Current billing period: {formatInterval(orgData.subscription.billing_interval)} · {titleCase(orgData.subscription.status)} · renews or ends {orgData.subscription.period_ends_at ? formatDate(orgData.subscription.period_ends_at) : '—'}.</p>
        ) : null}
      </div>
    </section>
  );
}
