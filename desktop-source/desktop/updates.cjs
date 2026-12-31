// Publisher-signed update channel. Only a signed manifest for a compatible, newer release
// may authorize a download; every package is checksum-verified and, in production, checked
// against the pinned Windows Authenticode publisher certificate before it is offered.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { spawnSync } = require('node:child_process');

const MAX_PACKAGE_BYTES = 600 * 1024 * 1024;
const PLATFORM = 'win32-x64';
const CHANNELS = ['stable', 'beta'];
const EXTENDED_FIELDS = ['channel', 'mandatory', 'minimum_supported_version', 'min_supported_version', 'release_notes', 'platform', 'published_at'];

const versionNumber = (value) => (/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(String(value || ''))
  ? String(value).split('.').reduce((total, part) => total * 1000 + Number(part), 0)
  : 0);

function compareVersions(a, b) {
  const left = versionNumber(a);
  const right = versionNumber(b);
  return left === right ? 0 : left > right ? 1 : -1;
}

function normaliseNotes(value) {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean).join('\n').slice(0, 8000);
  return typeof value === 'string' ? value.slice(0, 8000) : '';
}

/** Legacy manifests signed "version\nurl\nsha256". Extended fields are covered by a v2 payload. */
function signedPayload(manifest) {
  const extended = EXTENDED_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(manifest, field));
  if (!extended) return [manifest.version, manifest.url, manifest.sha256].join('\n');
  const notesHash = crypto.createHash('sha256').update(normaliseNotes(manifest.release_notes), 'utf8').digest('hex');
  return [
    'scoutdesk-update-v2',
    manifest.version,
    manifest.channel || 'stable',
    manifest.url,
    manifest.sha256,
    manifest.mandatory ? '1' : '0',
    manifest.minimum_supported_version || manifest.min_supported_version || '',
    manifest.platform || PLATFORM,
    notesHash,
  ].join('\n');
}

function verifySignature(payload, signature, publicKey) {
  if (typeof signature !== 'string' || !signature) return false;
  const data = Buffer.from(payload, 'utf8');
  const sig = Buffer.from(signature, 'base64');
  const key = publicKey && typeof publicKey === 'object' && publicKey.type === 'public' ? publicKey : publicKey;
  for (const algorithm of [null, 'RSA-SHA256']) {
    try {
      if (crypto.verify(algorithm, data, key, sig)) return true;
    } catch { /* Try the next supported key type. */ }
  }
  return false;
}

/**
 * Validates a release manifest before any network download is attempted.
 * Backwards compatible with the original signed {version,url,sha256,signature} manifest.
 */
function validate(manifest, publicKey, currentVersion, origin, options = {}) {
  const m = manifest && typeof manifest === 'object' ? manifest : {};
  if (typeof m.version !== 'string' || compareVersions(m.version, currentVersion) <= 0 || versionNumber(m.version) === 0) {
    throw new Error('Invalid release version.');
  }
  if (typeof m.url !== 'string' || !/^https:\/\//.test(m.url) || new URL(m.url).origin !== origin) {
    throw new Error('Invalid release URL.');
  }
  if (typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.sha256)) {
    throw new Error('Invalid release checksum.');
  }
  const channel = m.channel === undefined ? 'stable' : String(m.channel);
  if (!CHANNELS.includes(channel)) throw new Error('Unknown release channel.');
  const selectedChannel = CHANNELS.includes(options.channel) ? options.channel : 'stable';
  if (channel === 'beta' && selectedChannel !== 'beta') {
    throw new Error('Beta releases are only available on the beta channel.');
  }
  const platform = m.platform === undefined ? PLATFORM : String(m.platform);
  if (platform !== (options.platform || PLATFORM)) throw new Error('Release is not compatible with this platform.');
  const minimum = m.minimum_supported_version ?? m.min_supported_version ?? null;
  if (minimum !== null && versionNumber(minimum) === 0) throw new Error('Invalid minimum supported version.');
  if (m.mandatory !== undefined && typeof m.mandatory !== 'boolean') throw new Error('Invalid mandatory flag.');
  if (m.release_notes !== undefined && typeof m.release_notes !== 'string' && !Array.isArray(m.release_notes)) {
    throw new Error('Invalid release notes.');
  }
  if (!verifySignature(signedPayload(m), m.signature, publicKey)) throw new Error('Signature rejected');
  return {
    version: m.version,
    channel,
    url: m.url,
    sha256: m.sha256,
    mandatory: m.mandatory === true,
    minimumSupportedVersion: minimum,
    releaseNotes: normaliseNotes(m.release_notes),
    platform,
    publishedAt: typeof m.published_at === 'string' ? m.published_at : null,
    signature: m.signature,
  };
}

