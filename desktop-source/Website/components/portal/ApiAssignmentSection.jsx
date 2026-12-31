'use client';

import Link from '@/Link.jsx';
import { Icon } from '../icons';
import { EmptyState, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { compactNumber, formatDate, money, SectionError, SectionHeader, shortTime, statusTone, titleCase, usePortalResource } from './shared';

export default function ApiAssignmentSection({ orgId, onUnauthorized, setTab }) {
  const assignmentRes = usePortalResource(() => apiRequest('/portal/api-assignment', { organizationId: orgId }), [orgId], onUnauthorized);
  const data = assignmentRes.data?.data || null;
  const assignment = data?.assigned ? data : null;
  const quota = data?.quota || {};
  const currency = 'USD';

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="API assignment"
        title="Your assigned AI provider and models."
        subtitle="Scoutdesk assigns the AI provider, model permissions and monthly allowance centrally. Provider credentials stay encrypted on Scoutdesk servers and are never sent to your desktop or browser."
        onRefresh={() => assignmentRes.reload()}
        busy={assignmentRes.loading}
      />

      <SectionError message={assignmentRes.error} onRetry={() => assignmentRes.reload()} />

      {!assignmentRes.loading && data && !assignment ? (
        <div className="dash-card">
          <EmptyState icon="sparkles" title="No AI provider assigned yet">Your subscription does not have an AI routing assignment yet. Once Scoutdesk assigns a provider and model, the AI features in the desktop app can call the secure gateway. Contact support if you expected this to be enabled.</EmptyState>
          <div className="dash-card-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('support')}>Contact support</button>
            <Link href="/contact?topic=sales" className="btn btn-secondary btn-sm">Talk to sales</Link>
          </div>
        </div>
      ) : null}

      {assignment ? (
        <>
          {!assignment.enabled ? <Notice tone="warn">AI access is currently paused for your organisation. The assignment exists but requests are blocked until Scoutdesk re-enables it or your subscription is renewed.</Notice> : null}
          {!assignment.provider?.enabled ? <Notice tone="warn">The assigned provider is temporarily disabled by Scoutdesk. AI requests will fail until it is re-enabled or a fallback answers.</Notice> : null}

          <div className="dash-stats">
            <div className="dash-stat">
              <span className="dash-stat-icon indigo"><Icon name="cpu" size={20} /></span>
              <small>Primary provider</small>
              <b>{assignment.provider?.display_name || 'Assigned provider'}</b>
              <span><Pill tone={assignment.provider?.enabled ? statusTone(assignment.provider?.health_status || 'ok') : 'red'}>{assignment.provider?.enabled ? titleCase(assignment.provider?.health_status || 'not checked') : 'Disabled'}</Pill></span>
            </div>
            <div className="dash-stat">
              <span className="dash-stat-icon aqua"><Icon name="sparkles" size={20} /></span>
              <small>Default model</small>
              <b className="portal-stat-model">{assignment.model}</b>
              <span>{assignment.allowed_models?.length || 1} permitted model{assignment.allowed_models?.length === 1 ? '' : 's'}</span>
            </div>
            <div className="dash-stat">
              <span className="dash-stat-icon violet"><Icon name="bolt" size={20} /></span>
              <small>Monthly token allowance</small>
              <b>{quota.token_limit ? compactNumber(quota.token_limit) : 'No limit'}</b>
              <span>{quota.token_limit ? `${compactNumber(quota.used)} used this month` : `${compactNumber(quota.used)} used this month`}</span>
            </div>
            <div className="dash-stat">
              <span className="dash-stat-icon teal"><Icon name="card" size={20} /></span>
              <small>Monthly AI budget cap</small>
              <b>{quota.budget_minor ? money(quota.budget_minor, currency) : 'No cap'}</b>
              <span>estimated provider spend</span>
            </div>
          </div>

          <div className="dash-two-col">
            <div className="dash-card">
              <div className="dash-card-head"><h2><Icon name="workflow" size={18} /> Routing details</h2><Pill tone={assignment.enabled ? 'green' : 'amber'}>{assignment.enabled ? 'Enabled' : 'Paused'}</Pill></div>
              <dl className="dash-dl">
                <div><dt>Primary provider</dt><dd>{assignment.provider?.display_name} <code className="inline-code">{assignment.provider?.code}</code></dd></div>
                <div><dt>Default model</dt><dd><code className="inline-code">{assignment.model}</code></dd></div>
                <div><dt>Fallback model (same provider)</dt><dd>{assignment.fallback_model ? <code className="inline-code">{assignment.fallback_model}</code> : '—'}</dd></div>
                <div><dt>Fallback provider</dt><dd>{assignment.fallback ? <>{assignment.fallback.provider} <code className="inline-code">{assignment.fallback.code}</code> · <code className="inline-code">{assignment.fallback.model}</code> · credential {assignment.fallback.credential_active ? 'active' : 'inactive'}</> : 'Not configured'}</dd></div>
                <div><dt>Provider health</dt><dd>{assignment.provider?.health_status ? `${titleCase(assignment.provider.health_status)}${assignment.provider.health_checked_at ? ` · checked ${formatDate(assignment.provider.health_checked_at, { time: true })}` : ''}` : 'Not checked yet'}</dd></div>
                <div><dt>Rate limit</dt><dd>{assignment.limits?.rate_limit_per_minute ? `${assignment.limits.rate_limit_per_minute} requests / minute` : 'Standard platform limit'}</dd></div>
              </dl>
              <h3 className="portal-subhead">Permitted models</h3>
              <div className="portal-chip-wrap">
                {(assignment.allowed_models || [assignment.model]).map((model) => (
                  <span key={model} className={`portal-chip ${model === assignment.model ? 'is-primary' : ''}`}><Icon name={model === assignment.model ? 'star' : 'cpu'} size={13} /> <code className="inline-code">{model}</code></span>
                ))}
              </div>
            </div>

            <div className="dash-card">
              <div className="dash-card-head"><h2><Icon name="shield" size={18} /> Privacy &amp; credential protection</h2><Pill tone="green">Keys never exposed</Pill></div>
              <ul className="tick-list">
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Provider API keys are encrypted at rest on Scoutdesk servers and are never returned to the portal, desktop app or browser.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>The desktop app calls the Scoutdesk AI gateway with your account token and a request signed by the registered device key.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>The gateway checks your subscription, device authorisation, feature entitlement, allowance and budget before contacting the provider.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Scoutdesk stores only usage metadata (provider, model, tokens, estimated cost, status). Your prompts, replies and WhatsApp messages are not saved in the cloud.</span></li>
              </ul>
              {assignment.provider?.privacy_policy ? (
                <div className="portal-transfer-box">
                  <b>Provider privacy settings</b>
                  <p>{typeof assignment.provider.privacy_policy === 'string' ? assignment.provider.privacy_policy : Object.entries(assignment.provider.privacy_policy).map(([key, value]) => `${titleCase(String(key).replace(/_/g, ' '))}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`).join(' · ')}</p>
                </div>
              ) : null}
              <p className="fine"><Icon name="lock" size={14} /> <code className="inline-code">credentials_exposed: false</code> — if you need a different provider or model, contact Scoutdesk support; customers cannot change admin-assigned credentials.</p>
            </div>
          </div>

          <div className="dash-card">
            <div className="dash-card-head">
              <h2><Icon name="sparkles" size={18} /> AI allowance this month</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('usage')}>Full usage report <Icon name="arrow" size={14} /></button>
            </div>
            {quota.token_limit ? (
              <div className="portal-quota-row">
                <div><b>{compactNumber(quota.used)} of {compactNumber(quota.token_limit)} tokens used</b><small>{compactNumber(quota.remaining)} tokens remaining · resets at the start of next month</small></div>
                <div className={`portal-quota-bar ${Number(quota.percent) >= 90 ? 'is-danger' : Number(quota.percent) >= 70 ? 'is-warn' : ''}`}><span style={{ width: `${Math.min(100, Number(quota.percent) || 0)}%` }} /></div>
                {Number(quota.percent) >= 85 ? <Notice tone="warn">You have used {quota.percent}% of your monthly AI allowance. Requests are rejected once the allowance or budget cap is reached, until next month or until your plan is upgraded.</Notice> : null}
              </div>
            ) : <p className="muted">No monthly token limit is configured for your organisation.</p>}
            {(data.recent || []).length > 0 ? (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>When</th><th>Provider</th><th>Model</th><th>Tokens</th><th>Est. cost</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.recent.slice(0, 10).map((row) => (
                      <tr key={row.id}>
                        <td>{shortTime(row.created_at)}</td>
                        <td>{titleCase(row.provider)}</td>
                        <td><code className="inline-code">{row.model}</code></td>
                        <td>{compactNumber((Number(row.input_tokens) || 0) + (Number(row.output_tokens) || 0))}</td>
                        <td>{money(row.estimated_cost_minor, currency)}</td>
                        <td><Pill tone={statusTone(row.status)}>{titleCase(row.status)}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
