'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { FEATURE_LABELS } from '../../lib/content';
import { compactNumber, money, titleCase } from '../../lib/format';
import { errorsFrom, FormError, statusTone, TabHeader } from './shared';

const ALL_FEATURES = Object.keys(FEATURE_LABELS);
const PLAN_STATUSES = ['active', 'draft', 'disabled', 'archived'];

function blankDraft() {
  return {
    code: '', name: '', description: '', max_users: '1', max_devices: '1', ai_monthly_tokens: '250000',
    campaign_limit: '5', offline_grace_hours: '24', trial_days: '14', published: true, status: 'active',
    prices: [
      { interval: 'month', currency: 'USD', amount: '29' },
      { interval: 'year', currency: 'USD', amount: '290' },
    ],
    entitlements: ALL_FEATURES.map((feature) => ({ feature, enabled: true, limits: '' })),
  };
}

function draftFromPlan(plan) {
  const prices = (plan.prices || []).filter((price) => price.active !== false).map((price) => ({
    interval: price.interval, currency: price.currency, amount: String(Number(price.amount_minor) / 100),
  }));
  const entitlements = (plan.entitlements || []).map((item) => ({
    feature: item.feature, enabled: Boolean(item.enabled),
    limits: item.limits && Object.keys(item.limits).length ? JSON.stringify(item.limits) : '',
  }));
  return {
    code: plan.code || '', name: plan.name || '', description: plan.description || '',
    max_users: String(plan.max_users ?? 1), max_devices: String(plan.max_devices ?? 1),
    ai_monthly_tokens: String(plan.ai_monthly_tokens ?? 0), campaign_limit: String(plan.campaign_limit ?? 0),
    offline_grace_hours: String(plan.offline_grace_hours ?? 24), trial_days: plan.trial_days === null || plan.trial_days === undefined ? '' : String(plan.trial_days),
    published: Boolean(plan.published), status: plan.status || 'active',
    prices: prices.length ? prices : [{ interval: 'month', currency: 'USD', amount: '0' }],
    entitlements,
  };
}

