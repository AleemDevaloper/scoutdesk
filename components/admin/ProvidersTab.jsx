'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { compactNumber, formatDate, money, relativeTime, titleCase } from '../../lib/format';
import { errorsFrom, FormError, Pagination, statusTone, TabHeader } from './shared';

const EMPTY_PROVIDER = {
  code: '', display_name: '', base_url: 'https://', enabled: true,
  default_model: '', fallback_model: '', supported_models: '',
  rate_limit_per_minute: '60', monthly_spending_cap: '', monthly_token_quota: '0', privacy_policy: '',
};
const EMPTY_ASSIGN = {
  organization_id: '', provider_id: '', credential_id: '', fallback_provider_id: '', fallback_credential_id: '',
  model: '', fallback_model: '', allowed_models: '', monthly_token_limit: '500000', monthly_budget: '25',
  rate_limit_per_minute: '', enabled: true,
};

function splitList(value) {
  return [...new Set(String(value || '').split(/[\n,]+/).map((item) => item.trim()).filter(Boolean))];
}

function healthTone(status) {
  if (status === 'healthy') return 'green';
  if (status === 'degraded') return 'amber';
  if (status === 'unavailable') return 'red';
  return 'neutral';
}

function providerPayload(draft, creating) {
  const payload = {
    display_name: draft.display_name.trim(), base_url: draft.base_url.trim(), enabled: Boolean(draft.enabled),
    default_model: draft.default_model.trim() || null, fallback_model: draft.fallback_model.trim() || null,
    supported_models: splitList(draft.supported_models),
    rate_limit_per_minute: draft.rate_limit_per_minute === '' ? null : Number(draft.rate_limit_per_minute),
    monthly_spending_cap_minor: draft.monthly_spending_cap === '' ? null : Math.round(Number(draft.monthly_spending_cap) * 100),
    monthly_token_quota: draft.monthly_token_quota === '' ? null : Number(draft.monthly_token_quota),
  };
  if (payload.supported_models.length === 0) payload.supported_models = null;
  if (draft.privacy_policy.trim()) {
    payload.privacy_policy = JSON.parse(draft.privacy_policy);
  } else {
    payload.privacy_policy = null;
  }
  if (creating) payload.code = draft.code.trim().toLowerCase();
  return payload;
}

