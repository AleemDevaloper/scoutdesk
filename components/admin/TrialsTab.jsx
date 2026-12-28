'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, KeyReveal, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { compactNumber, daysLeft, formatDate, titleCase } from '../../lib/format';
import { errorsFrom, FormError, intOrNull, Pagination, planOptionLabel, statusTone, TabHeader } from './shared';

const EMPTY_GRANT = { organization_id: '', plan_id: '', trial_days: '', max_devices: '', max_users: '', ai_monthly_tokens: '', reason: '' };

export default function TrialsTab({ notify, onUnauthorized, orgs, plans, refreshShared }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantDraft, setGrantDraft] = useState(EMPTY_GRANT);
  const [extendTarget, setExtendTarget] = useState(null);
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [days, setDays] = useState('14');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [issuedKey, setIssuedKey] = useState(null);

  const load = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest(`/admin/trials?page=${targetPage}`);
      setRows(rowsOf(result));
      setMeta({ page: result.current_page || targetPage, lastPage: result.last_page || 1, total: result.total ?? rowsOf(result).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load trials.');
    } finally {
      setLoading(false);
    }
  }, [page, onUnauthorized]);

  useEffect(() => { load(page); }, [load, page]);

  function openGrant() {
    const demoPlan = plans.find((plan) => plan.code === 'trial') || plans[0];
    setGrantDraft({ ...EMPTY_GRANT, plan_id: demoPlan?.id || '' });
    setFormError('');
    setFieldErrors({});
    setGrantOpen(true);
  }

  async function submitGrant(event) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    setFieldErrors({});
    try {
      const result = await apiRequest('/admin/trials', {
        method: 'POST',
        body: {
          organization_id: grantDraft.organization_id, plan_id: grantDraft.plan_id,
          trial_days: intOrNull(grantDraft.trial_days), max_devices: intOrNull(grantDraft.max_devices),
          max_users: intOrNull(grantDraft.max_users), ai_monthly_tokens: intOrNull(grantDraft.ai_monthly_tokens),
          reason: grantDraft.reason.trim(),
        },
      });
      setGrantOpen(false);
      setIssuedKey(result.license_key);
      notify('success', 'Guided demo granted. Copy the one-time licence key from the dialog.');
      await load(1);
      setPage(1);
      refreshShared?.();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not grant the demo.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  function openExtend(trial) {
    setExtendTarget(trial); setDays('14'); setReason(''); setFormError(''); setFieldErrors({});
  }
  function openSuspend(trial) {
    setSuspendTarget(trial); setReason(''); setFormError(''); setFieldErrors({});
  }

  async function submitExtend(event) {
    event.preventDefault();
    if (!extendTarget) return;
    setBusy(true); setFormError(''); setFieldErrors({});
    try {
      await apiRequest(`/admin/trials/${extendTarget.id}/extend`, { method: 'POST', body: { days: Number(days), reason: reason.trim() } });
      setExtendTarget(null);
      notify('success', 'Demo extended and any matching trialing licence expiry was updated.');
      await load(page);
      refreshShared?.();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not extend the demo.');
      setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  async function submitSuspend(event) {
    event.preventDefault();
    if (!suspendTarget) return;
    setBusy(true); setFormError(''); setFieldErrors({});
    try {
      await apiRequest(`/admin/trials/${suspendTarget.id}/suspend`, { method: 'POST', body: { reason: reason.trim() } });
      setSuspendTarget(null);
      notify('success', 'Demo suspended. Matching trialing licences were suspended too.');
      await load(page);
      refreshShared?.();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not suspend the demo.');
      setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  const updateGrant = (field, value) => setGrantDraft((current) => ({ ...current, [field]: value }));

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Guided demos" title="Trials" subtitle="Grant, extend or suspend time-boxed demos. Duration precedence: per-trial override → plan demo days → global default (clamped 1–90 days). One demo per organisation.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={openGrant}><Icon name="plus" size={15} /> Grant demo</button>
      </TabHeader>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page)}>Try again</button></Notice> : null}

      <div className="admin-card">
        {loading && rows.length === 0 ? <PageSpinner label="Loading trials…" /> : rows.length === 0 ? (
          <EmptyState icon="sparkles" title="No demos granted yet">Customers can request their guided demo from the portal, or you can grant one directly to an organisation here.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead><tr><th>Organisation / plan</th><th>Status</th><th>Duration</th><th>Starts</th><th>Ends</th><th>Limits</th><th /></tr></thead>
              <tbody>
                {rows.map((trial) => {
                  const left = daysLeft(trial.ends_at);
                  return (
                    <tr key={trial.id}>
                      <td><b>{trial.organization?.name || 'Unknown organisation'}</b><small className="cell-sub">{trial.plan?.name || 'Plan'}</small></td>
                      <td><Pill tone={statusTone(trial.status)}>{titleCase(trial.status)}</Pill></td>
                      <td>{trial.trial_days} days<small className="cell-sub">{trial.status === 'active' ? (left > 0 ? `${left} day${left === 1 ? '' : 's'} left` : 'Ending today') : '—'}</small></td>
                      <td>{formatDate(trial.starts_at)}</td>
                      <td>{formatDate(trial.ends_at, { time: true })}</td>
                      <td className="cell-tight"><span>{trial.max_users} users · {trial.max_devices} devices</span><small className="cell-sub">{compactNumber(trial.ai_monthly_tokens)} AI tokens / mo</small></td>
                      <td className="cell-actions">
                        {trial.status === 'converted' ? <span className="muted">Converted</span> : (
                          <>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openExtend(trial)}><Icon name="clock" size={14} /> Extend</button>
                            {trial.status !== 'suspended' ? <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => openSuspend(trial)}><Icon name="pause" size={14} /> Suspend</button> : null}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
      </div>

      <Modal open={grantOpen} onClose={() => { if (!busy) setGrantOpen(false); }} title="Grant a guided demo" subtitle="Creates an active trial and a trialing licence, and returns a one-time licence key." size="lg" dismissible={!busy}>
        <form onSubmit={submitGrant} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="form-row">
            <div>
              <Field label="Customer organisation" required>
                <select value={grantDraft.organization_id} onChange={(event) => updateGrant('organization_id', event.target.value)} aria-invalid={Boolean(fieldErrors.organization_id)}>
                  <option value="">Select an organisation…</option>
                  {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}{org.status !== 'active' ? ' (suspended)' : ''}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.organization_id}</FormError>
            </div>
            <div>
              <Field label="Plan" required hint="The demo plan is designed for guided demos; any active plan can be used.">
                <select value={grantDraft.plan_id} onChange={(event) => updateGrant('plan_id', event.target.value)} aria-invalid={Boolean(fieldErrors.plan_id)}>
                  <option value="">Select a plan…</option>
                  {plans.map((plan) => <option key={plan.id} value={plan.id}>{planOptionLabel(plan)}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.plan_id}</FormError>
            </div>
          </div>
          <div className="form-row form-row-3">
            <div>
              <Field label="Demo days" hint="Blank uses the plan/global default. 1–90."><input type="number" min="1" max="90" value={grantDraft.trial_days} onChange={(event) => updateGrant('trial_days', event.target.value)} placeholder="Plan or global default" /></Field>
              <FormError>{fieldErrors.trial_days}</FormError>
            </div>
            <div>
              <Field label="Max users" hint="Blank uses the plan default."><input type="number" min="1" value={grantDraft.max_users} onChange={(event) => updateGrant('max_users', event.target.value)} placeholder="Plan default" /></Field>
              <FormError>{fieldErrors.max_users}</FormError>
            </div>
            <div>
              <Field label="Max devices" hint="Blank uses the plan default."><input type="number" min="1" value={grantDraft.max_devices} onChange={(event) => updateGrant('max_devices', event.target.value)} placeholder="Plan default" /></Field>
              <FormError>{fieldErrors.max_devices}</FormError>
            </div>
          </div>
          <Field label="AI tokens / month" hint="Blank uses the plan default."><input type="number" min="0" value={grantDraft.ai_monthly_tokens} onChange={(event) => updateGrant('ai_monthly_tokens', event.target.value)} placeholder="Plan default" /></Field>
          <FormError>{fieldErrors.ai_monthly_tokens}</FormError>
          <Field label="Reason" required hint="Recorded in the audit log (at least 8 characters)."><textarea rows={2} value={grantDraft.reason} onChange={(event) => updateGrant('reason', event.target.value)} placeholder="e.g. Sales call — agreed a 21-day pilot with the team" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setGrantOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Granting demo…' : 'Grant demo'} {busy ? null : <Icon name="sparkles" size={16} />}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(extendTarget)} onClose={() => { if (!busy) setExtendTarget(null); }}
        title="Extend this demo?" subtitle={extendTarget ? `${extendTarget.organization?.name || 'Organisation'} · currently ends ${formatDate(extendTarget.ends_at, { time: true })}` : ''}
        size="sm" dismissible={!busy}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setExtendTarget(null)} disabled={busy}>Cancel</button><button type="submit" form="trial-extend-form" className="btn btn-primary" disabled={busy}>{busy ? 'Extending…' : 'Extend demo'}</button></>}
      >
        <form id="trial-extend-form" onSubmit={submitExtend} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-info"><Icon name="info" size={18} /><span>Days are added to the current end date if it is still in the future, otherwise to now. A matching trialing or suspended licence is reactivated to <b>trialing</b> with the new expiry. Converted trials cannot be extended.</span></div>
          <Field label="Days to add" required hint="1–90 days."><input type="number" min="1" max="90" value={days} onChange={(event) => setDays(event.target.value)} aria-invalid={Boolean(fieldErrors.days)} /></Field>
          <FormError>{fieldErrors.days}</FormError>
          <Field label="Reason" required hint="At least 8 characters."><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Customer asked for one more week to finish onboarding" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
          <FormError>{fieldErrors.reason}</FormError>
        </form>
      </Modal>

      <Modal
        open={Boolean(suspendTarget)} onClose={() => { if (!busy) setSuspendTarget(null); }}
        title="Suspend this demo?" subtitle={suspendTarget ? suspendTarget.organization?.name || 'Organisation' : ''}
        size="sm" dismissible={!busy}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setSuspendTarget(null)} disabled={busy}>Keep active</button><button type="submit" form="trial-suspend-form" className="btn btn-danger" disabled={busy}>{busy ? 'Suspending…' : 'Suspend demo'}</button></>}
      >
        <form id="trial-suspend-form" onSubmit={submitSuspend} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>The trial and any matching trialing licence become suspended immediately. You can reactivate the trial later with <b>Extend</b>.</span></div>
          <Field label="Reason" required hint="At least 8 characters."><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Requested pause while the customer reviews the pilot" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
          <FormError>{fieldErrors.reason}</FormError>
        </form>
      </Modal>

      <KeyReveal open={Boolean(issuedKey)} licenseKey={issuedKey || ''} title="Demo licence key granted" note="Share the one-time key with the organisation. It is stored only as a hash and cannot be displayed again." onClose={() => setIssuedKey(null)} />
    </div>
  );
}