function isMandatoryRelease(release, currentVersion) {
  return release.mandatory === true
    || (Boolean(release.minimumSupportedVersion) && compareVersions(currentVersion, release.minimumSupportedVersion) < 0);
}

async function downloadUpdate({ url, sha256, destination, fetchImpl = globalThis.fetch, onProgress = null, maxBytes = MAX_PACKAGE_BYTES, timeoutMs = 900000 }) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const part = `${destination}.part`;
  let response;
  try {
    response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new Error(`Update download failed: ${error.message}`);
  }
  if (!response.ok || !response.body) throw new Error('Download failed');
  const total = Number(response.headers.get('content-length')) || 0;
  if (total > maxBytes) throw new Error('Update too large');
  const hash = crypto.createHash('sha256');
  let size = 0;
  try {
    await pipeline(Readable.fromWeb(response.body), async function* (stream) {
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > maxBytes) throw new Error('Update too large');
        hash.update(chunk);
        if (typeof onProgress === 'function') {
          onProgress({ phase: 'downloading', received: size, total: total || null, percent: total ? Math.min(100, Math.round((size / total) * 100)) : null });
        }
        yield chunk;
      }
    }, fs.createWriteStream(part));
    if (hash.digest('hex') !== sha256) throw new Error('Checksum mismatch');
    fs.renameSync(part, destination);
    return { path: destination, size, sha256 };
  } catch (error) {
    fs.rmSync(part, { force: true });
    throw error;
  }
}

function runAuthenticode(filePath, runner = spawnSync) {
  const script = [
    '$s = Get-AuthenticodeSignature -LiteralPath $env:SD_UPDATE_FILE;',
    '$c = $s.SignerCertificate;',
    '@{ status = [string]$s.Status; subject = if ($c) { $c.Subject } else { $null };',
    'thumbprint = if ($c) { $c.Thumbprint } else { $null }; notAfter = if ($c) { $c.NotAfter.ToString("o") } else { $null } } | ConvertTo-Json -Compress',
  ].join(' ');
  const result = runner('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script,
  ], {
    env: { ...process.env, SD_UPDATE_FILE: filePath },
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60000,
  });
  if (result.error) throw new Error(`Authenticode check failed: ${result.error.message}`);
  if (result.status !== 0) throw new Error('Authenticode check failed.');
  try {
    return JSON.parse(String(result.stdout || '').trim());
  } catch {
    throw new Error('Authenticode check returned an unexpected response.');
  }
}

/**
 * Verifies the downloaded installer's checksum and Windows Authenticode signature.
 * Production updates require a pinned publisher certificate thumbprint.
 */
function verifyPackage(filePath, manifest, { publisherThumbprint = '', expectedSha256 = '', runner = spawnSync, allowUnsignedDev = false } = {}) {
  if (!fs.existsSync(filePath)) throw new Error('Downloaded installer is missing.');
  const sha256 = expectedSha256 || manifest.sha256;
  const hash = crypto.createHash('sha256');
  const handle = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let read;
    while ((read = fs.readSync(handle, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, read));
  } finally {
    fs.closeSync(handle);
  }
  if (hash.digest('hex') !== sha256) throw new Error('Package checksum mismatch.');
  if (allowUnsignedDev) return { sha256, authenticode: null, publisherVerified: false };
  if (process.platform !== 'win32') throw new Error('Windows Authenticode verification is required.');
  if (typeof publisherThumbprint !== 'string' || !/^[A-Fa-f0-9]{40}$/.test(publisherThumbprint)) {
    throw new Error('No publisher signing certificate thumbprint is pinned.');
  }
  const signature = runAuthenticode(filePath, runner);
  if (String(signature.status) !== 'Valid') throw new Error(`Installer is not publisher-signed (status: ${signature.status}).`);
  if (String(signature.thumbprint || '').toUpperCase() !== publisherThumbprint.toUpperCase()) {
    throw new Error('Installer signer does not match the pinned publisher certificate.');
  }
  return { sha256, authenticode: signature, publisherVerified: true };
}