export default function ProvidersTab({ notify, onUnauthorized, orgs }) {
  const [providers, setProviders] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [assignLoading, setAssignLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);

  const [providerOpen, setProviderOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState(null);
  const [providerDraft, setProviderDraft] = useState(EMPTY_PROVIDER);
  const [credentialTarget, setCredentialTarget] = useState(null);
  const [credentialDraft, setCredentialDraft] = useState({ label: '', secret: '' });
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [healthBusyId, setHealthBusyId] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignDraft, setAssignDraft] = useState(EMPTY_ASSIGN);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const loadProviders = useCallback(async () => {
    setError('');
    try {
      const result = await apiRequest('/admin/providers');
      setProviders(rowsOf(result));
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load API providers.');
    }
  }, [onUnauthorized]);

  const loadAssignments = useCallback(async (targetPage = page) => {
    setAssignLoading(true);
    try {
      const result = await apiRequest(`/admin/provider-assignments?page=${targetPage}`);
      setAssignments(rowsOf(result));
      setMeta({ page: result.current_page || targetPage, lastPage: result.last_page || 1, total: result.total ?? rowsOf(result).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load provider assignments.');
    } finally { setAssignLoading(false); }
  }, [page, onUnauthorized]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadProviders(), loadAssignments(page)]);
    setLoading(false);
  }, [loadProviders, loadAssignments, page]);

  useEffect(() => { loadAll(); }, [loadAll]);

  function resetModal() { setFormError(''); setFieldErrors({}); }

  function openCreateProvider() {
    resetModal();
    setEditingProvider(null);
    setProviderDraft(EMPTY_PROVIDER);
    setProviderOpen(true);
  }

  function openEditProvider(provider) {
    resetModal();
    setEditingProvider(provider);
    setProviderDraft({
      code: provider.code || '', display_name: provider.display_name || '', base_url: provider.base_url || '', enabled: Boolean(provider.enabled),
      default_model: provider.default_model || '', fallback_model: provider.fallback_model || '',
      supported_models: (provider.supported_models || []).join(', '),
      rate_limit_per_minute: provider.rate_limit_per_minute != null ? String(provider.rate_limit_per_minute) : '',
      monthly_spending_cap: provider.monthly_spending_cap_minor ? String(Number(provider.monthly_spending_cap_minor) / 100) : '',
      monthly_token_quota: provider.monthly_token_quota != null ? String(provider.monthly_token_quota) : '0',
      privacy_policy: provider.privacy_policy && Object.keys(provider.privacy_policy).length ? JSON.stringify(provider.privacy_policy, null, 2) : '',
    });
    setProviderOpen(true);
  }

  async function submitProvider(event) {
    event.preventDefault(); resetModal();
    const errors = {};
    if (!editingProvider && !/^[a-z0-9_-]{2,64}$/.test(providerDraft.code.trim().toLowerCase())) errors.code = 'Use 2–64 lowercase letters, digits, dashes or underscores (e.g. openrouter).';
    if (providerDraft.display_name.trim().length < 2) errors.display_name = 'Enter the provider display name.';
    const url = providerDraft.base_url.trim();
    if (!/^https:\/\//i.test(url) && !(providerDraft.code.trim().toLowerCase() === 'ollama' && /^http:\/\//i.test(url))) errors.base_url = 'Endpoint must use HTTPS (HTTP is allowed only for a local Ollama endpoint).';
    const intFields = [['rate_limit_per_minute', 'rate limit'], ['monthly_token_quota', 'monthly token quota']];
    for (const [key, label] of intFields) {
      if (providerDraft[key] !== '' && (!/^\d+$/.test(String(providerDraft[key])) || Number(providerDraft[key]) < 0)) errors[key] = `Enter a whole number for the ${label}.`;
    }
    if (providerDraft.rate_limit_per_minute !== '' && Number(providerDraft.rate_limit_per_minute) < 1) errors.rate_limit_per_minute = 'Rate limit must be at least 1 request per minute.';
    if (providerDraft.monthly_spending_cap !== '' && (!Number.isFinite(Number(providerDraft.monthly_spending_cap)) || Number(providerDraft.monthly_spending_cap) < 0)) errors.monthly_spending_cap = 'Enter a dollar amount of 0 or more.';
    let payload;
    try {
      payload = providerPayload(providerDraft, !editingProvider);
    } catch {
      errors.privacy_policy = 'Privacy policy must be valid JSON (for example {"retention": "none", "training": false}) or leave empty.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length || !payload) return;
    setBusy(true);
    try {
      if (editingProvider) {
        await apiRequest(`/admin/providers/${editingProvider.id}`, { method: 'PUT', body: payload });
        notify('success', `Provider ${providerDraft.display_name.trim()} updated.`);
      } else {
        await apiRequest('/admin/providers', { method: 'POST', body: payload });
        notify('success', `API provider ${providerDraft.display_name.trim()} created. Add an encrypted credential before assigning it.`);
      }
      setProviderOpen(false);
      await loadProviders();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not save the provider.'); setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  async function runHealthCheck(provider) {
    setHealthBusyId(provider.id);
    try {
      const result = await apiRequest(`/admin/providers/${provider.id}/health`, { method: 'POST', body: {} });
      const updated = result?.data;
      if (updated) setProviders((current) => current.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
      const status = updated?.health_status || 'unavailable';
      const message = updated?.health_message || 'Health check finished.';
      notify(status === 'healthy' ? 'success' : status === 'degraded' ? 'warn' : 'danger', `${provider.display_name}: ${message}`);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      notify('danger', err.message || `Could not run a health check for ${provider.display_name}.`);
    } finally {
      setHealthBusyId('');
    }
  }

  function openCredential(provider) { resetModal(); setCredentialTarget(provider); setCredentialDraft({ label: '', secret: '' }); }

  async function submitCredential(event) {
    event.preventDefault(); resetModal();
    setBusy(true);
    try {
      await apiRequest(`/admin/providers/${credentialTarget.id}/credentials`, { method: 'POST', body: { label: credentialDraft.label.trim(), secret: credentialDraft.secret } });
      setCredentialTarget(null); setCredentialDraft({ label: '', secret: '' });
      notify('success', 'Credential encrypted and stored. The secret will never be returned by the API.');
      await loadProviders();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not store the credential.'); setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  async function confirmRevoke(event) {
    event.preventDefault(); setBusy(true); resetModal();
    try {
      await apiRequest(`/admin/provider-credentials/${revokeTarget.id}`, { method: 'DELETE', body: {} });
      setRevokeTarget(null);
      notify('success', 'Credential revoked and any assignments using it were disabled.');
      await loadAll();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not revoke the credential.');
    } finally { setBusy(false); }
  }

  function openAssign(assignment = null) {
    resetModal();
    const firstProvider = providers.find((provider) => provider.enabled) || providers[0];
    if (assignment) {
      setAssignDraft({
        organization_id: assignment.organization_id || '', provider_id: assignment.provider_id || '',
        credential_id: assignment.credential_id || '', fallback_provider_id: assignment.fallback_provider_id || '',
        fallback_credential_id: assignment.fallback_credential_id || '', model: assignment.model || '',
        fallback_model: assignment.fallback_model || '', allowed_models: (assignment.allowed_models || []).join(', '),
        monthly_token_limit: String(assignment.monthly_token_limit ?? 0),
        monthly_budget: String((Number(assignment.monthly_budget_minor) || 0) / 100),
        rate_limit_per_minute: assignment.rate_limit_per_minute != null ? String(assignment.rate_limit_per_minute) : '',
        enabled: Boolean(assignment.enabled),
      });
    } else {
      const credential = firstProvider?.credentials?.find((item) => item.status === 'active');
      setAssignDraft({
        ...EMPTY_ASSIGN, provider_id: firstProvider?.id || '', credential_id: credential?.id || '',
        model: firstProvider?.default_model || '', fallback_model: firstProvider?.fallback_model || '',
      });
    }
    setAssignOpen(true);
  }

  function chooseProvider(providerId) {
    const provider = providers.find((item) => item.id === providerId);
    const credential = provider?.credentials?.find((item) => item.status === 'active');
    setAssignDraft((current) => ({
      ...current, provider_id: providerId, credential_id: credential?.id || '',
      fallback_provider_id: current.fallback_provider_id === providerId ? '' : current.fallback_provider_id,
      fallback_credential_id: current.fallback_provider_id === providerId ? '' : current.fallback_credential_id,
      model: current.model || provider?.default_model || '',
      fallback_model: current.fallback_model || provider?.fallback_model || '',
    }));
  }

  function chooseFallbackProvider(providerId) {
    const provider = providers.find((item) => item.id === providerId);
    const credential = provider?.credentials?.find((item) => item.status === 'active');
    setAssignDraft((current) => ({
      ...current, fallback_provider_id: providerId, fallback_credential_id: credential?.id || '',
      fallback_model: current.fallback_model || provider?.fallback_model || '',
    }));
  }

  async function submitAssign(event) {
    event.preventDefault(); resetModal();
    const errors = {};
    if (!assignDraft.organization_id) errors.organization_id = 'Choose the customer organisation.';
    if (!assignDraft.provider_id) errors.provider_id = 'Choose the primary provider.';
    if (!assignDraft.credential_id) errors.credential_id = 'Choose an active credential for the primary provider.';
    if (!assignDraft.model.trim()) errors.model = 'Enter the default model.';
    if (assignDraft.fallback_provider_id && !assignDraft.fallback_credential_id) errors.fallback_credential_id = 'Choose an active credential for the fallback provider.';
    const limit = Number(assignDraft.monthly_token_limit);
    if (!Number.isFinite(limit) || limit < 0 || !Number.isInteger(limit)) errors.monthly_token_limit = 'Enter a whole number of tokens (0 or more).';
    const budget = Number(assignDraft.monthly_budget);
    if (!Number.isFinite(budget) || budget < 0) errors.monthly_budget = 'Enter a dollar amount of 0 or more.';
    if (assignDraft.rate_limit_per_minute !== '' && (!/^\d+$/.test(assignDraft.rate_limit_per_minute) || Number(assignDraft.rate_limit_per_minute) < 1 || Number(assignDraft.rate_limit_per_minute) > 10000)) errors.rate_limit_per_minute = 'Enter a whole number between 1 and 10000, or leave empty.';
    const allowed = splitList(assignDraft.allowed_models);
    if (allowed.length && !allowed.includes(assignDraft.model.trim())) errors.allowed_models = 'The default model must be included in the allowed models list.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const body = {
        organization_id: assignDraft.organization_id, provider_id: assignDraft.provider_id, credential_id: assignDraft.credential_id,
        fallback_provider_id: assignDraft.fallback_provider_id || null,
        fallback_credential_id: assignDraft.fallback_provider_id ? assignDraft.fallback_credential_id : null,
        model: assignDraft.model.trim(), fallback_model: assignDraft.fallback_model.trim() || null,
        allowed_models: allowed.length ? allowed : null,
        monthly_token_limit: limit, monthly_budget_minor: Math.round(budget * 100),
        rate_limit_per_minute: assignDraft.rate_limit_per_minute === '' ? null : Number(assignDraft.rate_limit_per_minute),
        enabled: Boolean(assignDraft.enabled),
      };
      await apiRequest('/admin/provider-assignments', { method: 'PUT', body });
      setAssignOpen(false);
      notify('success', 'AI routing assignment saved for the customer organisation.');
      setPage(1);
      await loadAssignments(1);
      await loadProviders();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not save the assignment.'); setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  const selectedProvider = providers.find((provider) => provider.id === assignDraft.provider_id);
  const selectedFallback = providers.find((provider) => provider.id === assignDraft.fallback_provider_id);
  const availableCredentials = (selectedProvider?.credentials || []).filter((credential) => credential.status === 'active');
  const fallbackCredentials = (selectedFallback?.credentials || []).filter((credential) => credential.status === 'active');
  const editing = Boolean(editingProvider);

  return (
    <div className="admin-tab">
      <TabHeader
        eyebrow="API vault & AI gateway"
        title="Providers, credentials &amp; customer routing"
        subtitle="Register AI providers, store encrypted credentials, tune provider limits and health, and assign each customer organisation its primary and fallback routing. The live AI gateway uses these assignments to answer desktop requests without exposing provider keys."
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={openCreateProvider}><Icon name="plus" size={15} /> Add provider</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => openAssign()}><Icon name="lock" size={15} /> Assign routing</button>
      </TabHeader>

      <Notice tone="info">Provider secrets are encrypted at rest with the Laravel application key and are <b>never returned by the API</b> — only label, key version, status and timestamps are listed. The desktop app never receives provider credentials: it calls the Scoutdesk AI gateway with the customer&apos;s account token and a request signed by the registered device key. The gateway checks account, subscription, device, entitlement, assignment and monthly allowance before calling the provider, and records only usage metadata.</Notice>
      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={loadAll}>Try again</button></Notice> : null}

      <h2 className="admin-section-title">Providers &amp; credentials</h2>
      {loading && providers.length === 0 ? <div className="admin-card"><PageSpinner label="Loading providers…" /></div> : providers.length === 0 ? (
        <div className="admin-card"><EmptyState icon="lock" title="No API providers registered">Add a provider (OpenAI, OpenRouter, Anthropic, Gemini, Groq, Ollama or a compatible endpoint), then store an encrypted credential so it can be assigned to customer organisations.</EmptyState></div>
      ) : (
        <div className="admin-provider-grid">
          {providers.map((provider) => (
            <div className="admin-provider-card" key={provider.id}>
              <div className="admin-provider-head">
                <div><span className="eyebrow">{provider.code}</span><h3>{provider.display_name}</h3></div>
                <div className="admin-row-actions">
                  <Pill tone={healthTone(provider.health_status || 'unknown')}>{titleCase(provider.health_status || 'unknown')}</Pill>
                  <Pill tone={provider.enabled ? 'green' : 'neutral'}>{provider.enabled ? 'Enabled' : 'Disabled'}</Pill>
                </div>
              </div>
              <p className="admin-provider-url"><Icon name="globe" size={14} /> {provider.base_url}</p>
              <dl className="dash-dl admin-provider-meta">
                <div><dt>Default model</dt><dd>{provider.default_model ? <code className="inline-code">{provider.default_model}</code> : '—'}</dd></div>
                <div><dt>Fallback model</dt><dd>{provider.fallback_model ? <code className="inline-code">{provider.fallback_model}</code> : '—'}</dd></div>
                <div><dt>Supported models</dt><dd>{provider.supported_models?.length ? provider.supported_models.join(', ') : 'Any (not restricted)'}</dd></div>
                <div><dt>Rate limit</dt><dd>{provider.rate_limit_per_minute ? `${provider.rate_limit_per_minute} req / min` : 'Unlimited'}</dd></div>
                <div><dt>Monthly token quota</dt><dd>{provider.monthly_token_quota ? compactNumber(provider.monthly_token_quota) : 'No cap'}</dd></div>
                <div><dt>Monthly spending cap</dt><dd>{provider.monthly_spending_cap_minor ? money(provider.monthly_spending_cap_minor, 'USD') : 'No cap'}</dd></div>
              </dl>
              <p className="fine"><Icon name="activity" size={14} /> Health: {provider.health_message || 'Not checked yet'}{provider.health_checked_at ? ` · checked ${relativeTime(provider.health_checked_at)}` : ''}</p>
              {provider.privacy_policy && Object.keys(provider.privacy_policy).length ? <p className="fine"><Icon name="shield" size={14} /> Privacy: {Object.entries(provider.privacy_policy).map(([key, value]) => `${titleCase(String(key).replace(/_/g, ' '))}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`).join(' · ')}</p> : null}
              <div className="admin-provider-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditProvider(provider)}><Icon name="edit" size={14} /> Edit</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => runHealthCheck(provider)} disabled={healthBusyId === provider.id}><Icon name="activity" size={14} /> {healthBusyId === provider.id ? 'Checking…' : 'Health check'}</button>
              </div>
              <div className="admin-credential-head"><b>Credentials</b><button type="button" className="btn btn-secondary btn-sm" onClick={() => openCredential(provider)}><Icon name="plus" size={14} /> Add credential</button></div>
              {(provider.credentials || []).length === 0 ? <p className="muted">No credentials stored for this provider.</p> : (
                <ul className="admin-credential-list">
                  {provider.credentials.map((credential) => (
                    <li key={credential.id}>
                      <div><b>{credential.label}</b><small>{credential.key_version || 'app key'} · {credential.status} · added {formatDate(credential.created_at)}</small></div>
                      <Pill tone={statusTone(credential.status)}>{titleCase(credential.status)}</Pill>
                      {credential.status === 'active' ? <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { resetModal(); setRevokeTarget({ ...credential, providerName: provider.display_name }); }}>Revoke</button> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      <h2 className="admin-section-title">Customer assignments</h2>
      <div className="admin-card">
        {assignLoading && assignments.length === 0 ? <PageSpinner label="Loading assignments…" /> : assignments.length === 0 ? (
          <EmptyState icon="workflow" title="No customer assignments yet">Assign an enabled provider, active credential and default model to an organisation. Assigning an organisation again replaces its previous routing, including any fallback.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead><tr><th>Organisation</th><th>Primary routing</th><th>Models</th><th>Fallback</th><th>Allowance</th><th>Limits</th><th>Status</th><th /></tr></thead>
              <tbody>
                {assignments.map((assignment) => (
                  <tr key={assignment.id}>
                    <td><b>{assignment.organization?.name || 'Unknown organisation'}</b><small className="cell-sub">updated {relativeTime(assignment.updated_at)}</small></td>
                    <td><b>{assignment.provider?.display_name || assignment.provider?.code || 'Provider'}</b><small className="cell-sub">credential: {assignment.credential?.label || assignment.credential_id}{assignment.provider && assignment.provider.enabled === false ? ' · provider disabled' : ''}</small></td>
                    <td><code className="inline-code">{assignment.model}</code>{(assignment.allowed_models || []).length > 1 ? <small className="cell-sub">allowed: {assignment.allowed_models.join(', ')}</small> : null}</td>
                    <td>{assignment.fallbackProvider ? <><b>{assignment.fallbackProvider.display_name || assignment.fallbackProvider.code}</b><small className="cell-sub">{assignment.fallback_model ? <code className="inline-code">{assignment.fallback_model}</code> : 'provider default'} · {assignment.fallbackCredential?.label || 'credential'}</small></> : assignment.fallback_model ? <code className="inline-code">{assignment.fallback_model}</code> : <span className="muted">—</span>}</td>
                    <td>{compactNumber(assignment.monthly_token_limit)} tokens<small className="cell-sub">budget {money(assignment.monthly_budget_minor, 'USD')}</small></td>
                    <td>{assignment.rate_limit_per_minute ? `${assignment.rate_limit_per_minute} req/min` : <span className="muted">Provider default</span>}</td>
                    <td><Pill tone={assignment.enabled ? 'green' : 'neutral'}>{assignment.enabled ? 'Enabled' : 'Disabled'}</Pill></td>
                    <td className="cell-actions"><button type="button" className="btn btn-secondary btn-sm" onClick={() => openAssign(assignment)}><Icon name="edit" size={14} /> Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => { setPage(next); loadAssignments(next); }} busy={assignLoading} />
      </div>

      <Modal open={providerOpen} onClose={() => { if (!busy) setProviderOpen(false); }} title={editing ? `Edit ${editingProvider.display_name}` : 'Add an API provider'} subtitle={editing ? 'Provider code is immutable. Secrets are added separately as encrypted credentials.' : 'Provider metadata only — no secret is entered here.'} size="lg" dismissible={!busy}>
        <form onSubmit={submitProvider} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="form-row">
            <div>
              <Field label="Provider code" required hint="Lowercase identifier: openai, openrouter, anthropic, gemini, groq, ollama or a custom code."><input type="text" value={providerDraft.code} onChange={(event) => setProviderDraft((c) => ({ ...c, code: event.target.value }))} placeholder="openrouter" maxLength={64} disabled={editing} aria-invalid={Boolean(fieldErrors.code)} /></Field>
              <FormError>{fieldErrors.code}</FormError>
            </div>
            <div>
              <Field label="Display name" required><input type="text" value={providerDraft.display_name} onChange={(event) => setProviderDraft((c) => ({ ...c, display_name: event.target.value }))} placeholder="OpenRouter" maxLength={120} aria-invalid={Boolean(fieldErrors.display_name)} /></Field>
              <FormError>{fieldErrors.display_name}</FormError>
            </div>
          </div>
          <Field label="API endpoint (base URL)" required hint="Must be HTTPS. HTTP is allowed only for a local Ollama endpoint (code “ollama”)."><input type="url" value={providerDraft.base_url} onChange={(event) => setProviderDraft((c) => ({ ...c, base_url: event.target.value }))} placeholder="https://openrouter.ai/api/v1" maxLength={2048} aria-invalid={Boolean(fieldErrors.base_url)} /></Field>
          <FormError>{fieldErrors.base_url}</FormError>
          <div className="form-row">
            <div>
              <Field label="Default model" hint="Used for routing defaults and as a suggested model when assigning customers."><input type="text" value={providerDraft.default_model} onChange={(event) => setProviderDraft((c) => ({ ...c, default_model: event.target.value }))} placeholder="openai/gpt-4o-mini" maxLength={160} aria-invalid={Boolean(fieldErrors.default_model)} /></Field>
              <FormError>{fieldErrors.default_model}</FormError>
            </div>
            <div>
              <Field label="Fallback model" hint="Tried if the customer's assigned primary model fails on this provider."><input type="text" value={providerDraft.fallback_model} onChange={(event) => setProviderDraft((c) => ({ ...c, fallback_model: event.target.value }))} placeholder="openai/gpt-4o-mini" maxLength={160} aria-invalid={Boolean(fieldErrors.fallback_model)} /></Field>
              <FormError>{fieldErrors.fallback_model}</FormError>
            </div>
          </div>
          <Field label="Supported models" hint="Optional comma-separated allow-list of model IDs. Leave empty to allow any model ID on this provider."><input type="text" value={providerDraft.supported_models} onChange={(event) => setProviderDraft((c) => ({ ...c, supported_models: event.target.value }))} placeholder="openai/gpt-4o-mini, anthropic/claude-3.5-haiku" aria-invalid={Boolean(fieldErrors.supported_models)} /></Field>
          <FormError>{fieldErrors.supported_models}</FormError>
          <div className="form-row">
            <div>
              <Field label="Rate limit (requests / minute)" hint="Provider-level ceiling for all customers. Defaults to 60."><input type="number" min="1" max="10000" value={providerDraft.rate_limit_per_minute} onChange={(event) => setProviderDraft((c) => ({ ...c, rate_limit_per_minute: event.target.value }))} aria-invalid={Boolean(fieldErrors.rate_limit_per_minute)} /></Field>
              <FormError>{fieldErrors.rate_limit_per_minute}</FormError>
            </div>
            <div>
              <Field label="Monthly spending cap (USD)" hint="0 or empty means no cap. Gateway rejects requests once provider spend reaches the cap."><input type="number" min="0" step="0.01" value={providerDraft.monthly_spending_cap} onChange={(event) => setProviderDraft((c) => ({ ...c, monthly_spending_cap: event.target.value }))} placeholder="0.00" aria-invalid={Boolean(fieldErrors.monthly_spending_cap_minor) || Boolean(fieldErrors.monthly_spending_cap)} /></Field>
              <FormError>{fieldErrors.monthly_spending_cap_minor || fieldErrors.monthly_spending_cap}</FormError>
            </div>
          </div>
          <Field label="Monthly token quota" hint="Provider-wide monthly token ceiling across all customers. 0 means no cap."><input type="number" min="0" value={providerDraft.monthly_token_quota} onChange={(event) => setProviderDraft((c) => ({ ...c, monthly_token_quota: event.target.value }))} aria-invalid={Boolean(fieldErrors.monthly_token_quota)} /></Field>
          <FormError>{fieldErrors.monthly_token_quota}</FormError>
          <Field label="Privacy policy settings (JSON)" hint='Optional provider-specific privacy controls disclosed to customers, e.g. {"retention": "zero", "training": false, "region": "eu"}. Leave empty for none.'>
            <textarea rows={3} value={providerDraft.privacy_policy} onChange={(event) => setProviderDraft((c) => ({ ...c, privacy_policy: event.target.value }))} placeholder='{"retention": "zero", "training": false}' className="admin-code-input" spellCheck={false} aria-invalid={Boolean(fieldErrors.privacy_policy)} />
          </Field>
          <FormError>{fieldErrors.privacy_policy}</FormError>
          <label className="admin-check"><input type="checkbox" checked={providerDraft.enabled} onChange={(event) => setProviderDraft((c) => ({ ...c, enabled: event.target.checked }))} /><span><b>Enabled</b><small>Disabled providers cannot receive gateway traffic or be selected as a primary or fallback provider.</small></span></label>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setProviderOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save provider' : 'Add provider'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(credentialTarget)} onClose={() => { if (!busy) setCredentialTarget(null); }} title="Store an API credential" subtitle={credentialTarget ? `${credentialTarget.display_name} · ${credentialTarget.base_url}` : ''} size="md" dismissible={!busy}>
        <form onSubmit={submitCredential} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <Notice tone="warn">Paste the provider secret only in this field. It is encrypted before storage and cannot be viewed again. Never reuse your personal or root workspace key for customer traffic.</Notice>
          <Field label="Label" required hint="A human-friendly name for rotation, e.g. Production key · Dec 2026."><input type="text" value={credentialDraft.label} onChange={(event) => setCredentialDraft((c) => ({ ...c, label: event.target.value }))} placeholder="Production key · Dec 2026" maxLength={120} aria-invalid={Boolean(fieldErrors.label)} /></Field>
          <FormError>{fieldErrors.label}</FormError>
          <Field label="Secret" required hint="At least 12 characters. Stored encrypted; never shown again."><input type="password" value={credentialDraft.secret} onChange={(event) => setCredentialDraft((c) => ({ ...c, secret: event.target.value }))} placeholder="Paste provider API key" autoComplete="new-password" maxLength={8192} aria-invalid={Boolean(fieldErrors.secret)} /></Field>
          <FormError>{fieldErrors.secret}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setCredentialTarget(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || credentialDraft.secret.length < 12}>{busy ? 'Encrypting…' : 'Encrypt & store credential'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(revokeTarget)} onClose={() => { if (!busy) setRevokeTarget(null); }} title="Revoke this credential?" subtitle={revokeTarget ? `${revokeTarget.providerName} · ${revokeTarget.label}` : ''} size="sm" dismissible={!busy}>
        <form onSubmit={confirmRevoke} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Revoking is immediate. The credential is marked revoked, every customer assignment using it as primary is disabled, and fallback references to it are cleared. The encrypted ciphertext is retained for audit history and cannot be decrypted through the API.</span></div>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setRevokeTarget(null)} disabled={busy}>Keep credential</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? 'Revoking…' : 'Revoke credential'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={assignOpen} onClose={() => { if (!busy) setAssignOpen(false); }} title="Assign AI routing" subtitle="One routing assignment per customer organisation. Saving replaces the existing assignment for that organisation." size="lg" dismissible={!busy}>
        <form onSubmit={submitAssign} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="form-row">
            <div>
              <Field label="Customer organisation" required>
                <select value={assignDraft.organization_id} onChange={(event) => setAssignDraft((c) => ({ ...c, organization_id: event.target.value }))} aria-invalid={Boolean(fieldErrors.organization_id)}>
                  <option value="">Select an organisation…</option>
                  {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.organization_id}</FormError>
            </div>
            <div>
              <Field label="Primary provider" required hint="Only enabled providers can be assigned.">
                <select value={assignDraft.provider_id} onChange={(event) => chooseProvider(event.target.value)} aria-invalid={Boolean(fieldErrors.provider_id)}>
                  <option value="">Select a provider…</option>
                  {providers.map((provider) => <option key={provider.id} value={provider.id} disabled={!provider.enabled}>{provider.display_name}{!provider.enabled ? ' (disabled)' : ''}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.provider_id}</FormError>
            </div>
          </div>
          <div className="form-row">
            <div>
              <Field label="Primary credential" required hint={availableCredentials.length ? 'Only active credentials for the selected provider can be assigned.' : 'Add an active credential for the selected provider first.'}>
                <select value={assignDraft.credential_id} onChange={(event) => setAssignDraft((c) => ({ ...c, credential_id: event.target.value }))} aria-invalid={Boolean(fieldErrors.credential_id)}>
                  <option value="">Select a credential…</option>
                  {(selectedProvider?.credentials || []).map((credential) => <option key={credential.id} value={credential.id} disabled={credential.status !== 'active'}>{credential.label}{credential.status !== 'active' ? ` (${credential.status})` : ''}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.credential_id}</FormError>
            </div>
            <div>
              <Field label="Default model" required hint="Customer requests use this model unless another permitted model is chosen."><input type="text" value={assignDraft.model} onChange={(event) => setAssignDraft((c) => ({ ...c, model: event.target.value }))} placeholder="openai/gpt-4o-mini" maxLength={160} aria-invalid={Boolean(fieldErrors.model)} list="provider-model-options" /></Field>
              <datalist id="provider-model-options">{(selectedProvider?.supported_models || []).map((model) => <option key={model} value={model} />)}</datalist>
              <FormError>{fieldErrors.model}</FormError>
            </div>
          </div>
          <div className="form-row">
            <div>
              <Field label="Allowed models" hint="Optional comma-separated list of models this customer may use. Must include the default model. Leave empty to allow just the default and fallback models."><input type="text" value={assignDraft.allowed_models} onChange={(event) => setAssignDraft((c) => ({ ...c, allowed_models: event.target.value }))} placeholder="openai/gpt-4o-mini, openai/gpt-4o" aria-invalid={Boolean(fieldErrors.allowed_models)} /></Field>
              <FormError>{fieldErrors.allowed_models}</FormError>
            </div>
            <div>
              <Field label="Fallback model (same provider)" hint="Optional model tried on the same provider when the default model fails."><input type="text" value={assignDraft.fallback_model} onChange={(event) => setAssignDraft((c) => ({ ...c, fallback_model: event.target.value }))} placeholder="openai/gpt-4o-mini" maxLength={160} /></Field>
              <FormError>{fieldErrors.fallback_model}</FormError>
            </div>
          </div>
          <div className="form-row">
            <div>
              <Field label="Fallback provider" hint="Optional second provider tried when the primary provider fails. Must differ from the primary and be enabled.">
                <select value={assignDraft.fallback_provider_id} onChange={(event) => chooseFallbackProvider(event.target.value)} aria-invalid={Boolean(fieldErrors.fallback_provider_id)}>
                  <option value="">None</option>
                  {providers.filter((provider) => provider.id !== assignDraft.provider_id).map((provider) => <option key={provider.id} value={provider.id} disabled={!provider.enabled}>{provider.display_name}{!provider.enabled ? ' (disabled)' : ''}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.fallback_provider_id}</FormError>
            </div>
            <div>
              <Field label="Fallback credential" hint={assignDraft.fallback_provider_id ? (fallbackCredentials.length ? 'Active credentials for the fallback provider.' : 'Add an active credential for the fallback provider first.') : 'Select a fallback provider first.'}>
                <select value={assignDraft.fallback_credential_id} onChange={(event) => setAssignDraft((c) => ({ ...c, fallback_credential_id: event.target.value }))} disabled={!assignDraft.fallback_provider_id} aria-invalid={Boolean(fieldErrors.fallback_credential_id)}>
                  <option value="">{assignDraft.fallback_provider_id ? 'Select a credential…' : 'No fallback provider'}</option>
                  {(selectedFallback?.credentials || []).map((credential) => <option key={credential.id} value={credential.id} disabled={credential.status !== 'active'}>{credential.label}{credential.status !== 'active' ? ` (${credential.status})` : ''}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.fallback_credential_id}</FormError>
            </div>
          </div>
          <div className="form-row">
            <div>
              <Field label="Monthly token limit" required hint="0 means no AI tokens are permitted for this organisation."><input type="number" min="0" step="1" value={assignDraft.monthly_token_limit} onChange={(event) => setAssignDraft((c) => ({ ...c, monthly_token_limit: event.target.value }))} aria-invalid={Boolean(fieldErrors.monthly_token_limit)} /></Field>
              <FormError>{fieldErrors.monthly_token_limit}</FormError>
            </div>
            <div>
              <Field label="Monthly budget (USD)" required hint="Entered in dollars; stored as minor units. 0 means no budget is permitted."><input type="number" min="0" step="0.01" value={assignDraft.monthly_budget} onChange={(event) => setAssignDraft((c) => ({ ...c, monthly_budget: event.target.value }))} aria-invalid={Boolean(fieldErrors.monthly_budget_minor) || Boolean(fieldErrors.monthly_budget)} /></Field>
              <FormError>{fieldErrors.monthly_budget_minor || fieldErrors.monthly_budget}</FormError>
            </div>
          </div>
          <Field label="Rate limit (requests / minute)" hint="Optional customer-specific ceiling (1–10000). Leave empty to use the provider-level limit."><input type="number" min="1" max="10000" value={assignDraft.rate_limit_per_minute} onChange={(event) => setAssignDraft((c) => ({ ...c, rate_limit_per_minute: event.target.value }))} placeholder="Provider default" aria-invalid={Boolean(fieldErrors.rate_limit_per_minute)} /></Field>
          <FormError>{fieldErrors.rate_limit_per_minute}</FormError>
          <label className="admin-check"><input type="checkbox" checked={assignDraft.enabled} onChange={(event) => setAssignDraft((c) => ({ ...c, enabled: event.target.checked }))} /><span><b>Assignment enabled</b><small>Disabled assignments keep their settings but block gateway requests for this customer.</small></span></label>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setAssignOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !availableCredentials.length || (Boolean(assignDraft.fallback_provider_id) && !fallbackCredentials.length)}>{busy ? 'Saving…' : 'Save assignment'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