function PlanForm({ mode, initial, busy, error, fieldErrors, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial);
  const [localError, setLocalError] = useState('');
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const updatePrice = (index, field, value) => setForm((current) => ({ ...current, prices: current.prices.map((row, i) => (i === index ? { ...row, [field]: value } : row)) }));
  const updateEntitlement = (index, field, value) => setForm((current) => ({ ...current, entitlements: current.entitlements.map((row, i) => (i === index ? { ...row, [field]: value } : row)) }));

  function addPrice() { setForm((current) => ({ ...current, prices: [...current.prices, { interval: 'month', currency: 'USD', amount: '0' }] })); }
  function removePrice(index) { setForm((current) => ({ ...current, prices: current.prices.filter((_, i) => i !== index) })); }
  function addEntitlement() {
    const used = new Set(form.entitlements.map((item) => item.feature));
    const next = ALL_FEATURES.find((feature) => !used.has(feature)) || '';
    setForm((current) => ({ ...current, entitlements: [...current.entitlements, { feature: next, enabled: true, limits: '' }] }));
  }
  function removeEntitlement(index) { setForm((current) => ({ ...current, entitlements: current.entitlements.filter((_, i) => i !== index) })); }

  function submit(event) {
    event.preventDefault();
    setLocalError('');
    const prices = [];
    for (const price of form.prices) {
      const amount = Number(price.amount);
      if (!Number.isFinite(amount) || amount < 0) { setLocalError('Every price must be a valid non-negative amount.'); return; }
      prices.push({ interval: price.interval, currency: price.currency.trim().toUpperCase(), amount_minor: Math.round(amount * 100) });
    }
    const entitlements = [];
    for (const item of form.entitlements) {
      if (!item.feature.trim()) { setLocalError('Every entitlement row needs a feature code, or remove the empty row.'); return; }
      let limits = null;
      if (item.limits.trim()) {
        try {
          const parsed = JSON.parse(item.limits);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
          limits = parsed;
        } catch {
          setLocalError(`Limits for “${item.feature}” must be a JSON object, for example {"max": 10}, or left blank.`);
          return;
        }
      }
      entitlements.push({ feature: item.feature.trim(), enabled: Boolean(item.enabled), ...(limits ? { limits } : {}) });
    }
    onSubmit({
      code: form.code.trim(), name: form.name.trim(), description: form.description.trim() || null,
      max_users: Number(form.max_users), max_devices: Number(form.max_devices),
      ai_monthly_tokens: Number(form.ai_monthly_tokens), campaign_limit: Number(form.campaign_limit),
      offline_grace_hours: Number(form.offline_grace_hours),
      trial_days: form.trial_days === '' ? null : Number(form.trial_days),
      published: Boolean(form.published), status: form.status, prices, entitlements,
    });
  }

  return (
    <form onSubmit={submit} noValidate className="admin-form">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {localError ? <Notice tone="danger">{localError}</Notice> : null}
      <div className="form-row">
        <div>
          <Field label="Plan code" required hint="Lowercase identifier used by the API, e.g. team. Cannot be changed later.">
            <input type="text" value={form.code} onChange={(event) => update('code', event.target.value)} placeholder="team" maxLength={64} disabled={mode === 'edit'} aria-invalid={Boolean(fieldErrors.code)} />
          </Field>
          <FormError>{fieldErrors.code}</FormError>
        </div>
        <div>
          <Field label="Display name" required>
            <input type="text" value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Team" maxLength={120} aria-invalid={Boolean(fieldErrors.name)} />
          </Field>
          <FormError>{fieldErrors.name}</FormError>
        </div>
      </div>
      <Field label="Description" hint="Shown on the public pricing page and in the customer portal.">
        <textarea rows={2} value={form.description} onChange={(event) => update('description', event.target.value)} maxLength={3000} placeholder="Who this plan is for and what it includes." />
      </Field>
      <FormError>{fieldErrors.description}</FormError>

      <div className="form-row form-row-3">
        <div>
          <Field label="Max users" required><input type="number" min="1" max="10000" value={form.max_users} onChange={(event) => update('max_users', event.target.value)} /></Field>
          <FormError>{fieldErrors.max_users}</FormError>
        </div>
        <div>
          <Field label="Max devices" required><input type="number" min="1" max="10000" value={form.max_devices} onChange={(event) => update('max_devices', event.target.value)} /></Field>
          <FormError>{fieldErrors.max_devices}</FormError>
        </div>
        <div>
          <Field label="Active campaigns" required><input type="number" min="0" value={form.campaign_limit} onChange={(event) => update('campaign_limit', event.target.value)} /></Field>
          <FormError>{fieldErrors.campaign_limit}</FormError>
        </div>
      </div>
      <div className="form-row form-row-3">
        <div>
          <Field label="AI tokens / month" required><input type="number" min="0" value={form.ai_monthly_tokens} onChange={(event) => update('ai_monthly_tokens', event.target.value)} /></Field>
          <FormError>{fieldErrors.ai_monthly_tokens}</FormError>
        </div>
        <div>
          <Field label="Offline grace (hours)" required hint="0–720; also bounded by the global ceiling at runtime."><input type="number" min="0" max="720" value={form.offline_grace_hours} onChange={(event) => update('offline_grace_hours', event.target.value)} /></Field>
          <FormError>{fieldErrors.offline_grace_hours}</FormError>
        </div>
        <div>
          <Field label="Demo days" hint="Blank falls back to the global default (1–90)."><input type="number" min="1" max="90" value={form.trial_days} onChange={(event) => update('trial_days', event.target.value)} placeholder="Global default" /></Field>
          <FormError>{fieldErrors.trial_days}</FormError>
        </div>
      </div>
      <div className="form-row">
        <div>
          <Field label="Status" required>
            <select value={form.status} onChange={(event) => update('status', event.target.value)}>
              {PLAN_STATUSES.map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
            </select>
          </Field>
          <FormError>{fieldErrors.status}</FormError>
        </div>
        <div className="admin-check-wrap">
          <label className="admin-check">
            <input type="checkbox" checked={form.published} onChange={(event) => update('published', event.target.checked)} />
            <span><b>Published</b><small>Visible on the public pricing page when status is active.</small></span>
          </label>
        </div>
      </div>

      <div className="admin-subform">
        <div className="admin-subform-head"><div><h3>Prices</h3><p>Each save replaces the active price list. Enter amounts in major units (e.g. 29 for $29.00).</p></div><button type="button" className="btn btn-secondary btn-sm" onClick={addPrice}><Icon name="plus" size={14} /> Add price</button></div>
        {form.prices.length === 0 ? <p className="muted">No prices — use this for a demo-only plan.</p> : (
          <div className="admin-repeater">
            {form.prices.map((price, index) => (
              <div className="admin-repeater-row" key={`${index}-${price.interval}`}>
                <Field label="Interval"><select value={price.interval} onChange={(event) => updatePrice(index, 'interval', event.target.value)}><option value="month">Monthly</option><option value="year">Annual</option></select></Field>
                <Field label="Currency"><input type="text" value={price.currency} onChange={(event) => updatePrice(index, 'currency', event.target.value.toUpperCase().slice(0, 3))} maxLength={3} placeholder="USD" /></Field>
                <Field label="Amount"><input type="number" min="0" step="0.01" value={price.amount} onChange={(event) => updatePrice(index, 'amount', event.target.value)} /></Field>
                <button type="button" className="icon-btn admin-repeater-remove" onClick={() => removePrice(index)} aria-label="Remove price"><Icon name="close" size={16} /></button>
              </div>
            ))}
          </div>
        )}
        <FormError>{fieldErrors.prices}</FormError>
      </div>

      <div className="admin-subform">
        <div className="admin-subform-head"><div><h3>Feature entitlements</h3><p>Enabled features are returned by the public plans API. Limits are optional JSON metadata.</p></div><button type="button" className="btn btn-secondary btn-sm" onClick={addEntitlement}><Icon name="plus" size={14} /> Add feature</button></div>
        {form.entitlements.length === 0 ? <p className="muted">No feature entitlements.</p> : (
          <div className="admin-repeater">
            {form.entitlements.map((item, index) => (
              <div className="admin-repeater-row admin-repeater-entitlement" key={`${index}-${item.feature}`}>
                <Field label="Feature code">
                  <input type="text" list="scoutdesk-feature-codes" value={item.feature} onChange={(event) => updateEntitlement(index, 'feature', event.target.value)} placeholder="team_workspace" />
                </Field>
                <Field label="Limits (JSON, optional)"><input type="text" value={item.limits} onChange={(event) => updateEntitlement(index, 'limits', event.target.value)} placeholder='{"max": 10}' /></Field>
                <label className="admin-check admin-check-inline"><input type="checkbox" checked={item.enabled} onChange={(event) => updateEntitlement(index, 'enabled', event.target.checked)} /><span>Enabled</span></label>
                <button type="button" className="icon-btn admin-repeater-remove" onClick={() => removeEntitlement(index)} aria-label="Remove feature"><Icon name="close" size={16} /></button>
              </div>
            ))}
          </div>
        )}
        <datalist id="scoutdesk-feature-codes">{ALL_FEATURES.map((feature) => <option key={feature} value={feature}>{FEATURE_LABELS[feature]}</option>)}</datalist>
        <FormError>{fieldErrors.entitlements}</FormError>
      </div>

      <div className="admin-form-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving plan…' : mode === 'create' ? 'Create plan' : 'Save plan'} {busy ? null : <Icon name="check" size={16} />}</button>
      </div>
    </form>
  );
}

export default function PlansTab({ notify, onUnauthorized, refreshShared }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest('/admin/plans');
      setPlans(rowsOf(result));
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load the plan catalog.');
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => { load(); }, [load]);

  function openCreate() { setFormError(''); setFieldErrors({}); setModal({ mode: 'create', draft: blankDraft() }); }
  function openEdit(plan) { setFormError(''); setFieldErrors({}); setModal({ mode: 'edit', id: plan.id, draft: draftFromPlan(plan), name: plan.name }); }

  async function submit(payload) {
    setBusy(true);
    setFormError('');
    setFieldErrors({});
    try {
      if (modal.mode === 'create') await apiRequest('/admin/plans', { method: 'POST', body: payload });
      else await apiRequest(`/admin/plans/${modal.id}`, { method: 'PUT', body: payload });
      setModal(null);
      notify('success', modal.mode === 'create' ? 'Plan created.' : 'Plan updated. Public pricing reflects the change immediately.');
      await load();
      refreshShared?.();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not save the plan.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Commercial catalog" title="Plans & prices" subtitle="Control monthly and annual prices, entitlements, demo days, offline grace and publication. The public pricing page reads this catalog live.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Icon name="plus" size={15} /> New plan</button>
      </TabHeader>

      <Notice tone="info">The launch catalog can be restored idempotently with <code>php artisan scoutdesk:catalog:seed --force</code>. Editing a plan here never changes existing licences until you edit those licences directly.</Notice>
      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={load}>Try again</button></Notice> : null}

      {loading && plans.length === 0 ? <div className="admin-card"><PageSpinner label="Loading plans…" /></div> : plans.length === 0 ? (
        <div className="admin-card"><EmptyState icon="card" title="No plans yet">Create a plan or run the catalog seed command to publish the launch catalog.</EmptyState></div>
      ) : (
        <div className="admin-plan-grid">
          {plans.map((plan) => {
            const prices = (plan.prices || []).filter((price) => price.active !== false);
            const enabledFeatures = (plan.entitlements || []).filter((item) => item.enabled);
            return (
              <div className={`admin-plan-card ${plan.code === 'trial' ? 'is-demo' : ''}`} key={plan.id}>
                <div className="admin-plan-head">
                  <div><span className="eyebrow">{plan.code}</span><h2>{plan.name}</h2></div>
                  <div className="admin-plan-pills">
                    <Pill tone={statusTone(plan.status)}>{titleCase(plan.status)}</Pill>
                    <Pill tone={plan.published ? 'green' : 'neutral'}>{plan.published ? 'Published' : 'Hidden'}</Pill>
                  </div>
                </div>
                <p className="admin-plan-desc">{plan.description || 'No description.'}</p>
                <div className="admin-plan-prices">
                  {prices.length === 0 ? <span className="muted">No prices (demo-only plan)</span> : prices.map((price) => (
                    <div key={price.id || `${price.interval}-${price.currency}`}><small>{titleCase(price.interval)}</small><b>{money(price.amount_minor, price.currency)}</b></div>
                  ))}
                </div>
                <dl className="admin-plan-limits">
                  <div><dt>Users</dt><dd>{plan.max_users}</dd></div>
                  <div><dt>Devices</dt><dd>{plan.max_devices}</dd></div>
                  <div><dt>AI tokens / mo</dt><dd>{compactNumber(plan.ai_monthly_tokens)}</dd></div>
                  <div><dt>Campaigns</dt><dd>{plan.campaign_limit}</dd></div>
                  <div><dt>Offline grace</dt><dd>{plan.offline_grace_hours} h</dd></div>
                  <div><dt>Demo days</dt><dd>{plan.trial_days ?? 'Global'}</dd></div>
                </dl>
                <div className="admin-plan-features">
                  {enabledFeatures.length === 0 ? <span className="muted">No enabled features</span> : enabledFeatures.map((item) => <span className="pill pill-indigo" key={item.feature}>{FEATURE_LABELS[item.feature] || item.feature}</span>)}
                </div>
                <div className="admin-plan-foot">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(plan)}><Icon name="edit" size={14} /> Edit plan</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={Boolean(modal)} onClose={() => { if (!busy) setModal(null); }} title={modal?.mode === 'create' ? 'Create a plan' : `Edit ${modal?.name || 'plan'}`} subtitle="Changes are audited and take effect on the public catalog immediately." size="xl" dismissible={!busy}>
        {modal ? <PlanForm mode={modal.mode} initial={modal.draft} busy={busy} error={formError} fieldErrors={fieldErrors} onSubmit={submit} onCancel={() => setModal(null)} /> : null}
      </Modal>
    </div>
  );
}
