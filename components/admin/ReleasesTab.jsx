'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../icons';
import { CopyButton, EmptyState, Field, Modal, Notice, PageSpinner, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, relativeTime, titleCase } from '../../lib/format';
import { errorsFrom, FormError, statusTone, TabHeader } from './shared';

const SEMVER = /^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/;
const EMPTY_FORM = { version: '', channel: 'stable', title: '', mandatory: false, minimum_version: '', release_notes: '' };

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
}

function signatureLabel(status) {
  switch (status) {
    case 'valid': return { label: 'Publisher-signed', tone: 'green' };
    case 'invalid': return { label: 'Invalid signature', tone: 'red' };
    case 'unsigned': return { label: 'Unsigned', tone: 'red' };
    case 'not_checked': return { label: 'Not checked (policy off)', tone: 'amber' };
    default: return { label: titleCase(status || 'unknown'), tone: 'neutral' };
  }
}

export default function ReleasesTab({ notify, onUnauthorized, can }) {
  const canManage = can('releases.manage');
  const [releases, setReleases] = useState([]);
  const [limitBytes, setLimitBytes] = useState(600 * 1024 * 1024);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [channelFilter, setChannelFilter] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [installer, setInstaller] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ title: '', mandatory: false, minimum_version: '', release_notes: '' });
  const [approveTarget, setApproveTarget] = useState(null);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [rollbackTarget, setRollbackTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const query = channelFilter ? `?channel=${channelFilter}` : '';
      const result = await apiRequest(`/admin/releases${query}`);
      setReleases(result?.data || []);
      setLimitBytes(Number(result?.limit_bytes) || 600 * 1024 * 1024);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setError(err.message || 'Could not load software releases.');
    } finally {
      setLoading(false);
    }
  }, [channelFilter, onUnauthorized]);

  useEffect(() => { load(); }, [load]);

  function resetModal() { setFormError(''); setFieldErrors({}); setReason(''); }

  function openUpload() {
    resetModal();
    setForm(EMPTY_FORM);
    setInstaller(null);
    setFileInputKey((key) => key + 1);
    setUploadOpen(true);
  }

  function pickFile(file) {
    setFieldErrors((current) => ({ ...current, installer: undefined }));
    if (!file) { setInstaller(null); return; }
    if (!/\.exe$/i.test(file.name)) {
      setInstaller(null);
      setFieldErrors((current) => ({ ...current, installer: 'Upload the Windows installer (.exe) only.' }));
      return;
    }
    if (file.size > limitBytes) {
      setInstaller(null);
      setFieldErrors((current) => ({ ...current, installer: `File is ${formatBytes(file.size)}; the limit is ${formatBytes(limitBytes)}.` }));
      return;
    }
    setInstaller(file);
    setForm((current) => ({ ...current, version: current.version || (file.name.match(/(\d+\.\d+\.\d+)/) || [])[1] || '' }));
  }

  async function submitUpload(event) {
    event.preventDefault();
    resetModal();
    const errors = {};
    if (!installer) errors.installer = 'Choose the Windows x64 installer (.exe) to upload.';
    if (!SEMVER.test(form.version.trim())) errors.version = 'Use a semantic version such as 7.3.0 or 7.3.0-beta.1.';
    if (form.minimum_version.trim() && !SEMVER.test(form.minimum_version.trim())) errors.minimum_version = 'Use a semantic version such as 7.2.0, or leave empty.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const data = new FormData();
      data.append('installer', installer);
      data.append('version', form.version.trim());
      data.append('channel', form.channel);
      data.append('platform', 'windows-x64');
      if (form.title.trim()) data.append('title', form.title.trim());
      data.append('mandatory', form.mandatory ? '1' : '0');
      if (form.minimum_version.trim()) data.append('minimum_version', form.minimum_version.trim());
      if (form.release_notes.trim()) data.append('release_notes', form.release_notes.trim());
      const result = await apiRequest('/admin/releases', { method: 'POST', body: data });
      const release = result?.data;
      setUploadOpen(false);
      notify('success', `Release ${release?.version || form.version} uploaded as a draft. Review the checksum and signature, then approve it to publish.`);
      await load();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'The installer could not be uploaded.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  function openEdit(release) {
    resetModal();
    setEditTarget(release);
    setEditForm({
      title: release.title || '', mandatory: Boolean(release.mandatory),
      minimum_version: release.minimum_version || '', release_notes: release.release_notes || '',
    });
  }

  async function submitEdit(event) {
    event.preventDefault();
    resetModal();
    if (editForm.minimum_version.trim() && !SEMVER.test(editForm.minimum_version.trim())) {
      setFieldErrors({ minimum_version: 'Use a semantic version such as 7.2.0, or leave empty.' });
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/admin/releases/${editTarget.id}`, {
        method: 'PUT',
        body: {
          title: editForm.title.trim() || null, mandatory: Boolean(editForm.mandatory),
          minimum_version: editForm.minimum_version.trim() || null, release_notes: editForm.release_notes.trim() || null,
        },
      });
      setEditTarget(null);
      notify('success', `Release ${editTarget.version} updated.`);
      await load();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not update the release.');
      setFieldErrors(errorsFrom(err));
    } finally {
      setBusy(false);
    }
  }

  async function runAction(path, body, successMessage) {
    setBusy(true);
    resetModal();
    try {
      await apiRequest(path, { method: 'POST', body: body || {} });
      setApproveTarget(null); setRevokeTarget(null); setRollbackTarget(null);
      notify('success', successMessage);
      await load();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmApprove() {
    if (!approveTarget) return;
    const mandatory = Boolean(approveTarget.mandatory);
    await runAction(`/admin/releases/${approveTarget.id}/approve`, {},
      `Release ${approveTarget.version} approved and published on the ${approveTarget.channel} channel${mandatory ? ' as a mandatory update' : ''}. Customers can now download it.`);
  }

  async function confirmRevoke(event) {
    event.preventDefault();
    resetModal();
    if (reason.trim().length < 4) { setFieldErrors({ reason: 'Give a short reason (at least 4 characters).' }); return; }
    await runAction(`/admin/releases/${revokeTarget.id}/revoke`, { reason: reason.trim() }, `Release ${revokeTarget.version} revoked. Outstanding download links were invalidated.`);
  }

  async function confirmRollback(event) {
    event.preventDefault();
    resetModal();
    if (reason.trim().length < 4) { setFieldErrors({ reason: 'Give a short reason (at least 4 characters).' }); return; }
    await runAction(`/admin/releases/${rollbackTarget.id}/rollback`, { reason: reason.trim() }, `Channel ${rollbackTarget.channel} rolled back to ${rollbackTarget.version}. The previously current release was withdrawn.`);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    resetModal();
    try {
      await apiRequest(`/admin/releases/${deleteTarget.id}`, { method: 'DELETE', body: {} });
      setDeleteTarget(null);
      notify('success', `Release ${deleteTarget.version} deleted, including its stored installer.`);
      await load();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setFormError(err.message || 'Could not delete the release.');
    } finally {
      setBusy(false);
    }
  }

  const approvedByChannel = releases.filter((release) => release.status === 'approved').reduce((acc, release) => {
    acc[release.channel] = acc[release.channel] || release;
    return acc;
  }, {});

  return (
    <div className="admin-tab">
      <TabHeader
        eyebrow="Software distribution"
        title="Releases &amp; installer distribution"
        subtitle="Upload Windows x64 installers to private storage, verify their checksum and publisher signature, and approve them per channel. Approved releases are served through short-lived download links."
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}><Icon name="refresh" size={15} /> Refresh</button>
        {canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={openUpload}><Icon name="plus" size={15} /> Upload release</button> : null}
      </TabHeader>

      <Notice tone="info">
        Installers are stored privately (never in the public web root). Only the latest approved release per channel is shown on the public download page, and each customer download uses a single-use token that expires after 15 minutes. Every upload is checked for its SHA-256 and Authenticode publisher signature according to the release policy: <b>{approvedByChannel.stable ? `stable ${approvedByChannel.stable.version}` : 'no approved stable release yet'}</b>{approvedByChannel.beta ? ` · beta ${approvedByChannel.beta.version}` : ''}. Maximum upload size: {formatBytes(limitBytes)}.
      </Notice>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={load}>Try again</button></Notice> : null}

      <div className="admin-releases-filter">
        <div className="portal-term-toggle portal-term-toggle-sm">
          {[['', 'All channels'], ['stable', 'Stable'], ['beta', 'Beta']].map(([value, label]) => (
            <button key={label} type="button" className={channelFilter === value ? 'is-active' : ''} onClick={() => setChannelFilter(value)}>{label}</button>
          ))}
        </div>
      </div>

      {loading && releases.length === 0 ? <div className="admin-card"><PageSpinner label="Loading releases…" /></div> : releases.length === 0 ? (
        <div className="admin-card"><EmptyState icon="download" title="No releases uploaded yet">Upload the Windows x64 installer as a draft. Check the computed SHA-256 and publisher signature status, then approve it so the public download page and customer portal can serve it.</EmptyState></div>
      ) : (
        <div className="admin-release-list">
          {releases.map((release) => {
            const sig = signatureLabel(release.signature_status);
            const canApprove = ['draft', 'rolled_back'].includes(release.status);
            return (
              <article key={release.id} className="admin-card admin-release-card">
                <div className="admin-release-head">
                  <div>
                    <div className="admin-release-tags">
                      <Pill tone={release.channel === 'beta' ? 'amber' : 'indigo'}>{titleCase(release.channel)}</Pill>
                      <Pill tone={statusTone(release.status)}>{titleCase(release.status)}</Pill>
                      {release.mandatory ? <Pill tone="red">Mandatory update</Pill> : null}
                      <Pill tone={sig.tone}>{sig.label}</Pill>
                      {release.status === 'approved' && approvedByChannel[release.channel]?.id === release.id ? <Pill tone="green">Currently served</Pill> : null}
                    </div>
                    <h2>Scoutdesk {release.version} <small>{release.platform}</small></h2>
                    <p>{release.title || `Scoutdesk ${release.version}`}</p>
                  </div>
                  <div className="admin-release-actions">
                    {canManage && canApprove ? <button type="button" className="btn btn-primary btn-sm" onClick={() => { resetModal(); setApproveTarget(release); }}><Icon name="checkCircle" size={15} /> {release.status === 'rolled_back' ? 'Re-approve' : 'Approve & publish'}</button> : null}
                    {canManage && release.status === 'rolled_back' ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { resetModal(); setRollbackTarget({ ...release, previous: approvedByChannel[release.channel] }); }}><Icon name="refresh" size={15} /> Roll back to this</button> : null}
                    {canManage && ['draft', 'rolled_back'].includes(release.status) ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(release)}><Icon name="edit" size={15} /> Edit</button> : null}
                    {canManage && release.status === 'approved' ? <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { resetModal(); setRevokeTarget(release); }}><Icon name="x" size={15} /> Revoke</button> : null}
                    {canManage && release.status !== 'approved' ? <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => { resetModal(); setDeleteTarget(release); }}><Icon name="close" size={15} /> Delete</button> : null}
                  </div>
                </div>

                <dl className="portal-release-meta admin-release-meta">
                  <div><dt>Installers</dt><dd>{formatBytes(release.file_size)} · <code className="inline-code">{release.original_filename || `Scoutdesk-${release.version}-Setup.exe`}</code></dd></div>
                  <div><dt>Uploaded</dt><dd>{release.created_at ? formatDate(release.created_at, { time: true }) : '—'}{release.uploaded_by ? ` · by ${String(release.uploaded_by).slice(0, 8)}…` : ''}</dd></div>
                  <div><dt>Published</dt><dd>{release.published_at ? `${formatDate(release.published_at, { time: true })} (${relativeTime(release.published_at)})` : 'Not published yet'}</dd></div>
                  <div><dt>Minimum supported version</dt><dd>{release.minimum_version || '—'}</dd></div>
                  <div><dt>Mandatory update</dt><dd>{release.mandatory ? 'Yes — clients must update' : 'No — optional'}</dd></div>
                  <div><dt>Downloads</dt><dd>{release.download_count ?? 0}</dd></div>
                  <div><dt>Publisher subject</dt><dd>{release.publisher_subject || '—'}</dd></div>
                  <div><dt>Publisher thumbprint</dt><dd><code className="inline-code">{release.publisher_thumbprint || '—'}</code></dd></div>
                  <div className="portal-release-hash"><dt>SHA-256</dt><dd><code className="inline-code">{release.sha256}</code> <CopyButton value={release.sha256} label="Copy" compact /></dd></div>
                </dl>

                {release.revoke_reason ? <Notice tone="warn"><b>Revocation / rollback reason:</b> {release.revoke_reason}{release.revoked_at ? ` · ${formatDate(release.revoked_at, { time: true })}` : ''}</Notice> : null}
                {release.release_notes ? (
                  <div className="portal-release-notes"><h3>Release notes</h3><p>{release.release_notes}</p></div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <Modal open={uploadOpen} onClose={() => { if (!busy) setUploadOpen(false); }} title="Upload a Windows release" subtitle="Draft only — nothing is published until you approve it." size="lg" dismissible={!busy}>
        <form onSubmit={submitUpload} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <Notice tone="warn">Upload the installer produced by the signed build pipeline. Scoutdesk recomputes the SHA-256 server-side and inspects the Authenticode signature; if the release policy rejects unsigned or invalidly signed binaries, the upload is refused. The stored copy always has a private object key and is never exposed directly.</Notice>
          <Field label="Installer file (.exe)" required hint={`Windows x64 setup executable, up to ${formatBytes(limitBytes)}.`}>
            <input key={fileInputKey} type="file" accept=".exe,application/vnd.microsoft.portable-executable" onChange={(event) => pickFile(event.target.files?.[0] || null)} aria-invalid={Boolean(fieldErrors.installer)} />
          </Field>
          <FormError>{fieldErrors.installer}</FormError>
          {installer ? <p className="fine"><Icon name="hardDrive" size={14} /> {installer.name} · {formatBytes(installer.size)} selected. Upload time depends on file size.</p> : null}
          <div className="form-row">
            <div>
              <Field label="Version" required hint="Semantic version, e.g. 7.3.0 or 7.3.0-beta.1."><input type="text" value={form.version} onChange={(event) => setForm((c) => ({ ...c, version: event.target.value }))} placeholder="7.3.0" maxLength={40} aria-invalid={Boolean(fieldErrors.version)} /></Field>
              <FormError>{fieldErrors.version}</FormError>
            </div>
            <div>
              <Field label="Channel" required hint="Beta builds are opt-in; stable is offered to every customer.">
                <select value={form.channel} onChange={(event) => setForm((c) => ({ ...c, channel: event.target.value }))}>
                  <option value="stable">Stable</option>
                  <option value="beta">Beta</option>
                </select>
              </Field>
              <FormError>{fieldErrors.channel}</FormError>
            </div>
          </div>
          <Field label="Release title" hint="Optional, shown on the download page. Defaults to “Scoutdesk {version}”."><input type="text" value={form.title} onChange={(event) => setForm((c) => ({ ...c, title: event.target.value }))} placeholder="Scoutdesk 7.3.0 for Windows" maxLength={160} /></Field>
          <div className="form-row">
            <div>
              <Field label="Minimum supported version" hint="Clients older than this must update (leave empty for no floor)."><input type="text" value={form.minimum_version} onChange={(event) => setForm((c) => ({ ...c, minimum_version: event.target.value }))} placeholder="7.2.0" maxLength={40} aria-invalid={Boolean(fieldErrors.minimum_version)} /></Field>
              <FormError>{fieldErrors.minimum_version}</FormError>
            </div>
            <div>
              <Field label="Mandatory update">
                <label className="admin-check admin-check-inline"><input type="checkbox" checked={form.mandatory} onChange={(event) => setForm((c) => ({ ...c, mandatory: event.target.checked }))} /><span><b>Require this update</b><small>Older clients will be asked to install it before continuing.</small></span></label>
              </Field>
            </div>
          </div>
          <Field label="Release notes" hint="What changed in this build — shown on the download page and in the desktop updater."><textarea rows={5} value={form.release_notes} onChange={(event) => setForm((c) => ({ ...c, release_notes: event.target.value }))} placeholder="• New features&#10;• Fixes&#10;• Known limitations" maxLength={20000} /></Field>
          <FormError>{fieldErrors.release_notes}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setUploadOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !installer}>{busy ? 'Uploading & verifying…' : 'Upload as draft'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => { if (!busy) setEditTarget(null); }} title={editTarget ? `Edit release ${editTarget.version}` : 'Edit release'} subtitle="Version, channel, installer and checksum are immutable. Upload a new release to change the binary." size="md" dismissible={!busy}>
        <form onSubmit={submitEdit} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <Field label="Release title"><input type="text" value={editForm.title} onChange={(event) => setEditForm((c) => ({ ...c, title: event.target.value }))} maxLength={160} /></Field>
          <div className="form-row">
            <div>
              <Field label="Minimum supported version" hint="Cannot be newer than the release itself."><input type="text" value={editForm.minimum_version} onChange={(event) => setEditForm((c) => ({ ...c, minimum_version: event.target.value }))} placeholder="7.2.0" maxLength={40} aria-invalid={Boolean(fieldErrors.minimum_version)} /></Field>
              <FormError>{fieldErrors.minimum_version}</FormError>
            </div>
            <div>
              <Field label="Mandatory update">
                <label className="admin-check admin-check-inline"><input type="checkbox" checked={editForm.mandatory} onChange={(event) => setEditForm((c) => ({ ...c, mandatory: event.target.checked }))} /><span><b>Require this update</b><small>Applies to clients older than this version.</small></span></label>
              </Field>
            </div>
          </div>
          <Field label="Release notes"><textarea rows={6} value={editForm.release_notes} onChange={(event) => setEditForm((c) => ({ ...c, release_notes: event.target.value }))} maxLength={20000} /></Field>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(approveTarget)} onClose={() => { if (!busy) setApproveTarget(null); }} title={approveTarget ? `Publish Scoutdesk ${approveTarget.version}?` : 'Publish release'} subtitle={approveTarget ? `${titleCase(approveTarget.channel)} channel · ${approveTarget.platform}` : ''} size="md" dismissible={!busy}>
        {approveTarget ? (
          <div className="admin-form">
            {formError ? <Notice tone="danger">{formError}</Notice> : null}
            <Notice tone={approveTarget.signature_status === 'valid' ? 'success' : 'warn'}>
              {approveTarget.signature_status === 'valid' ? 'The installer carries a valid Authenticode publisher signature recorded at upload.' : 'The installer is not confirmed as publisher-signed (' + signatureLabel(approveTarget.signature_status).label + '). Production releases should be signed before approval.'}
            </Notice>
            <p>Approving publishes this build as the latest release for the <b>{approveTarget.channel}</b> channel and makes it available through the public download page and the customer portal. Existing approved builds on the same channel remain in history but stop being served as “latest”.</p>
            <dl className="dash-dl">
              <div><dt>Version</dt><dd>{approveTarget.version}</dd></div>
              <div><dt>Channels</dt><dd>{titleCase(approveTarget.channel)}</dd></div>
              <div><dt>Mandatory update</dt><dd>{approveTarget.mandatory ? 'Yes' : 'No'}</dd></div>
              <div><dt>Minimum supported</dt><dd>{approveTarget.minimum_version || '—'}</dd></div>
              <div><dt>SHA-256</dt><dd><code className="inline-code">{approveTarget.sha256}</code></dd></div>
            </dl>
            <div className="admin-form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setApproveTarget(null)} disabled={busy}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={confirmApprove} disabled={busy}>{busy ? 'Publishing…' : 'Approve & publish'}</button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal open={Boolean(revokeTarget)} onClose={() => { if (!busy) setRevokeTarget(null); }} title={revokeTarget ? `Revoke Scoutdesk ${revokeTarget.version}?` : 'Revoke release'} subtitle="The build is withdrawn from distribution immediately." size="sm" dismissible={!busy}>
        <form onSubmit={confirmRevoke} noValidate className="admin-form">
          {formError ? <Notice tone="danger">{formError}</Notice> : null}
          <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Revoking stops new downloads and invalidates outstanding download links. A revoked release cannot be re-approved or rolled back — upload a new build instead. Customers who already installed it keep their local data.</span></div>
          <Field label="Reason" required hint="Recorded in the audit log."><textarea rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setFieldErrors({}); }} placeholder="e.g. Installer failed clean-machine validation" maxLength={255} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
          <FormError>{fieldErrors.reason}</FormError>
          <div className="admin-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setRevokeTarget(null)} disabled={busy}>Keep release</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? 'Revoking…' : 'Revoke release'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(rollbackTarget)} onClose={() => { if (!busy) setRollbackTarget(null); }} title={rollbackTarget ? `Roll back ${rollbackTarget.channel} to ${rollbackTarget.version}?` : 'Roll back channel'} subtitle="Restores a previously approved build and withdraws the currently served one." size="sm" dismissible={!busy}>
        {rollbackTarget ? (
          <form onSubmit={confirmRollback} noValidate className="admin-form">
            {formError ? <Notice tone="danger">{formError}</Notice> : null}
            <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Rolling back withdraws {rollbackTarget.previous ? <b>{rollbackTarget.previous.version}</b> : 'the currently served release'} on the {rollbackTarget.channel} channel and publishes <b>{rollbackTarget.version}</b> as latest again. Outstanding download links are invalidated. Clients on the withdrawn version are offered {rollbackTarget.version} as an update.</span></div>
            <Field label="Reason" required hint="Recorded in the audit log."><textarea rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setFieldErrors({}); }} placeholder="e.g. Regression reported in the field" maxLength={255} aria-invalid={Boolean(fieldErrors.reason)} /></Field>
            <FormError>{fieldErrors.reason}</FormError>
            <div className="admin-form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setRollbackTarget(null)} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Rolling back…' : 'Roll back channel'}</button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => { if (!busy) setDeleteTarget(null); }} title={deleteTarget ? `Delete release ${deleteTarget.version}?` : 'Delete release'} subtitle="This removes the draft and its privately stored installer." size="sm" dismissible={!busy} footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={busy}>{busy ? 'Deleting…' : 'Delete release'}</button>
        </>
      )}>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="notice notice-warn"><Icon name="alert" size={18} /><span>Deleting removes the stored installer file and release record permanently. Published releases cannot be deleted — revoke or roll them back first. The audit history is kept.</span></div>
      </Modal>
    </div>
  );
}
