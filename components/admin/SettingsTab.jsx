'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { Field, Notice, PageSpinner } from '../ui';
import { apiRequest } from '../../lib/api';
import { errorsFrom, FormError, TabHeader } from './shared';

const FIELDS = [
  ['registration_enabled', 'Customer registration'],
  ['default_trial_days', 'Default demo duration (days)'],
  ['trial_plan_code', 'Demo plan code'],
  ['default_offline_grace_hours', 'Default offline grace (hours)'],
  ['offline_grace_max_hours', 'Maximum offline grace ceiling (hours)'],
  ['subscription_grace_days', 'Subscription grace period (days)'],
];

function toDraft(data) {
  return {
    registration_enabled: Boolean(data?.registration_enabled),
    default_trial_days: String(data?.default_trial_days ?? 14),
    trial_plan_code: data?.trial_plan_code || 'trial',
    default_offline_grace_hours: String(data?.default_offline_grace_hours ?? 24),
    offline_grace_max_hours: String(data?.offline_grace_max_hours ?? 168),
    subscription_grace_days: String(data?.subscription_grace_days ?? 7),
  };
}

export default function SettingsTab({ notify, onUnauthorized, plans }) {
  const [draft, setDraft] = useState(toDraft(null));
  const [saved, setSaved] = useState(null);
  const [bounds, setBounds] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await apiRequest('/admin/settings');
      setDraft(toDraft(result.data));
      setSaved(result.data);
      setBounds(result.bounds || {});
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load commercial settings.');
    } finally { setLoading(false); }
  }, [onUnauthorized]);

  useEffect(() => { load(); }, [load]);

  const update = (field, value) => { setDraft((current) => ({ ...current, [field]: value })); if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined })); };

  async function submit(event) {
    event.preventDefault();
    setSaving(true); setFormError(''); setFieldErrors({});
    try {
      const result = await apiRequest('/admin/settings', {
        method: 'PUT',
        body: {
          registration_enabled: Boolean(draft.registration_enabled),
          default_trial_days: Number(draft.default_trial_days),
          trial_plan_code: draft.trial_plan_code.trim(),
          default_offline_grace_hours: Number(draft.default_offline_grace_hours),
          offline_grace_max_hours: Number(draft.offline_grace_max_hours),
          subscription_grace_days: Number(draft.subscription_grace_days),
        },
      });
      setDraft(toDraft(result.data));
      setSaved(result.data);
      notify('success', result.message || 'Commercial settings saved.');
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not save the settings.');
      setFieldErrors(errorsFrom(err));
    } finally { setSaving(false); }
  }

  const dirty = saved ? FIELDS.some(([key]) => (key === 'registration_enabled' ? Boolean(saved[key]) !== Boolean(draft[key]) : String(saved[key] ?? '') !== String(draft[key] ?? ''))) : false;
  const maxGrace = Number(draft.offline_grace_max_hours) || 0;

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Commercial policy" title="Global settings" subtitle="These bounded settings override environment defaults and are re-validated whenever read or written, so a corrupt value cannot widen a security limit.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading || saving}><Icon name="refresh" size={15} /> Reload</button>
      </TabHeader>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={load}>Try again</button></Notice> : null}
      {loading && !saved ? <div className="admin-card"><PageSpinner label="Loading settings…" /></div> : (
        <form onSubmit={submit} noValidate className="admin-settings-grid">
          <div className="admin-card admin-form">
            <div className="admin-card-head"><h2><Icon name="settings" size={18} /> Access &amp; demo policy</h2>{dirty ? <span className="pill pill-amber">Unsaved changes</span> : <span className="pill pill-green">Saved</span>}</div>
            {formError ? <Notice tone="danger">{formError}</Notice> : null}
            <label className="admin-check admin-check-card">
              <input type="checkbox" checked={draft.registration_enabled} onChange={(event) => update('registration_enabled', event.target.checked)} />
              <span><b>Public customer registration enabled</b><small>When off, new organisations cannot register through the customer portal. Existing users can still sign in. Changes take effect immediately on the next registration request.</small></span>
            </label>
            <div className="form-row">
              <div>
                <Field label="Default demo duration (days)" required hint="Used when neither a per-trial override nor a plan demo length is set. 1–90 days.">
                  <input type="number" min={bounds.default_trial_days?.min ?? 1} max={bounds.default_trial_days?.max ?? 90} value={draft.default_trial_days} onChange={(event) => update('default_trial_days', event.target.value)} aria-invalid={Boolean(fieldErrors.default_trial_days)} />
                </Field>
                <FormError>{fieldErrors.default_trial_days}</FormError>
              </div>
              <div>
                <Field label="Demo plan code" required hint="Plan used for customer-requested guided demos.">
                  <input type="text" list="settings-plan-codes" value={draft.trial_plan_code} onChange={(event) => update('trial_plan_code', event.target.value)} placeholder="trial" maxLength={64} aria-invalid={Boolean(fieldErrors.trial_plan_code)} />
                  <datalist id="settings-plan-codes">{plans.map((plan) => <option key={plan.code} value={plan.code}>{plan.name}</option>)}</datalist>
                </Field>
                <FormError>{fieldErrors.trial_plan_code}</FormError>
              </div>
            </div>
            <div className="notice notice-info"><Icon name="info" size={18} /><span>Demo duration precedence: <b>per-trial override → plan demo days → global default</b>, always clamped to 1–90 days.</span></div>
          </div>

          <div className="admin-card admin-form">
            <div className="admin-card-head"><h2><Icon name="shield" size={18} /> Offline grace &amp; billing policy</h2></div>
            <div className="form-row">
              <div>
                <Field label="Default offline grace (hours)" required hint={`0–${bounds.offline_grace_hours?.max ?? 720} hours. Cannot exceed the global maximum below.`}>
                  <input type="number" min="0" max={bounds.offline_grace_hours?.max ?? 720} value={draft.default_offline_grace_hours} onChange={(event) => update('default_offline_grace_hours', event.target.value)} aria-invalid={Boolean(fieldErrors.default_offline_grace_hours)} />
                </Field>
                <FormError>{fieldErrors.default_offline_grace_hours}</FormError>
              </div>
              <div>
                <Field label="Maximum offline grace ceiling (hours)" required hint="Hard security ceiling. Per-licence and per-plan overrides are capped by this value.">
                  <input type="number" min="0" max={bounds.offline_grace_hours?.max ?? 720} value={draft.offline_grace_max_hours} onChange={(event) => update('offline_grace_max_hours', event.target.value)} aria-invalid={Boolean(fieldErrors.offline_grace_max_hours)} />
                </Field>
                <FormError>{fieldErrors.offline_grace_max_hours}</FormError>
              </div>
            </div>
            <div className="notice notice-warn"><Icon name={maxGrace < 0 ? 'alert' : 'info'} size={18} /><span>Effective grace is <code>min(global ceiling, licence override, plan override, default)</code>. Licences with an override above the ceiling are rejected; existing plan or licence overrides above a lowered ceiling are capped at runtime. Maximum: {maxGrace} hours.</span></div>
            <Field label="Subscription grace period (days)" required hint="Applied when a subscription enters grace_period. 0–30 days.">
              <input type="number" min={bounds.subscription_grace_days?.min ?? 0} max={bounds.subscription_grace_days?.max ?? 30} value={draft.subscription_grace_days} onChange={(event) => update('subscription_grace_days', event.target.value)} aria-invalid={Boolean(fieldErrors.subscription_grace_days)} />
            </Field>
            <FormError>{fieldErrors.subscription_grace_days}</FormError>
            <div className="notice notice-info"><Icon name="info" size={18} /><span>The desktop client-side enforcement of offline grace and signed leases is still in development. These settings govern the licensing API and plan output today.</span></div>
          </div>

          <div className="admin-settings-foot">
            <p><Icon name="shield" size={15} /> Every change is audited with before and after values. Bounds: demo {bounds.default_trial_days?.min ?? 1}–{bounds.default_trial_days?.max ?? 90} days · offline grace {bounds.offline_grace_hours?.min ?? 0}–{bounds.offline_grace_hours?.max ?? 720} hours · subscription grace {bounds.subscription_grace_days?.min ?? 0}–{bounds.subscription_grace_days?.max ?? 30} days.</p>
            <div>
              <button type="button" className="btn btn-secondary" onClick={() => { setDraft(toDraft(saved)); setFormError(''); setFieldErrors({}); }} disabled={!dirty || saving}>Discard changes</button>
              <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>{saving ? 'Saving settings…' : 'Save commercial settings'} {saving ? null : <Icon name="check" size={16} />}</button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
