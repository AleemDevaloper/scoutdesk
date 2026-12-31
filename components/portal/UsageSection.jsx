'use client';

import { useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { MiniBars, compactNumber, formatDate, money, SectionError, SectionHeader, shortTime, statusTone, titleCase, usePortalResource } from './shared';

export default function UsageSection({ orgId, onUnauthorized }) {
  const usageRes = usePortalResource(() => apiRequest('/portal/usage', { organizationId: orgId }), [orgId], onUnauthorized);
  const usage = usageRes.data?.data || null;
  const [range, setRange] = useState('daily');
  const quota = usage?.quota || {};
  const month = usage?.month || { requests: 0, tokens: 0, input_tokens: 0, output_tokens: 0, estimated_cost_minor: 0 };
  const today = usage?.today || month;
  const year = usage?.year || month;
  const series = range === 'monthly' ? (usage?.monthly || []) : (usage?.daily || []);
  const currency = 'USD';

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Usage"
        title="AI usage and allowances."
        subtitle="Scoutdesk records non-sensitive usage metadata centrally: which provider and model answered, token counts, estimated cost, duration and status. Prompts, replies and WhatsApp messages are never stored in the cloud."
        onRefresh={() => usageRes.reload()}
        busy={usageRes.loading}
      />

      <SectionError message={usageRes.error} onRetry={() => usageRes.reload()} />

      {!usageRes.loading && usage && Number(month.requests || 0) === 0 && Number(year.requests || 0) === 0 ? (
        <Notice tone="info">No AI requests have been recorded for this organisation yet. Usage appears here after the desktop app calls the Scoutdesk AI gateway with an activated device.</Notice>
      ) : null}

      <div className="dash-stats">
        <div className="dash-stat">
          <span className="dash-stat-icon indigo"><Icon name="sparkles" size={20} /></span>
          <small>Tokens this month</small>
          <b>{compactNumber(month.tokens)}</b>
          <span>{compactNumber(month.input_tokens)} in · {compactNumber(month.output_tokens)} out</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon aqua"><Icon name="activity" size={20} /></span>
          <small>Requests this month</small>
          <b>{compactNumber(month.requests)}</b>
          <span>{compactNumber(today.requests)} today</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon violet"><Icon name="card" size={20} /></span>
          <small>Estimated cost this month</small>
          <b>{money(month.estimated_cost_minor, currency)}</b>
          <span>{money(year.estimated_cost_minor, currency)} this year</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon teal"><Icon name="barChart" size={20} /></span>
          <small>Monthly allowance used</small>
          <b>{quota.token_limit ? `${quota.percent ?? 0}%` : 'No limit set'}</b>
          <span>{quota.token_limit ? `${compactNumber(quota.remaining ?? 0)} of ${compactNumber(quota.token_limit)} tokens left` : 'Contact sales to set an allowance'}</span>
        </div>
      </div>

      <div className="dash-card">
        <div className="dash-card-head">
          <h2><Icon name="barChart" size={18} /> {range === 'monthly' ? 'Last 12 months' : 'Last 30 days'}</h2>
          <div className="portal-term-toggle portal-term-toggle-sm">
            <button type="button" className={range === 'daily' ? 'is-active' : ''} onClick={() => setRange('daily')}>Daily</button>
            <button type="button" className={range === 'monthly' ? 'is-active' : ''} onClick={() => setRange('monthly')}>Monthly</button>
          </div>
        </div>
        {series.length === 0 ? <p className="muted">No usage history yet.</p> : (
          <>
            <MiniBars items={series} labelKey={range === 'monthly' ? 'month' : 'date'} valueKey="tokens" height={96} />
            <div className="portal-chart-axis">
              <span>{range === 'monthly' ? series[0]?.month : series[0]?.date}</span>
              <span>Tokens per {range === 'monthly' ? 'month' : 'day'} (peak {compactNumber(Math.max(...series.map((item) => Number(item.tokens) || 0)))} tokens)</span>
              <span>{range === 'monthly' ? series[series.length - 1]?.month : series[series.length - 1]?.date}</span>
            </div>
          </>
        )}
        {quota.token_limit ? (
          <div className="portal-quota-row">
            <div><b>Monthly token allowance</b><small>{compactNumber(quota.used)} used of {compactNumber(quota.token_limit)} · {compactNumber(quota.remaining)} remaining</small></div>
            <div className={`portal-quota-bar ${Number(quota.percent) >= 90 ? 'is-danger' : Number(quota.percent) >= 70 ? 'is-warn' : ''}`}><span style={{ width: `${Math.min(100, Number(quota.percent) || 0)}%` }} /></div>
            {quota.budget_minor ? <small className="fine">Monthly AI budget cap: {money(quota.budget_minor, currency)}</small> : null}
          </div>
        ) : null}
      </div>

      <div className="dash-two-col">
        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="layers" size={18} /> By provider</h2></div>
          {(usage?.by_provider || []).length === 0 ? <EmptyState icon="layers" title="No provider usage yet">Usage by provider appears once requests are routed through the AI gateway.</EmptyState> : (
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Provider</th><th>Requests</th><th>Tokens</th><th>Est. cost</th></tr></thead>
                <tbody>
                  {usage.by_provider.map((row) => (
                    <tr key={row.provider}><td><b>{titleCase(row.provider)}</b></td><td>{compactNumber(row.requests)}</td><td>{compactNumber(row.tokens)}</td><td>{money(row.estimated_cost_minor, currency)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="cpu" size={18} /> By model</h2></div>
          {(usage?.by_model || []).length === 0 ? <EmptyState icon="cpu" title="No model usage yet">Usage by model appears once requests are routed through the AI gateway.</EmptyState> : (
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Model</th><th>Requests</th><th>Tokens</th><th>Est. cost</th></tr></thead>
                <tbody>
                  {usage.by_model.map((row) => (
                    <tr key={row.model}><td><code className="inline-code">{row.model}</code></td><td>{compactNumber(row.requests)}</td><td>{compactNumber(row.tokens)}</td><td>{money(row.estimated_cost_minor, currency)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="clock" size={18} /> Recent requests</h2><Pill tone="indigo">{usage?.recent?.length || 0} shown</Pill></div>
        {(usage?.recent || []).length === 0 ? <p className="muted">No AI requests recorded yet.</p> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>When</th><th>Provider</th><th>Model</th><th>Tokens</th><th>Est. cost</th><th>Duration</th><th>Status</th></tr></thead>
              <tbody>
                {usage.recent.map((row) => (
                  <tr key={row.id}>
                    <td title={formatDate(row.created_at, { time: true })}>{shortTime(row.created_at)}</td>
                    <td>{titleCase(row.provider)}</td>
                    <td><code className="inline-code">{row.model}</code></td>
                    <td>{compactNumber((Number(row.input_tokens) || 0) + (Number(row.output_tokens) || 0))}<small className="cell-sub">{row.input_tokens} in / {row.output_tokens} out</small></td>
                    <td>{money(row.estimated_cost_minor, currency)}</td>
                    <td>{row.duration_ms != null ? `${row.duration_ms} ms` : '—'}</td>
                    <td><Pill tone={statusTone(row.status)}>{titleCase(row.status)}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine"><Icon name="lock" size={14} /> Only metadata is recorded. Message content, prompts, completions and customer records are processed locally or forwarded transiently and never persisted in Scoutdesk cloud.</p>
      </div>
    </section>
  );
}
