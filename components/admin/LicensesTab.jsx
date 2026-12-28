'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, KeyReveal, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { compactNumber, formatDate, titleCase } from '../../lib/format';
import { errorsFrom, FormError, intOrNull, isoFromLocal, Pagination, planOptionLabel, statusTone, TabHeader, toLocalInput } from './shared';

const STATUSES = ['active', 'issued', 'trialing', 'suspended', 'revoked', 'expired'];

const EMPTY_CREATE = {
  organization_id: '', plan_id: '', status: 'issued', starts_at: '', expires_at: '',
  max_users: '', max_devices: '', ai_monthly_tokens: '', offline_grace_hours: '', reason: '',
};

function LicenseForm({ mode, initial, orgs, plans, graceMax, busy, error, fieldErrors, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial);
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const selectedPlan = plans.find((plan) => plan.id === form.plan_id);
  const planLimits = selectedPlan?.limits || {};

  function submit(event) {
    event.preventDefault();
    if (mode === 'create') {
      onSubmit({
        organization_id: form.organization_id,
        plan_id: form.plan_id,
        status: form.status,
        starts_at: isoFromLocal(form.starts_at),
        expires_at: isoFromLocal(form.expires_at),
        max_users: intOrNull(form.max_users),
        max_devices: intOrNull(form.max_devices),
        ai_monthly_tokens: intOrNull(form.ai_monthly_tokens),
        offline_grace_hours: intOrNull(form.offline_grace_hours),
        reason: form.reason.trim(),
      });
    } else {
      onSubmit({
        status: form.status,
        expires_at: isoFromLocal(form.expires_at),
        max_users: intOrNull(form.max_users),
        max_devices: intOrNull(form.max_devices),
        ai_monthly_tokens: intOrNull(form.ai_monthly_tokens),
        offline_grace_hours: intOrNull(form.offline_grace_hours),
        reason: form.reason.trim(),
      });
    }
  }

  return (
    <form onSubmit={submit} noValidate className="admin-form">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {mode === 'create' ? (
        <>
          <div className="form-row">
            <div>
              <Field label="Customer organisation" required>
                <select value={form.organization_id} onChange={(event) => update('organization_id', event.target.value)} aria-invalid={Boolean(fieldErrors.organization_id)}>
                  <option value="">Select an organisation…</option>
                  {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}{org.status !== 'active' ? ' (suspended)' : ''}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.organization_id}</FormError>
            </div>
            <div>
              <Field label="Plan" required>
                <select value={form.plan_id} onChange={(event) => update('plan_id', event.target.value)} aria-invalid={Boolean(fieldErrors.plan_id)}>
                  <option value="">Select a plan…</option>
                  {plans.map((plan) => <option key={plan.id} value={plan.id}>{planOptionLabel(plan)}</option>)}
                </select>
              </Field>
              <FormError>{fieldErrors.plan_id}</FormError>
            </div>
          </div>
          <div className="form-row">
            <div>
              <Field label="Initial status" required hint="Issued means the key exists but is not active until redeemed or activated.">
                <select value={form.status} onChange={(event) => update('status', event.target.value)}>
                  <option value="issued">Issued</option>
                  <option value="active">Active</option>
                </select>
              </Field>
              <FormError>{fieldErrors.status}</FormError>
            </div>
            <div>
              <Field label="Starts at" hint="Leave blank to start immediately.">
                <input type="datetime-local" value={form.starts_at} onChange={(event) => update('starts_at', event.target.value)} />
              </Field>
              <FormError>{fieldErrors.starts_at}</FormError>
            </div>
          </div>
        </>
      ) : null}

      <div className="form-row">
        <div>
          <Field label="Expires at" hint="Leave blank for no expiry.">
            <input type="datetime-local" value={form.expires_at} onChange={(event) => update('expires_at', event.target.value)} />
          </Field>
          <FormError>{fieldErrors.expires_at}</FormError>
        </div>
        {mode === 'edit' ? (
          <div>
            <Field label="Status" required>
              <select value={form.status} onChange={(event) => update('status', event.target.value)}>
                {['active', 'suspended', 'revoked', 'expired'].map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
              </select>
            </Field>
            <FormError>{fieldErrors.status}</FormError>
          </div>
        ) : (
          <div>
            <Field label="Offline grace override (hours)" hint={graceMax !== null ? `Blank uses the plan default. Global maximum: ${graceMax} hours.` : 'Blank uses the plan default. Bounded by the global maximum.'}>
              <input type="number" min="0" max={graceMax ?? 720} value={form.offline_grace_hours} onChange={(event) => update('offline_grace_hours', event.target.value)} placeholder={selectedPlan?.offline_grace_hours !== undefined ? `Plan default: ${selectedPlan.offline_grace_hours}` : 'Plan default'} />
            </Field>
            <FormError>{fieldErrors.offline_grace_hours}</FormError>
          </div>
        )}
      </div>

      {mode === 'edit' ? (
        <div className="form-row">
          <div>
            <Field label="Offline grace override (hours)" hint={graceMax !== null ? `Blank uses the plan default. Global maximum: ${graceMax} hours.` : 'Blank uses the plan default. Bounded by the global maximum.'}>
              <input type="number" min="0" max={graceMax ?? 720} value={form.offline_grace_hours} onChange={(event) => update('offline_grace_hours', event.target.value)} placeholder="Plan default" />
            </Field>
            <FormError>{fieldErrors.offline_grace_hours}</FormError>
          </div>
          <div className="admin-form-spacer" />
        </div>
      ) : null}

      <div className="form-row form-row-3">
        <div>
          <Field label="Max users" hint={mode === 'create' && planLimits.users !== undefined ? `Plan default: ${planLimits.users}` : undefined}>
            <input type="number" min="1" value={form.max_users} onChange={(event) => update('max_users', event.target.value)} placeholder={mode === 'create' && planLimits.users !== undefined ? String(planLimits.users) : 'Plan default'} />
          </Field>
          <FormError>{fieldErrors.max_users}</FormError>
        </div>
        <div>
          <Field label="Max devices" hint={mode === 'create' && planLimits.devices !== undefined ? `Plan default: ${planLimits.devices}` : undefined}>
            <input type="number" min="1" value={form.max_devices} onChange={(event) => update('max_devices', event.target.value)} placeholder={mode === 'create' && planLimits.devices !== undefined ? String(planLimits.devices) : 'Plan default'} />
          </Field>
          <FormError>{fieldErrors.max_devices}</FormError>
        </div>
        <div>
          <Field label="AI tokens / month" hint={mode === 'create' && planLimits.ai_monthly_tokens !== undefined ? `Plan default: ${compactNumber(planLimits.ai_monthly_tokens)}` : undefined}>
            <input type="number" min="0" value={form.ai_monthly_tokens} onChange={(event) => update('ai_monthly_tokens', event.target.value)} placeholder={mode === 'create' && planLimits.ai_monthly_tokens !== undefined ? String(planLimits.ai_monthly_tokens) : 'Plan default'} />
          </Field>
          <FormError>{fieldErrors.ai_monthly_tokens}</FormError>
        </div>
      </div>

      <Field label="Reason for this change" required hint="Recorded in the audit log (at least 8 characters).">
        <textarea rows={2} value={form.reason} onChange={(event) => update('reason', event.target.value)} placeholder="e.g. Manual payment verified — bank transfer reference INV-1042" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} />
      </Field>
      <FormError>{fieldErrors.reason}</FormError>

      <div className="admin-form-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : mode === 'create' ? 'Issue licence' : 'Save changes'} {busy ? null : <Icon name="check" size={16} />}</button>
      </div>
    </form>
  );
}