async function checkForUpdate({
  feed,
  publicKey,
  publisherThumbprint = '',
  channel = 'stable',
  currentVersion,
  origin,
  platform = PLATFORM,
  fetchImpl = globalThis.fetch,
  onProgress = null,
  destinationDir,
  allowUnsignedDev = false,
}) {
  if (!/^https:\/\//.test(String(feed || ''))) throw new Error('HTTPS required');
  const expectedOrigin = origin || new URL(feed).origin;
  let response;
  try {
    response = await fetchImpl(feed, { redirect: 'error', signal: AbortSignal.timeout(18000) });
  } catch (error) {
    throw new Error(`Update feed unavailable: ${error.message}`);
  }
  if (!response.ok) throw new Error('No feed');
  let manifest;
  try {
    manifest = await response.json();
  } catch {
    throw new Error('Update feed is not valid JSON.');
  }
  const release = validate(manifest, publicKey, currentVersion, expectedOrigin, { channel, platform });
  const mandatory = isMandatoryRelease(release, currentVersion);
  const file = path.join(destinationDir, `Scoutdesk-Setup-${release.version}-${release.channel}.exe`);
  if (onProgress) onProgress({ phase: 'downloading', percent: 0, received: 0, total: null, version: release.version });
  const downloaded = await downloadUpdate({
    url: release.url,
    sha256: release.sha256,
    destination: file,
    fetchImpl,
    onProgress: (progress) => onProgress && onProgress({ ...progress, version: release.version }),
  });
  if (onProgress) onProgress({ phase: 'verifying', percent: 100, version: release.version });
  try {
    verifyPackage(file, release, { publisherThumbprint, allowUnsignedDev });
  } catch (error) {
    fs.rmSync(file, { force: true });
    throw error;
  }
  if (onProgress) onProgress({ phase: 'ready', percent: 100, version: release.version });
  return { manifest: release, file, size: downloaded.size, mandatory };
}

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function stateFile(home) {
  return path.join(home, 'updates-state.json');
}

/** Called at startup: promotes a successfully installed update and tracks repeated startup failures. */
function reconcileStartup(app, home, options = {}) {
  const state = readJson(stateFile(home), {}) || {};
  const version = app.getVersion();
  const updated = { ...state };
  if (state.pending && state.pending.version === version) {
    const previous = state.lastGood && state.lastGood.version ? state.lastGood : null;
    updated.lastGood = { ...state.pending, confirmedAt: new Date().toISOString() };
    updated.previous = previous && previous.version !== version ? previous : (state.previous || null);
    updated.pending = null;
  }
  const attemptsFile = path.join(home, 'startup-attempts.json');
  const attempts = readJson(attemptsFile, { version: null, count: 0 }) || { version: null, count: 0 };
  const count = attempts.version === version ? Number(attempts.count || 0) + 1 : 1;
  writeJson(attemptsFile, { version, count, at: new Date().toISOString() });
  writeJson(stateFile(home), updated);
  const resetAttempts = () => {
    try { writeJson(attemptsFile, { version, count: 0, at: new Date().toISOString() }); } catch { /* ignore */ }
  };
  setTimeout(resetAttempts, 60000).unref?.();
  return { state: updated, failedStarts: count, rollbackCandidate: count >= 3 ? (updated.lastGood || null) : null };
}

function rollbackCandidate(state) {
  const candidates = [state?.previous, state?.lastGood].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.file && fs.existsSync(candidate.file)) return candidate;
  }
  return null;
}

