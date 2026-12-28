'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, money, relativeTime, titleCase } from '../../lib/format';
import { MetadataCell, statusTone, TabHeader } from './shared';

function Kpi({ icon, tone = 'indigo', label, value, note, onClick }) {
  const inner = (
    <>
      <span className={`admin-kpi-icon ${tone}`}><Icon name={icon} size={21} /></span>
      <div className="admin-kpi-body">
        <small>{label}</small>
        <b>{value}</b>
        {note ? <span>{note}</span> : null}
      </div>
    </>
  );
  return onClick ? <button type="button" className="admin-kpi admin-kpi-btn" onClick={onClick}>{inner}</button> : <div className="admin-kpi">{inner}</div>;
}

function StatusBars({ title, counts, empty = 'No records yet' }) {
  const entries = Object.entries(counts || {});
  const total = entries.reduce((sum, [, count]) => sum + Number(count), 0);
  const tones = { active: 'var(--green)', trialing: 'var(--aqua)', pending: 'var(--amber)', past_due: 'var(--amber)', grace_period: 'var(--violet)', issued: 'var(--indigo)', suspended: 'var(--red)', revoked: 'var(--red)', expired: 'var(--slate)', cancelled: 'var(--slate)', draft: 'var(--slate)' };
  return (
    <div className="admin-status-bars">
      <h3>{title} <span>{total}</span></h3>
      {entries.length === 0 ? <p className="muted">{empty}</p> : (
        <>
          <div className="status-bar">
            {entries.map(([status, count]) => <span key={status} style={{ width: `${(Number(count) / total) * 100}%`, background: tones[status] || 'var(--indigo)' }} title={`${status}: ${count}`} />)}
          </div>
          <ul className="status-legend">
            {entries.map(([status, count]) => <li key={status}><i style={{ background: tones[status] || 'var(--indigo)' }} /><span>{titleCase(status)}</span><b>{count}</b></li>)}
          </ul>
        </>
      )}
    </div>
  );
}