export default function LicensesTab({ notify, onUnauthorized, can, orgs, plans, refreshShared }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [issuedKey, setIssuedKey] = useState(null);
  const [graceMax, setGraceMax] = useState(null);

  const load = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(targetPage) });
      if (statusFilter) params.set('status', statusFilter);
      if (orgFilter) params.set('organization_id', orgFilter);
      const result = await apiRequest(`/admin/licenses?${params.toString()}`);
      setRows(rowsOf(result));
      setMeta({ page: result.current_page || targetPage, lastPage: result.last_page || 1, total: result.total ?? rowsOf(result).length });
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load licences.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, orgFilter, onUnauthorized]);

  useEffect(() => { load(page); }, [load, page]);

  useEffect(() => {
    if (!can('settings.manage')) return;
    apiRequest('/admin/settings').then((result) => setGraceMax(result?.data?.offline_grace_max_hours ?? null)).catch(() => {});
  }, [can]);

  function openCreate() {
    const firstPaid = plans.find((plan) => plan.code !== 'trial') || plans[0];
    setFormError('');
    setFieldErrors({});
    setCreateOpen(true);
    setEditTarget(null);
    setCreateDraft({ ...EMPTY_CREATE, plan_id: firstPaid?.id || '', organization_id: orgFilter || '' });
  }

  const [createDraft, setCreateDraft] = useState(EMPTY_CREATE);

  async function submitCreate(payload) {
    setBusy(true);
    setFormError('');
    setFieldErrors({});
    try {
      const result = await apiRequest('/admin/licenses', { method: 'POST', body: payload });
      setCreateOpen(false);
      setIssuedKey(result.license_key);
      notify('success', 'Licence issued. Copy the one-time key from the dialog.');
      await load(1);
      setPage(1);
      refreshShared?.();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not issue the licence.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(payload) {
    if (!editTarget) return;
    setBusy(true);
    setFormError('');
    setFieldErrors({});
    try {
      await apiRequest(`/admin/licenses/${editTarget.id}`, { method: 'PATCH', body: payload });
      setEditTarget(null);
      notify('success', 'Licence updated and the change was written to the audit log.');
      await load(page);
      refreshShared?.();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not update the licence.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  function openEdit(license) {
    setFormError('');
    setFieldErrors({});
    setCreateOpen(false);
    setEditTarget({
      ...license,
      draft: {
        status: ['active', 'suspended', 'revoked', 'expired'].includes(license.status) ? license.status : 'active',
        expires_at: toLocalInput(license.expires_at),
        max_users: license.max_users ?? '',
        max_devices: license.max_devices ?? '',
        ai_monthly_tokens: license.ai_monthly_tokens ?? '',
        offline_grace_hours: license.offline_grace_hours ?? '',
        reason: '',
      },
    });
  }

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Licensing" title="Licences" subtitle="Issue one-time licence keys, adjust limits and expiry, and suspend or revoke access. Every change requires a reason.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(page)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        {can('licenses.manage') ? <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Icon name="plus" size={15} /> Issue licence</button> : null}
      </TabHeader>

      <div className="admin-filters">
        <label className="admin-filter"><span>Status</span>
          <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            {STATUSES.map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
          </select>
        </label>
        <label className="admin-filter admin-filter-grow"><span>Organisation</span>
          <select value={orgFilter} onChange={(event) => { setOrgFilter(event.target.value); setPage(1); }}>
            <option value="">All organisations</option>
            {orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </label>
        {(statusFilter || orgFilter) ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setStatusFilter(''); setOrgFilter(''); setPage(1); }}>Clear filters</button> : null}
      </div>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(page)}>Try again</button></Notice> : null}

      <div className="admin-card">
        {loading && rows.length === 0 ? <PageSpinner label="Loading licences…" /> : rows.length === 0 ? (
          <EmptyState icon="key" title="No licences match these filters">Issue a licence for a customer organisation, or grant a guided demo from the Trials tab.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead>
                <tr><th>Organisation / plan</th><th>Status</th><th>Limits</th><th>Offline grace</th><th>Starts</th><th>Expires</th><th>Devices</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((license) => (
                  <tr key={license.id}>
                    <td><b>{license.organization?.name || 'Unknown organisation'}</b><small className="cell-sub">{license.plan?.name || 'Plan'}{license.subscription_id ? ' · subscription licence' : ' · standalone licence'}</small></td>
                    <td><Pill tone={statusTone(license.status)}>{titleCase(license.status)}</Pill></td>
                    <td className="cell-tight">
                      <span>{license.max_users} users · {license.max_devices} devices</span>
                      <small className="cell-sub">{compactNumber(license.ai_monthly_tokens)} AI tokens / month</small>
                    </td>
                    <td>{license.offline_grace_hours === null || license.offline_grace_hours === undefined ? <span className="muted">Plan default</span> : `${license.offline_grace_hours} h`}</td>
                    <td>{formatDate(license.starts_at)}</td>
                    <td>{license.expires_at ? formatDate(license.expires_at, { time: true }) : <span className="muted">No expiry</span>}</td>
                    <td>{license.active_devices_count ?? 0} / {license.max_devices}</td>
                    <td className="cell-actions">
                      {can('licenses.manage') ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(license)}><Icon name="edit" size={14} /> Edit</button> : <span className="muted">Read only</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={(next) => setPage(next)} busy={loading} />
      </div>

      <Modal open={createOpen} onClose={() => { if (!busy) setCreateOpen(false); }} title="Issue a licence" subtitle="A one-time licence key is generated and shown once." size="lg" dismissible={!busy}>
        <LicenseForm mode="create" initial={createDraft} orgs={orgs} plans={plans} graceMax={graceMax} busy={busy} error={formError} fieldErrors={fieldErrors} onSubmit={submitCreate} onCancel={() => setCreateOpen(false)} />
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => { if (!busy) setEditTarget(null); }} title="Edit licence" subtitle={editTarget ? `${editTarget.organization?.name || 'Organisation'} · ${editTarget.plan?.name || 'Plan'}` : ''} size="lg" dismissible={!busy}>
        {editTarget ? <LicenseForm mode="edit" initial={editTarget.draft} orgs={orgs} plans={plans} graceMax={graceMax} busy={busy} error={formError} fieldErrors={fieldErrors} onSubmit={submitEdit} onCancel={() => setEditTarget(null)} /> : null}
      </Modal>

      <KeyReveal open={Boolean(issuedKey)} licenseKey={issuedKey || ''} title="Licence key issued" note="Share this key only with the customer organisation. Desktop activation is still in development, so the customer should store it safely until the activation update ships." onClose={() => setIssuedKey(null)} />
    </div>
  );
}
