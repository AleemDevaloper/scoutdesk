'use client';

import { useState } from 'react';
import Link from '@/Link.jsx';
import { Icon } from '../icons';
import { CopyButton, EmptyState, Notice, Pill, PageSpinner } from '../ui';
import { API_BASE, apiRequest } from '../../lib/api';
import { formatBytes, formatDate, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';

const API_ORIGIN = (() => { try { return new URL(API_BASE).origin; } catch { return ''; } })();

function tokenDownloadUrl(data) {
  if (data?.token) return `${API_ORIGIN}/api/v1/downloads/${data.token}`;
  return data?.url || '';
}

export default function DownloadsSection({ orgId, onUnauthorized, flash }) {
  const releasesRes = usePortalResource(() => apiRequest('/portal/downloads', { organizationId: orgId }), [orgId], onUnauthorized);
  const releases = releasesRes.data?.data || [];
  const [busyId, setBusyId] = useState('');
  const [tokenInfo, setTokenInfo] = useState(null);

  async function download(release) {
    setBusyId(release.id);
    try {
      const result = await apiRequest(`/portal/downloads/${release.id}/token`, { method: 'POST', organizationId: orgId, body: {} });
      const data = result?.data || {};
      const url = tokenDownloadUrl(data);
      setTokenInfo({ release, url, expires_at: data.expires_at });
      if (url) {
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.rel = 'noopener';
        anchor.download = release.file_name || `Scoutdesk-${release.version}-Setup.exe`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        flash('success', `Download started. This single-use link expires ${data.expires_at ? formatDate(data.expires_at, { time: true }) : 'in 15 minutes'}.`);
      }
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      flash('danger', err.message || 'Could not authorise this download.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Downloads"
        title="Approved Scoutdesk installers."
        subtitle="Downloads are tied to your customer account. Each click issues a short-lived, single-use link to the privately stored installer for the latest approved release."
        onRefresh={() => releasesRes.reload()}
        busy={releasesRes.loading}
      >
        <Link href="/download" className="btn btn-secondary btn-sm"><Icon name="external" size={15} /> Public download page</Link>
      </SectionHeader>

      <SectionError message={releasesRes.error} onRetry={() => releasesRes.reload()} />

      {tokenInfo ? (
        <Notice tone="success">
          <b>Download link ready for {tokenInfo.release.file_name}.</b> If your browser did not start the download, <a href={tokenInfo.url} className="text-link" rel="noopener">open the download link</a>. It expires at {tokenInfo.expires_at ? formatDate(tokenInfo.expires_at, { time: true }) : 'the end of the window'} and is recorded in your security audit log.
        </Notice>
      ) : null}

      {releasesRes.loading && releases.length === 0 ? <div className="dash-card"><PageSpinner label="Loading approved releases…" /></div> : releases.length === 0 ? (
        <div className="dash-card">
          <EmptyState icon="download" title="No approved installer has been published yet">Once Scoutdesk releases an approved Windows build, it appears here with its version, size, release date and SHA-256 checksum. You can still read the <Link href="/download" className="text-link">public download page</Link>.</EmptyState>
        </div>
      ) : (
        <div className="portal-release-list">
          {releases.map((release, index) => (
            <article key={release.id} className="dash-card portal-release">
              <div className="portal-release-head">
                <div>
                  <div className="portal-release-tags">
                    <Pill tone={release.channel === 'beta' ? 'amber' : 'indigo'}>{titleCase(release.channel)} channel</Pill>
                    {index === 0 ? <Pill tone="green">Latest</Pill> : null}
                    {release.mandatory ? <Pill tone="red">Mandatory update</Pill> : null}
                    <Pill tone={release.signature_status === 'valid' ? 'green' : release.signature_status === 'invalid' || release.signature_status === 'unsigned' ? 'red' : 'neutral'}>
                      {release.signature_status === 'valid' ? 'Publisher-signed' : release.signature_status === 'unsigned' ? 'Unsigned' : release.signature_status === 'invalid' ? 'Invalid signature' : 'Signature not checked'}
                    </Pill>
                  </div>
                  <h2>Scoutdesk {release.version} for Windows x64</h2>
                  <p>{release.title || `Scoutdesk ${release.version}`}</p>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => download(release)} disabled={busyId === release.id}>
                  <Icon name="download" size={16} /> {busyId === release.id ? 'Authorising…' : 'Download installer'}
                </button>
              </div>

              <dl className="portal-release-meta">
                <div><dt>File name</dt><dd><code className="inline-code">{release.file_name}</code></dd></div>
                <div><dt>Size</dt><dd>{formatBytes(release.file_size)}</dd></div>
                <div><dt>Release date</dt><dd>{release.published_at ? formatDate(release.published_at, { time: true }) : '—'}</dd></div>
                <div><dt>Minimum supported version</dt><dd>{release.minimum_version || '—'}</dd></div>
                <div className="portal-release-hash"><dt>SHA-256</dt><dd><code className="inline-code">{release.sha256}</code> <CopyButton value={release.sha256} label="Copy" compact /></dd></div>
              </dl>

              {release.release_notes ? (
                <div className="portal-release-notes">
                  <h3>Release notes</h3>
                  <p>{release.release_notes}</p>
                </div>
              ) : null}

              <div className="portal-release-foot">
                <span className="fine"><Icon name="info" size={14} /> Link expires 15 minutes after issue. Verify the SHA-256 of the downloaded file before running it.</span>
                <CopyButton value={`Get-FileHash .\\${release.file_name} -Algorithm SHA256`} label="Copy PowerShell check" compact />
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="shield" size={18} /> Verify before you install</h2></div>
        <p className="dash-lead">Open PowerShell in your Downloads folder and compare the hash with the SHA-256 shown above. The installer should also be publisher-signed once a code-signing certificate is configured — the signature badge on each release tells you honestly whether it is signed.</p>
        <Notice tone="info">The Scoutdesk desktop updater only installs packages listed in a signed update manifest with a matching checksum and, in production, a pinned publisher certificate thumbprint. It never downloads and runs an arbitrary URL.</Notice>
      </div>
    </section>
  );
}
