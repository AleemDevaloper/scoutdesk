'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { compactNumber, formatDate, money, relativeTime, titleCase } from '../../lib/format';
import { statusTone, TabHeader } from './shared';

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function MiniBarChart({ items }) {
  const max = Math.max(1, ...items.map((item) => Number(item.tokens) || 0));
  if (!items.length) return null;
  return (
    <>
      <div className="portal-bars admin-usage-bars" role="img" aria-label="Daily token usage">
        {items.map((item) => {
          const value = Number(item.tokens) || 0;
          const pct = Math.max(value > 0 ? 4 : 0, Math.round((value / max) * 100));
          return <span key={item.day} className={`portal-bar ${value > 0 ? 'has-value' : ''}`} style={{ height: `${pct}%` }} title={`${item.day}: ${compactNumber(value)} tokens · ${item.requests} requests`} />;
        })}
      </div>
      <div className="portal-chart-axis">
        <span>{items[0]?.day}</span>
        <span>Tokens per day · peak {compactNumber(Math.max(...items.map((item) => Number(item.tokens) || 0)))}</span>
        <span>{items[items.length - 1]?.day}</span>
      </div>
    </>
  );
}

export default function UsageTab({ onUnauthorized }) {
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [orgTarget, setOrgTarget] = useState(null);
  const [orgData, setOrgData] = useState(null);
  const [orgLoading, setOrgLoading] = useState(false);
  const [orgError, setOrgError] = useState('');

  const load = useCallback(async (targetMonth = month) => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest(`/admin/usage?month=${encodeURIComponent(targetMonth)}`);
      setData(result?.data || null);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load usage analytics.');
    } finally {
      setLoading(false);
    }
  }, [month, onUnauthorized]);

  useEffect(() => { load(month); }, [load, month]);

  async function openOrg(row) {
    setOrgTarget(row);
    setOrgData(null);
    setOrgError('');
    setOrgLoading(true);
    try {
      const result = await apiRequest(`/admin/usage/organizations/${row.organization_id}`);
      setOrgData(result?.data || null);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setOrgError(err.message || 'Could not load usage for this organisation.');
    } finally {
      setOrgLoading(false);
    }
  }

  const totals = data?.totals || { requests: 0, failures: 0, input_tokens: 0, output_tokens: 0, tokens: 0, estimated_cost_minor: 0 };
  const successRate = totals.requests > 0 ? Math.round(((totals.requests - totals.failures) / totals.requests) * 100) : 100;

  return (
    <div className="admin-tab">
      <TabHeader
        eyebrow="AI usage accounting"
        title="AI consumption &amp; cost monitoring"
        subtitle="Per-customer, per-provider and per-model token usage, estimated provider cost, failures and daily trends — recorded from non-sensitive metadata only. Prompts, replies and WhatsApp messages are never stored in the cloud."
      >
        <div className="admin-usage-month">
          <label htmlFor="usage-month" className="sr-only">Month</label>
          <input id="usage-month" type="month" value={month} max={currentMonth()} onChange={(event) => setMonth(event.target.value || currentMonth())} />
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(month)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
      </TabHeader>

      <Notice tone="info">
        Each gateway request records the organisation, assigned provider and model, input/output tokens, estimated cost, duration, status and error code. Duplicate idempotency keys are rejected so retries are not double counted. Provider-reported token usage is used when available; otherwise Scoutdesk applies a conservative estimate from the configured per-model rates.
      </Notice>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(month)}>Try again</button></Notice> : null}

      {loading && !data ? <div className="admin-card"><PageSpinner label="Loading usage for this month…" /></div> : null}

      {data ? (
        <>
          <div className="admin-kpi-grid admin-usage-kpi">
            <div className="admin-kpi"><span className="admin-kpi-icon indigo"><Icon name="activity" size={20} /></span><div className="admin-kpi-body"><small>Requests · {data.month}</small><b>{compactNumber(totals.requests)}</b><span>{compactNumber(totals.failures)} failure{totals.failures === 1 ? '' : 's'} · {successRate}% success</span></div></div>
            <div className="admin-kpi"><span className="admin-kpi-icon aqua"><Icon name="sparkles" size={20} /></span><div className="admin-kpi-body"><small>Tokens</small><b>{compactNumber(totals.tokens)}</b><span>{compactNumber(totals.input_tokens)} in · {compactNumber(totals.output_tokens)} out</span></div></div>
            <div className="admin-kpi"><span className="admin-kpi-icon violet"><Icon name="card" size={20} /></span><div className="admin-kpi-body"><small>Estimated provider cost</small><b>{money(totals.estimated_cost_minor, 'USD')}</b><span>internal accounting estimate · not invoiced to customer</span></div></div>
            <div className="admin-kpi"><span className="admin-kpi-icon teal"><Icon name="barChart" size={20} /></span><div className="admin-kpi-body"><small>Active organisations</small><b>{data.by_organization?.length || 0}</b><span>with AI usage this month</span></div></div>
          </div>

          <div className="admin-card">
            <div className="admin-card-head"><h2><Icon name="trendUp" size={18} /> Daily token usage</h2><span className="admin-card-note">This month</span></div>
            {data.daily?.length ? <MiniBarChart items={data.daily} /> : <EmptyState icon="barChart" title="No usage recorded this month">Daily bars appear as soon as the first AI request is routed through the gateway in {data.month}.</EmptyState>}
          </div>

          <div className="admin-card">
            <div className="admin-card-head"><h2><Icon name="building" size={18} /> Usage by organisation</h2><span className="admin-card-note">{data.by_organization?.length || 0} organisation{data.by_organization?.length === 1 ? '' : 's'}</span></div>
            {(data.by_organization || []).length === 0 ? <EmptyState icon="building" title="No organisation usage for this month">Organisations appear here once their desktop app calls the AI gateway in {data.month}.</EmptyState> : (
              <div className="table-scroll">
                <table className="data-table admin-table">
                  <thead><tr><th>Organisation</th><th>Requests</th><th>Input tokens</th><th>Output tokens</th><th>Total tokens</th><th>Est. cost</th><th /></tr></thead>
                  <tbody>
                    {data.by_organization.map((row) => (
                      <tr key={row.organization_id || 'deleted'}>
                        <td><b>{row.organization_name || 'Deleted organisation'}</b><small className="cell-sub">{row.organization_id || '—'}</small></td>
                        <td>{compactNumber(row.requests)}</td>
                        <td>{compactNumber(row.input_tokens)}</td>
                        <td>{compactNumber(row.output_tokens)}</td>
                        <td><b>{compactNumber(Number(row.input_tokens) + Number(row.output_tokens))}</b></td>
                        <td>{money(row.cost_minor, 'USD')}</td>
                        <td className="cell-actions">{row.organization_id ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => openOrg(row)}><Icon name="eye" size={14} /> Drill down</button> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="admin-grid-2">
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="cpu" size={18} /> By provider</h2></div>
              {(data.by_provider || []).length === 0 ? <p className="muted">No provider usage this month.</p> : (
                <div className="table-scroll">
                  <table className="data-table admin-table">
                    <thead><tr><th>Provider</th><th>Requests</th><th>Tokens</th><th>Est. cost</th></tr></thead>
                    <tbody>
                      {data.by_provider.map((row) => (
                        <tr key={row.provider}><td><b>{titleCase(row.provider)}</b></td><td>{compactNumber(row.requests)}</td><td>{compactNumber(Number(row.input_tokens) + Number(row.output_tokens))}</td><td>{money(row.cost_minor, 'USD')}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="admin-card">
              <div className="admin-card-head"><h2><Icon name="layers" size={18} /> By model</h2></div>
              {(data.by_model || []).length === 0 ? <p className="muted">No model usage this month.</p> : (
                <div className="table-scroll">
                  <table className="data-table admin-table">
                    <thead><tr><th>Model</th><th>Requests</th><th>Tokens</th><th>Est. cost</th></tr></thead>
                    <tbody>
                      {data.by_model.map((row) => (
                        <tr key={row.model}><td><code className="inline-code">{row.model}</code></td><td>{compactNumber(row.requests)}</td><td>{compactNumber(Number(row.input_tokens) + Number(row.output_tokens))}</td><td>{money(row.cost_minor, 'USD')}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="admin-card">
            <div className="admin-card-head"><h2><Icon name="alert" size={18} /> Recent errors</h2><span className="admin-card-note">{data.recent_errors?.length || 0} shown · last 25 in {data.month}</span></div>
            {(data.recent_errors || []).length === 0 ? <EmptyState icon="checkCircle" title="No failed AI requests this month">Failed gateway calls — quota rejections, provider errors, timeouts — appear here with their error code so you can adjust assignments or provider health.</EmptyState> : (
              <div className="table-scroll">
                <table className="data-table admin-table">
                  <thead><tr><th>When</th><th>Provider / model</th><th>Status</th><th>Error</th><th>HTTP</th></tr></thead>
                  <tbody>
                    {data.recent_errors.map((row) => (
                      <tr key={row.id}>
                        <td title={row.created_at ? formatDate(row.created_at, { time: true }) : ''}>{row.created_at ? relativeTime(row.created_at) : '—'}</td>
                        <td><b>{titleCase(row.provider_code || 'unknown')}</b><small className="cell-sub"><code className="inline-code">{row.model || '—'}</code></small></td>
                        <td><Pill tone={statusTone(row.status)}>{titleCase(row.status || 'failed')}</Pill></td>
                        <td><code className="inline-code">{row.error_code || 'error'}</code>{row.error_message ? <small className="cell-sub">{row.error_message}</small> : null}</td>
                        <td>{row.http_status ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}

      <Modal open={Boolean(orgTarget)} onClose={() => { setOrgTarget(null); setOrgData(null); }} title={orgTarget ? `Usage · ${orgTarget.organization_name || 'Organisation'}` : 'Organisation usage'} subtitle="Last 12 months of AI usage recorded for this customer. Prompts and replies are not stored." size="lg">
        {orgError ? <Notice tone="danger">{orgError}</Notice> : null}
        {orgLoading ? <PageSpinner label="Loading organisation usage…" /> : orgData ? (
          <div className="admin-form">
            <div className="admin-kpi-grid">
              <div className="admin-kpi"><span className="admin-kpi-icon indigo"><Icon name="activity" size={20} /></span><div className="admin-kpi-body"><small>Today</small><b>{compactNumber(orgData.today?.tokens)} tokens</b><span>{compactNumber(orgData.today?.requests)} requests</span></div></div>
              <div className="admin-kpi"><span className="admin-kpi-icon aqua"><Icon name="sparkles" size={20} /></span><div className="admin-kpi-body"><small>This month</small><b>{compactNumber(orgData.month?.tokens)} tokens</b><span>{compactNumber(orgData.month?.requests)} requests</span></div></div>
              <div className="admin-kpi"><span className="admin-kpi-icon violet"><Icon name="card" size={20} /></span><div className="admin-kpi-body"><small>This year</small><b>{money(orgData.year?.estimated_cost_minor, 'USD')}</b><span>{compactNumber(orgData.year?.tokens)} tokens</span></div></div>
            </div>
            {orgData.quota ? (
              <div className="portal-quota-row">
                <div><b>Monthly allowance</b><small>{orgData.quota.token_limit ? `${compactNumber(orgData.quota.used)} of ${compactNumber(orgData.quota.token_limit)} tokens used (${orgData.quota.percent}%)` : `${compactNumber(orgData.quota.used)} tokens used · no token limit configured`}{orgData.quota.budget_minor ? ` · budget cap ${money(orgData.quota.budget_minor, 'USD')}` : ''}</small></div>
                <div className={`portal-quota-bar ${Number(orgData.quota.percent) >= 90 ? 'is-danger' : Number(orgData.quota.percent) >= 70 ? 'is-warn' : ''}`}><span style={{ width: `${Math.min(100, Number(orgData.quota.percent) || 0)}%` }} /></div>
              </div>
            ) : null}
            <div className="admin-grid-2">
              <div>
                <h3 className="admin-section-title">By provider (12 months)</h3>
                {(orgData.by_provider || []).length === 0 ? <p className="muted">No provider usage recorded.</p> : (
                  <table className="data-table admin-table"><thead><tr><th>Provider</th><th>Requests</th><th>Tokens</th><th>Cost</th></tr></thead><tbody>
                    {orgData.by_provider.map((row) => <tr key={row.provider}><td>{titleCase(row.provider)}</td><td>{compactNumber(row.requests)}</td><td>{compactNumber(row.tokens)}</td><td>{money(row.estimated_cost_minor, 'USD')}</td></tr>)}
                  </tbody></table>
                )}
              </div>
              <div>
                <h3 className="admin-section-title">By model (12 months)</h3>
                {(orgData.by_model || []).length === 0 ? <p className="muted">No model usage recorded.</p> : (
                  <table className="data-table admin-table"><thead><tr><th>Model</th><th>Requests</th><th>Tokens</th><th>Cost</th></tr></thead><tbody>
                    {orgData.by_model.map((row) => <tr key={row.model}><td><code className="inline-code">{row.model}</code></td><td>{compactNumber(row.requests)}</td><td>{compactNumber(row.tokens)}</td><td>{money(row.estimated_cost_minor, 'USD')}</td></tr>)}
                  </tbody></table>
                )}
              </div>
            </div>
            {(orgData.recent || []).length > 0 ? (
              <>
                <h3 className="admin-section-title">Recent requests</h3>
                <div className="table-scroll">
                  <table className="data-table admin-table">
                    <thead><tr><th>When</th><th>Provider</th><th>Model</th><th>Tokens</th><th>Est. cost</th><th>Duration</th><th>Status</th></tr></thead>
                    <tbody>
                      {orgData.recent.map((row) => (
                        <tr key={row.id}>
                          <td>{row.created_at ? relativeTime(row.created_at) : '—'}</td>
                          <td>{titleCase(row.provider)}</td>
                          <td><code className="inline-code">{row.model}</code></td>
                          <td>{compactNumber((Number(row.input_tokens) || 0) + (Number(row.output_tokens) || 0))}</td>
                          <td>{money(row.estimated_cost_minor, 'USD')}</td>
                          <td>{row.duration_ms != null ? `${row.duration_ms} ms` : '—'}</td>
                          <td><Pill tone={statusTone(row.status)}>{titleCase(row.status)}</Pill></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
            <div className="admin-form-actions"><button type="button" className="btn btn-secondary" onClick={() => { setOrgTarget(null); setOrgData(null); }}>Close</button></div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
