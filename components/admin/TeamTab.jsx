'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { formatDate, initials, relativeTime, titleCase } from '../../lib/format';
import { errorsFrom, FormError, permissionLabel, statusTone, TabHeader } from './shared';

export default function TeamTab({ notify, onUnauthorized, me }) {
  const [roles, setRoles] = useState([]);
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [target, setTarget] = useState(null);
  const [roleCode, setRoleCode] = useState('');
  const [status, setStatus] = useState('active');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [rolesRes, teamRes] = await Promise.all([apiRequest('/admin/roles'), apiRequest('/admin/team')]);
      setRoles(rowsOf(rolesRes)); setTeam(rowsOf(teamRes));
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load administrators and roles.');
    } finally { setLoading(false); }
  }, [onUnauthorized]);

  useEffect(() => { load(); }, [load]);

  function openEdit(admin) {
    setTarget(admin); setRoleCode(admin.role?.code || ''); setStatus(admin.status || 'active'); setReason('');
    setFormError(''); setFieldErrors({});
  }

  async function submit(event) {
    event.preventDefault();
    if (!target) return;
    setBusy(true); setFormError(''); setFieldErrors({});
    try {
      const payload = { reason: reason.trim() };
      if (roleCode && roleCode !== target.role?.code) payload.role_code = roleCode;
      if (status !== target.status) payload.status = status;
      if (!payload.role_code && !payload.status) {
        setFormError('Choose a different role or status before saving.');
        setBusy(false);
        return;
      }
      await apiRequest(`/admin/team/${target.id}`, { method: 'PATCH', body: payload });
      setTarget(null);
      notify('success', 'Administrator access updated. If suspended, their sessions were revoked immediately.');
      await load();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not update administrator access.');
      setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  const isSelf = (admin) => admin.user?.id === me.user.id;

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Governance" title="Team & roles" subtitle="Review administrator roles and authorities, reassign roles and suspend access. New administrators are provisioned out-of-band with an artisan command so no credentials are ever stored in the web app.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
      </TabHeader>

      <Notice tone="info">To add an administrator, an existing verified user must first be granted a role from the server: <code>php artisan scoutdesk:admin:grant &lt;email&gt; &lt;role-code&gt;</code>. They then sign in at /superadmin with their email and password. You cannot change your own role or status from this console.</Notice>
      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={load}>Try again</button></Notice> : null}

      <h2 className="admin-section-title">Roles &amp; authorities</h2>
      {loading && roles.length === 0 ? <div className="admin-card"><PageSpinner label="Loading roles…" /></div> : (
        <div className="admin-role-grid">
          {roles.map((role) => (
            <div className="admin-role-def" key={role.id}>
              <div className="admin-role-def-head"><h3>{role.name}</h3><Pill tone={role.code === 'super_admin' ? 'indigo' : 'neutral'}>{role.code}</Pill></div>
              <ul>
                {(role.permissions || []).map((permission) => <li key={permission}><Icon name="check" size={13} /> <span>{permissionLabel(permission)}</span></li>)}
              </ul>
            </div>
          ))}
        </div>
      )}

      <h2 className="admin-section-title">Administrator accounts</h2>
      <div className="admin-card">
        {loading && team.length === 0 ? <PageSpinner label="Loading administrators…" /> : team.length === 0 ? (
          <EmptyState icon="shield" title="No administrators found">Grant an existing verified user an administrator role with the artisan command shown above.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead><tr><th>Administrator</th><th>Role</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
              <tbody>
                {team.map((admin) => (
                  <tr key={admin.id}>
                    <td>
                      <div className="admin-person"><span className="member-avatar">{initials(admin.user?.name)}</span><div><b>{admin.user?.name || 'Administrator'}{isSelf(admin) ? ' (you)' : ''}</b><small className="cell-sub">{admin.user?.email}</small></div></div>
                    </td>
                    <td><b>{admin.role?.name || 'No role'}</b><small className="cell-sub">{admin.role?.permissions?.includes('*') ? 'Wildcard · all authorities' : `${admin.role?.permissions?.length || 0} authorities`}</small></td>
                    <td><Pill tone={statusTone(admin.status)}>{titleCase(admin.status)}</Pill></td>
                    <td>{admin.last_login_at ? <span title={formatDate(admin.last_login_at, { time: true })}>{relativeTime(admin.last_login_at)}</span> : <span className="muted">Never</span>}</td>
                    <td className="cell-actions">
                      {isSelf(admin) ? <span className="muted">Self-protected</span> : <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(admin)}><Icon name="edit" size={14} /> Manage access</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(target)} onClose={() => { if (!busy) setTarget(null); }}
        title="Manage administrator access" subtitle={target ? `${target.user?.name || 'Administrator'} · ${target.user?.email || ''}` : ''}
        size="md" dismissible={!busy}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setTarget(null)} disabled={busy}>Cancel</button><button type="submit" form="admin-access-form" className={`btn ${status === 'suspended' ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>{busy ? 'Saving…' : 'Save access changes'}</button></>}
      >
        <form id="admin-access-form" onSubmit={submit} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <Field label="Role" required hint="Changing the role takes effect on the administrator’s next API request; their authorities are read from the database each time.">
            <select value={roleCode} onChange={(event) => setRoleCode(event.target.value)} aria-invalid={Boolean(fieldErrors.role_code)}>
              {roles.map((role) => <option key={role.code} value={role.code}>{role.name}</option>)}
            </select>
          </Field>
          <FormError>{fieldErrors.role_code}</FormError>
          <Field label="Status" required hint="Suspending an administrator immediately revokes their access tokens and auth sessions.">
            <select value={status} onChange={(event) => setStatus(event.target.value)} aria-invalid={Boolean(fieldErrors.status)}>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </Field>
          <FormError>{fieldErrors.status}</FormError>
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Administrator accounts have powerful commercial authority. Record a clear reason — it is stored in the audit log with the before and after values.</span></div>
          <Field label="Reason" required hint="At least 8 characters."><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Moved from Support Admin to Finance Admin at user's request" maxLength={500} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
          <FormError>{fieldErrors.reason}</FormError>
        </form>
      </Modal>
    </div>
  );
}