function start(app, home, dialog, shell, options = {}) {
  const configPath = path.join(__dirname, 'publisher.json');
  if (!fs.existsSync(configPath) || process.platform !== 'win32') return { stop() {} };
  let running = false;
  let stopped = false;
  const statePath = stateFile(home);
  const startup = reconcileStartup(app, home, options);

  const offerRollback = async () => {
    const state = readJson(statePath, {}) || {};
    const candidate = rollbackCandidate(state);
    if (!candidate) return false;
    try {
      const verified = verifyPackage(candidate.file, { sha256: candidate.sha256 }, {
        expectedSha256: candidate.sha256,
        publisherThumbprint: options.publisherThumbprint || config.publisherThumbprint || '',
      });
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        title: 'Scoutdesk recovery',
        message: `Scoutdesk ${app.getVersion()} failed to start correctly.`,
        detail: `A verified previous installer (${candidate.version}) is available. Show it so you can restore the previous version? Your local data is not changed by rollback.`,
        buttons: ['Show previous installer', 'Keep trying'],
        defaultId: 0,
        cancelId: 1,
      });
      if (response === 0) shell.showItemInFolder(candidate.file);
      return true;
    } catch (error) {
      console.warn('Update rollback unavailable', error.message);
      return false;
    }
  };

  const check = async () => {
    if (running || stopped) return null;
    running = true;
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const channel = options.channel || config.channel || 'stable';
      const result = await checkForUpdate({
        feed: config.feed,
        publicKey: config.publicKey,
        publisherThumbprint: config.publisherThumbprint || options.publisherThumbprint || '',
        channel,
        currentVersion: app.getVersion(),
        platform: PLATFORM,
        fetchImpl: options.fetchImpl || globalThis.fetch,
        onProgress: options.onProgress || null,
        destinationDir: path.join(home, 'updates'),
      });
      const state = readJson(statePath, {}) || {};
      writeJson(statePath, { ...state, pending: { version: result.manifest.version, file: result.file, sha256: result.manifest.sha256, channel: result.manifest.channel } });
      const notes = result.manifest.releaseNotes ? `\n\n${result.manifest.releaseNotes.slice(0, 1200)}` : '';
      const mandatory = result.mandatory;
      const { response } = await dialog.showMessageBox({
        type: mandatory ? 'warning' : 'info',
        title: mandatory ? 'Required Scoutdesk update' : 'Scoutdesk update ready',
        message: mandatory
          ? `Scoutdesk ${result.manifest.version} is required (${result.manifest.channel} channel).`
          : `Verified Scoutdesk ${result.manifest.version} is ready (${result.manifest.channel} channel).`,
        detail: `${mandatory ? 'This update is mandatory for continued use. Scoutdesk will close so you can run the verified installer.' : 'Stop campaigns, quit from the tray and run the installer.'}${notes}`,
        buttons: mandatory ? ['Quit and show installer'] : ['Show installer', 'Later'],
        defaultId: 0,
        cancelId: mandatory ? 0 : 1,
      });
      if (response === 0) {
        shell.showItemInFolder(result.file);
        if (mandatory && options.onMandatory) options.onMandatory(result);
      }
      return result;
    } catch (error) {
      console.warn('Update unavailable', error.message);
      if (options.onProgress) options.onProgress({ phase: 'error', message: error.message });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => { void check(); }, 24 * 60 * 60 * 1000);
  timer.unref?.();
  if (startup.rollbackCandidate) {
    void offerRollback();
  } else {
    void check();
  }
  return {
    check,
    rollback: offerRollback,
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}

module.exports = {
  validate,
  signedPayload,
  compareVersions,
  isMandatoryRelease,
  downloadUpdate,
  runAuthenticode,
  verifyPackage,
  checkForUpdate,
  reconcileStartup,
  rollbackCandidate,
  start,
  MAX_PACKAGE_BYTES,
  PLATFORM,
};
