'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { formatDate, initials, titleCase } from '../../lib/format';
import { errorsFrom, FormError, Pagination, statusTone, TabHeader } from './shared';

const emptyForm = { name: '', email: '', password: '', password_confirmation: '', organization_id: '', role: 'owner', status: 'active' };

export default function CustomerUsersTab({ notify, onUnauthorized, orgs = [] }) {
  const [rows, setRows] = useState([]);
  const [organizations, setOrganizations] = useState(orgs);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, lastPage: 1, total: 0 });
  const [target, setTarget] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async (term = query, targetPage = page) => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (term) params.set('q', term);
      params.set('page', String(targetPage));
      const [usersRes, orgsRes] = await Promise.all([
        apiRequest(`/admin/customer-users${params.size ? `?${params}` : ''}`),
        organizations.length ? Promise.resolve(null) : apiRequest('/admin/organizations'),
      ]);
      const list = rowsOf(usersRes);
      setRows(list);
      setMeta({ page: usersRes.current_page || targetPage, lastPage: usersRes.last_page || 1, total: usersRes.total ?? list.length });
      if (orgsRes) setOrganizations(rowsOf(orgsRes));
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load customer accounts.');
    } finally { setLoading(false); }
  }, [query, page, organizations.length, onUnauthorized]);

  useEffect(() => { load(query, page); }, [load, query, page]);

  function openCreate() {
    setTarget(null);
    setForm({ ...emptyForm, organization_id: organizations[0]?.id || '' });
    setFormError(''); setFieldErrors({});
    setDeleting(null);
    setTarget({ mode: 'create' });
  }

  function openEdit(user) {
    setForm({ name: user.name || '', email: user.email || '', password: '', password_confirmation: '', organization_id: '', role: 'owner', status: user.status || 'active' });
    setTarget({ mode: 'edit', user });
    setFormError(''); setFieldErrors({});
  }

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (!target) return;
    setBusy(true); setFormError(''); setFieldErrors({});
    const payload = { name: form.name.trim(), email: form.email.trim(), status: form.status };
    if (form.password) { payload.password = form.password; payload.password_confirmation = form.password_confirmation; }
    if (target.mode === 'create') Object.assign(payload, { organization_id: form.organization_id, role: form.role, password: form.password, password_confirmation: form.password_confirmation });
    try {
      if (target.mode === 'create') await apiRequest('/admin/customer-users', { method: 'POST', body: payload });
      else await apiRequest(`/admin/customer-users/${target.user.id}`, { method: 'PATCH', body: payload });
      const created = target.mode === 'create';
      setTarget(null);
      notify('success', created ? 'Customer account created and ready to sign in.' : 'Customer account updated. Changed passwords and suspended accounts have had their sessions revoked.');
      await load(query);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not save the customer account.');
      setFieldErrors(errorsFrom(err));
    } finally { setBusy(false); }
  }

  async function removeUser() {
    if (!deleting) return;
    setBusy(true); setFormError('');
    try {
      await apiRequest(`/admin/customer-users/${deleting.id}`, { method: 'DELETE' });
      setDeleting(null);
      notify('success', 'Customer account deleted and its sessions revoked.');
      await load(query);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not delete the customer account.');
    } finally { setBusy(false); }
  }

  return (
    <div className="admin-tab">
      <TabHeader eyebrow="Governance" title="Customer user accounts" subtitle="Only Super Admin can provision portal access, assign organization membership, change passwords, suspend access or delete accounts.">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(query)} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Icon name="plus" size={15} /> Create user</button>
      </TabHeader>

      <form className="admin-search" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <div className="admin-search-input"><Icon name="search" size={17} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or email" aria-label="Search customer users" /></div>
        <button type="submit" className="btn btn-primary btn-sm">Search</button>
        {query ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSearch(''); setQuery(''); setPage(1); }}>Clear</button> : null}
      </form>
      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(query)}>Try again</button></Notice> : null}
      <div className="admin-card">
        {loading && rows.length === 0 ? <PageSpinner label="Loading customer accounts…" /> : rows.length === 0 ? (
          <EmptyState icon="users" title={query ? 'No users match that search' : 'No customer users yet'}>Create a customer user here and assign the account to an organization.</EmptyState>
        ) : (
          <div className="table-scroll"><table className="data-table admin-table">
            <thead><tr><th>User</th><th>Organization</th><th>Status</th><th>Created</th><th /></tr></thead>
            <tbody>{rows.map((user) => (
              <tr key={user.id}>
                <td><div className="admin-person"><span className="member-avatar">{initials(user.name)}</span><div><b>{user.name}</b><small className="cell-sub">{user.email}</small></div></div></td>
                <td>{(user.memberships || []).length ? user.memberships.map((membership) => <div key={membership.id}><b>{membership.organization?.name || 'Organization'}</b><small className="cell-sub">{titleCase(membership.role)} · {titleCase(membership.status)}</small></div>) : <span className="muted">No membership</span>}</td>
                <td><Pill tone={statusTone(user.status)}>{titleCase(user.status)}</Pill></td>
                <td>{formatDate(user.created_at)}</td>
                <td className="cell-actions"><button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(user)}><Icon name="edit" size={14} /> Edit</button> <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { setDeleting(user); setFormError(''); }}><Icon name="x" size={14} /> Delete</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pagination page={meta.page} lastPage={meta.lastPage} total={meta.total} onPage={setPage} busy={loading} />
      </div>

      <Modal open={Boolean(target)} onClose={() => { if (!busy) setTarget(null); }} title={target?.mode === 'create' ? 'Create customer user' : 'Edit customer user'} subtitle={target?.mode === 'edit' ? target.user.email : 'The user can sign in as soon as the account is created.'} dismissible={!busy} footer={<><button type="button" className="btn btn-secondary" onClick={() => setTarget(null)} disabled={busy}>Cancel</button><button type="submit" form="customer-user-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : target?.mode === 'create' ? 'Create user' : 'Save changes'}</button></>}>
        <form id="customer-user-form" onSubmit={submit} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <Field label="Full name" required><input value={form.name} onChange={(event) => update('name', event.target.value)} autoComplete="name" maxLength={160} aria-invalid={Boolean(fieldErrors.name)} /></Field><FormError>{fieldErrors.name}</FormError>
          <Field label="Email address" required><input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} autoComplete="email" maxLength={254} aria-invalid={Boolean(fieldErrors.email)} /></Field><FormError>{fieldErrors.email}</FormError>
          {target?.mode === 'create' ? <>
            <Field label="Organization" required><select value={form.organization_id} onChange={(event) => update('organization_id', event.target.value)} aria-invalid={Boolean(fieldErrors.organization_id)}><option value="">Choose an organization</option>{organizations.filter((org) => org.status === 'active').map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></Field><FormError>{fieldErrors.organization_id}</FormError>
            <Field label="Organization role" required><select value={form.role} onChange={(event) => update('role', event.target.value)}><option value="owner">Owner</option><option value="admin">Admin</option><option value="member">Member</option></select></Field>
          </> : <Field label="Account status" required><select value={form.status} onChange={(event) => update('status', event.target.value)}><option value="active">Active</option><option value="suspended">Suspended</option></select></Field>}
          <Field label={target?.mode === 'create' ? 'Initial password' : 'New password'} required={target?.mode === 'create'} hint={target?.mode === 'edit' ? 'Leave both password fields empty to keep the current password. Minimum 12 characters.' : 'Minimum 12 characters. The password is not shown again after saving.'}><input type="password" value={form.password} onChange={(event) => update('password', event.target.value)} autoComplete="new-password" minLength={12} aria-invalid={Boolean(fieldErrors.password)} /></Field><FormError>{fieldErrors.password}</FormError>
          <Field label="Confirm password" required={target?.mode === 'create' || Boolean(form.password)}><input type="password" value={form.password_confirmation} onChange={(event) => update('password_confirmation', event.target.value)} autoComplete="new-password" aria-invalid={Boolean(fieldErrors.password_confirmation)} /></Field><FormError>{fieldErrors.password_confirmation}</FormError>
        </form>
      </Modal>

      <Modal open={Boolean(deleting)} onClose={() => { if (!busy) setDeleting(null); }} title="Delete customer user?" subtitle={deleting?.email || ''} size="sm" dismissible={!busy} footer={<><button type="button" className="btn btn-secondary" onClick={() => setDeleting(null)} disabled={busy}>Cancel</button><button type="button" className="btn btn-danger" onClick={removeUser} disabled={busy}>{busy ? 'Deleting…' : 'Delete user'}</button></>}>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <p>This permanently removes the user’s organization memberships and revokes active sessions. A sole organization owner must be replaced before deletion.</p>
      </Modal>
    </div>
  );
}