export default function OverviewTab({ notify, onUnauthorized, can, setTab }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      const result = await apiRequest('/admin/overview');
      setData(result.data);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load the overview.');
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => { load(); }, [load]);

  async function refresh() {
    await load(true);
    notify('success', 'Overview refreshed.');
  }

  const mrrEntries = Object.entries(data?.mrr_by_currency || {});
  const activeLicences = Number(data?.licenses?.by_status?.active || 0) + Number(data?.licenses?.by_status?.trialing || 0);
  const activeSubs = Object.entries(data?.subscriptions?.by_status || {}).reduce((sum, [status, count]) => sum + (['active', 'trialing', 'grace_period', 'past_due'].includes(status) ? Number(count) : 0), 0);

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Command centre" title="Scoutdesk at a glance" subtitle={data?.generated_at ? `Live figures generated ${relativeTime(data.generated_at)}. Overview shows account and commercial metadata only.` : 'Licences, customers, subscriptions and provider configuration across Scoutdesk.'}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={refresh} disabled={loading}><Icon name="refresh" size={15} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
        {can('licenses.manage') ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('licenses')}><Icon name="plus" size={15} /> Issue licence</button> : null}
      </TabHeader>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load()}>Try again</button></Notice> : null}
      {loading && !data ? <PageSpinner label="Loading overview…" /> : null}

      {data ? (
        <>
          <div className="admin-kpi-grid">
            <Kpi icon="building" tone="indigo" label="Organisations" value={data.organizations.total} note={`${data.organizations.active} active · ${data.organizations.suspended} suspended`} onClick={can('customers.read') ? () => setTab('customers') : undefined} />
            <Kpi icon="key" tone="aqua" label="Licences" value={data.licenses.total} note={`${activeLicences} active or trialing`} onClick={() => setTab('licenses')} />
            <Kpi icon="refresh" tone="violet" label="Subscriptions" value={data.subscriptions.total} note={`${activeSubs} active, trialing or grace`} onClick={can('subscriptions.manage') ? () => setTab('subscriptions') : undefined} />
            <Kpi icon="trendUp" tone="green" label="MRR (active subscriptions)" value={mrrEntries.length ? mrrEntries.map(([currency, minor]) => money(minor, currency)).join(' + ') : money(0, 'USD')} note="Annual subscriptions divided by 12 · manual activation only" />
            <Kpi icon="sparkles" tone="amber" label="Guided demos" value={data.trials.active} note={`${data.trials.total} trial${data.trials.total === 1 ? '' : 's'} recorded`} onClick={can('trials.manage') ? () => setTab('trials') : undefined} />
            <Kpi icon="monitor" tone="indigo" label="Devices" value={data.devices.active} note={`${data.devices.pending} pending registration`} />
            <Kpi icon="lock" tone="teal" label="API credentials" value={data.providers.credentials_active} note={`${data.providers.enabled} enabled provider${data.providers.enabled === 1 ? '' : 's'} · ${data.providers.assignments_enabled} active assignment${data.providers.assignments_enabled === 1 ? '' : 's'}`} onClick={can('providers.manage') ? () => setTab('providers') : undefined} />
            <Kpi icon="mail" tone="red" label="New messages" value={data.contact_messages_new} note={`${data.audit_events_24h} audit events in the last 24h`} onClick={can('settings.manage') ? () => setTab('messages') : undefined} />
          </div>

          <div className="admin-grid-2">
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="activity" size={18} /> Plan &amp; status mix</h2><span className="admin-card-note">{data.plans.published} of {data.plans.total} plans published</span></div>
              <div className="admin-status-grid">
                <StatusBars title="Licences by status" counts={data.licenses.by_status} />
                <StatusBars title="Subscriptions by status" counts={data.subscriptions.by_status} />
              </div>
            </div>
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="clock" size={18} /> Expiring within 14 days</h2><span className="admin-card-note">{data.upcoming_expirations.length} upcoming</span></div>
              {data.upcoming_expirations.length === 0 ? <EmptyState icon="clock" title="Nothing expiring soon">Active and trialing licences with an expiry in the next 14 days will appear here.</EmptyState> : (
                <ul className="admin-list">
                  {data.upcoming_expirations.map((item) => (
                    <li key={item.id}>
                      <span className="admin-list-icon amber"><Icon name="key" size={16} /></span>
                      <div><b>{item.organization || 'Unknown organisation'}</b><small>{item.plan || 'Plan'} · expires {formatDate(item.expires_at, { time: true })}</small></div>
                      <Pill tone={statusTone(item.status)}>{titleCase(item.status)}</Pill>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="admin-grid-2">
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="fileText" size={18} /> Recent audit activity</h2>{can('audit.read') ? <button type="button" className="link-btn" onClick={() => setTab('audit')}>View all <Icon name="arrow" size={13} /></button> : null}</div>
              {!can('audit.read') ? <Notice tone="info">Your role does not include audit log access.</Notice> : data.recent_activity.length === 0 ? <EmptyState icon="fileText" title="No audit events yet">Issuing licences, granting demos and changing settings will create audit records.</EmptyState> : (
                <ul className="admin-activity">
                  {data.recent_activity.map((event) => (
                    <li key={event.id}>
                      <span className="activity-dot" />
                      <div>
                        <b>{event.action}</b>
                        <small>{event.actor_name || titleCase(event.actor_kind)} · {event.organization_name || 'Platform'} · {relativeTime(event.created_at)}</small>
                        <MetadataCell metadata={event.metadata} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="mail" size={18} /> Latest contact messages</h2>{can('settings.manage') ? <button type="button" className="link-btn" onClick={() => setTab('messages')}>Open inbox <Icon name="arrow" size={13} /></button> : null}</div>
              {!can('settings.manage') ? <Notice tone="info">Contact messages are visible to roles with settings authority.</Notice> : data.recent_messages.length === 0 ? <EmptyState icon="mail" title="No messages yet">Enquiries submitted through the public contact form will appear here and in the Messages tab.</EmptyState> : (
                <ul className="admin-list">
                  {data.recent_messages.map((message) => (
                    <li key={message.id}>
                      <span className="admin-list-icon indigo"><Icon name="mail" size={16} /></span>
                      <div><b>{message.name} <span className="muted">· {titleCase(message.topic)}</span></b><small>{message.email}{message.company ? ` · ${message.company}` : ''} · {relativeTime(message.created_at)}</small></div>
                      <Pill tone={statusTone(message.status)}>{titleCase(message.status)}</Pill>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
