'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const updates = require('./updates.cjs');

const ORIGIN = 'https://updates.scoutdesk.test';
const FEED = `${ORIGIN}/stable/latest.json`;

function keys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
    privateKey,
  };
}

function sign(manifest, privateKey) {
  const payload = updates.signedPayload(manifest);
  return { ...manifest, signature: crypto.sign('RSA-SHA256', Buffer.from(payload, 'utf8'), privateKey).toString('base64') };
}

function release(overrides = {}) {
  return {
    version: '7.3.0',
    channel: 'stable',
    url: `${ORIGIN}/downloads/Scoutdesk-Setup-7.3.0.exe`,
    sha256: 'a'.repeat(64),
    mandatory: false,
    minimum_supported_version: '7.2.0',
    release_notes: ['Faster local backup', 'Licence validation fixes'],
    platform: 'win32-x64',
    published_at: '2026-12-20T10:00:00Z',
    ...overrides,
  };
}

function tempDir(prefix = 'scoutdesk-updates-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function streamOf(buffer, chunkSize = 64 * 1024) {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= buffer.length) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(buffer.subarray(offset, offset + chunkSize)));
      offset += chunkSize;
    },
  });
}

function fakeFetch(routes) {
  return async (url, init = {}) => {
    if (init.redirect !== 'error') throw new Error('Update downloads must forbid redirects.');
    const route = routes[String(url)];
    if (!route) return { ok: false, status: 404, headers: { get: () => null }, body: null };
    if (route instanceof Error) throw route;
    if (typeof route.json === 'function') {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => route.json() };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: (name) => (name.toLowerCase() === 'content-length' ? String(route.buffer.length) : null) },
      body: streamOf(route.buffer, route.chunkSize || 65536),
    };
  };
}

test('v2 manifest validation: signature, channel, mandatory, minimum supported version, notes, platform', () => {
  const { publicKey, privateKey } = keys();
  const other = keys();
  const manifest = sign(release(), privateKey);

  const ok = updates.validate(manifest, publicKey, '7.2.18', ORIGIN, { channel: 'stable' });
  assert.equal(ok.version, '7.3.0');
  assert.equal(ok.channel, 'stable');
  assert.equal(ok.mandatory, false);
  assert.equal(ok.minimumSupportedVersion, '7.2.0');
  assert.match(ok.releaseNotes, /Faster local backup\nLicence validation fixes/);
  assert.equal(updates.isMandatoryRelease(ok, '7.2.18'), false);

  // Any tampering with the manifest — notes, mandatory flag, checksum, minimum version — breaks the signature.
  for (const field of ['release_notes', 'mandatory', 'minimum_supported_version', 'sha256', 'channel', 'version', 'platform']) {
    const tampered = { ...manifest, [field]: field === 'mandatory' ? true : field === 'release_notes' ? 'Evil notes' : field === 'minimum_supported_version' ? '7.2.19' : field === 'version' ? '9.9.9' : field === 'channel' ? 'beta' : field === 'platform' ? 'darwin-arm64' : 'b'.repeat(64) };
    assert.throws(() => updates.validate(tampered, publicKey, '7.2.18', ORIGIN, { channel: 'beta' }), /Signature rejected|not compatible with this platform/, `tampering with ${field} must be rejected`);
  }
  // A valid signature from a different key is rejected.
  assert.throws(() => updates.validate(sign(release(), other.privateKey), publicKey, '7.2.18', ORIGIN), /Signature rejected/);
  // Missing or malformed signature.
  const { signature, ...unsigned } = manifest;
  assert.throws(() => updates.validate(unsigned, publicKey, '7.2.18', ORIGIN), /Signature rejected/);
  assert.throws(() => updates.validate({ ...unsigned, signature: 'not-base64!' }, publicKey, '7.2.18', ORIGIN), /Signature rejected/);

  // Version rules: only newer versions are offered, malformed versions are rejected.
  assert.throws(() => updates.validate(manifest, publicKey, '7.3.0', ORIGIN), /Invalid release version/);
  assert.throws(() => updates.validate(sign(release({ version: '7.3' }), privateKey), publicKey, '7.2.18', ORIGIN), /Invalid release version/);
  assert.equal(updates.compareVersions('7.10.0', '7.9.9'), 1);
  assert.equal(updates.compareVersions('7.2.18', '7.2.18'), 0);

  // URL rules: HTTPS only, must stay on the feed's origin (a signed manifest cannot redirect to another host).
  assert.throws(() => updates.validate(sign(release({ url: 'http://updates.scoutdesk.test/x.exe' }), privateKey), publicKey, '7.2.18', ORIGIN), /Invalid release URL/);
  assert.throws(() => updates.validate(sign(release({ url: 'https://evil.example/x.exe' }), privateKey), publicKey, '7.2.18', ORIGIN), /Invalid release URL/);
  assert.throws(() => updates.validate(sign(release({ sha256: 'xyz' }), privateKey), publicKey, '7.2.18', ORIGIN), /Invalid release checksum/);

  // Channels: beta builds are only offered to machines configured on the beta channel.
  const beta = sign(release({ version: '7.4.0-beta', channel: 'beta' }), privateKey);
  assert.throws(() => updates.validate(sign(release({ channel: 'beta' }), privateKey), publicKey, '7.2.18', ORIGIN, { channel: 'stable' }), /only available on the beta channel/);
  assert.equal(updates.validate(sign(release({ version: '7.4.1', channel: 'beta' }), privateKey), publicKey, '7.2.18', ORIGIN, { channel: 'beta' }).channel, 'beta');
  assert.throws(() => updates.validate(sign(release({ channel: 'nightly' }), privateKey), publicKey, '7.2.18', ORIGIN, { channel: 'beta' }), /Unknown release channel/);

  // Compatibility and field validation.
  assert.throws(() => updates.validate(sign(release({ platform: 'darwin-arm64' }), privateKey), publicKey, '7.2.18', ORIGIN), /not compatible with this platform/);
  assert.throws(() => updates.validate(sign(release({ minimum_supported_version: 'soon' }), privateKey), publicKey, '7.2.18', ORIGIN), /Invalid minimum supported version/);
  assert.throws(() => updates.validate(sign(release({ mandatory: 'yes' }), privateKey), publicKey, '7.2.18', ORIGIN), /Invalid mandatory flag/);
  assert.throws(() => updates.validate(sign(release({ release_notes: { text: 'x' } }), privateKey), publicKey, '7.2.18', ORIGIN), /Invalid release notes/);
});

test('mandatory updates and minimum supported version', () => {
  const { publicKey, privateKey } = keys();
  const required = updates.validate(sign(release({ mandatory: true }), privateKey), publicKey, '7.2.18', ORIGIN);
  assert.equal(required.mandatory, true);
  assert.equal(updates.isMandatoryRelease(required, '7.2.18'), true);

  // An optional release becomes mandatory for a build older than the minimum supported version.
  const optional = updates.validate(sign(release({ mandatory: false, minimum_supported_version: '7.2.10' }), privateKey), publicKey, '7.2.18', ORIGIN);
  assert.equal(updates.isMandatoryRelease(optional, '7.2.18'), false);
  assert.equal(updates.isMandatoryRelease(optional, '7.0.0'), true);
  assert.equal(updates.isMandatoryRelease(optional, '7.2.10'), false);
});

test('legacy three-line manifests remain supported and are still signature checked', () => {
  const { publicKey, privateKey } = keys();
  const legacy = {
    version: '7.2.19',
    url: `${ORIGIN}/downloads/Scoutdesk-Setup-7.2.19.exe`,
    sha256: 'c'.repeat(64),
  };
  legacy.signature = crypto.sign('RSA-SHA256', Buffer.from([legacy.version, legacy.url, legacy.sha256].join('\n'), 'utf8'), privateKey).toString('base64');
  const result = updates.validate(legacy, publicKey, '7.2.18', ORIGIN);
  assert.equal(result.version, '7.2.19');
  assert.equal(result.channel, 'stable');
  assert.equal(result.mandatory, false);
  assert.equal(result.minimumSupportedVersion, null);
  assert.throws(() => updates.validate({ ...legacy, url: `${ORIGIN}/downloads/other.exe` }, publicKey, '7.2.18', ORIGIN), /Signature rejected/);
});

test('download streams with progress, enforces checksum and size limits, and cleans up partial files', async () => {
  const payload = crypto.randomBytes(200 * 1024);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const url = `${ORIGIN}/downloads/Scoutdesk-Setup-7.3.0.exe`;
  const dir = tempDir();
  const destination = path.join(dir, 'pkg.exe');
  const progress = [];

  const result = await updates.downloadUpdate({
    url,
    sha256,
    destination,
    fetchImpl: fakeFetch({ [url]: { buffer: payload, chunkSize: 16 * 1024 } }),
    onProgress: (event) => progress.push(event),
  });
  assert.equal(result.size, payload.length);
  assert.equal(fs.readFileSync(destination).equals(payload), true);
  assert.ok(progress.length >= 5);
  assert.equal(progress[0].phase, 'downloading');
  assert.equal(progress.at(-1).percent, 100);
  assert.equal(progress.at(-1).received, payload.length);

  // Wrong checksum: rejected and the partial download is removed, nothing executable is left behind.
  const bad = path.join(dir, 'bad.exe');
  await assert.rejects(() => updates.downloadUpdate({
    url,
    sha256: '0'.repeat(64),
    destination: bad,
    fetchImpl: fakeFetch({ [url]: { buffer: payload } }),
  }), /Checksum mismatch/);
  assert.equal(fs.existsSync(bad), false);
  assert.equal(fs.existsSync(`${bad}.part`), false);

  // Oversized package (declared or streamed) is refused.
  const large = path.join(dir, 'large.exe');
  await assert.rejects(() => updates.downloadUpdate({
    url, sha256, destination: large, maxBytes: 1024,
    fetchImpl: fakeFetch({ [url]: { buffer: payload } }),
  }), /Update too large/);
  assert.equal(fs.existsSync(large), false);

  // Redirects and network failures never fall through to an unsigned download.
  await assert.rejects(() => updates.downloadUpdate({
    url, sha256, destination: bad,
    fetchImpl: fakeFetch({ [url]: new Error('getaddrinfo ENOTFOUND') }),
  }), /Update download failed/);
  await assert.rejects(() => updates.downloadUpdate({
    url, sha256, destination: bad,
    fetchImpl: fakeFetch({}),
  }), /Download failed/);
});

test('checkForUpdate downloads, verifies and reports mandatory channel releases', async () => {
  const { publicKey, privateKey } = keys();
  const payload = crypto.randomBytes(96 * 1024);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const manifest = sign(release({ sha256, minimum_supported_version: '7.2.18' }), privateKey);
  const downloadUrl = manifest.url;
  const dir = tempDir();
  const progress = [];
  const result = await updates.checkForUpdate({
    feed: FEED,
    publicKey,
    channel: 'stable',
    currentVersion: '7.2.5',
    origin: ORIGIN,
    fetchImpl: fakeFetch({ [FEED]: { json: () => manifest }, [downloadUrl]: { buffer: payload, chunkSize: 8192 } }),
    onProgress: (event) => progress.push(event),
    destinationDir: dir,
    allowUnsignedDev: true,
  });
  assert.equal(result.manifest.version, '7.3.0');
  assert.equal(result.mandatory, true, 'builds below the minimum supported version receive a mandatory update');
  assert.equal(result.size, payload.length);
  assert.equal(path.basename(result.file), 'Scoutdesk-Setup-7.3.0-stable.exe');
  assert.equal(fs.readFileSync(result.file).equals(payload), true);
  assert.equal(progress[0].phase, 'downloading');
  assert.ok(progress.some((event) => event.phase === 'verifying'));
  assert.equal(progress.at(-1).phase, 'ready');

  // A feed served over HTTP is never fetched.
  let called = false;
  await assert.rejects(() => updates.checkForUpdate({
    feed: 'http://updates.scoutdesk.test/stable/latest.json', publicKey, currentVersion: '7.2.18', origin: ORIGIN,
    fetchImpl: async () => { called = true; throw new Error('should not fetch'); }, destinationDir: dir, allowUnsignedDev: true,
  }), /HTTPS required/);
  assert.equal(called, false);

  // A tampered download is removed and reported; no update is offered.
  const badManifest = sign(release({ sha256: 'd'.repeat(64) }), privateKey);
  const badDir = tempDir();
  await assert.rejects(() => updates.checkForUpdate({
    feed: FEED, publicKey, currentVersion: '7.2.18', origin: ORIGIN,
    fetchImpl: fakeFetch({ [FEED]: { json: () => badManifest }, [downloadUrl]: { buffer: payload } }),
    destinationDir: badDir, allowUnsignedDev: true,
  }), /Checksum mismatch/);
  assert.equal(fs.existsSync(path.join(badDir, 'Scoutdesk-Setup-7.3.0-stable.exe')), false);

  // Production (non-dev) update checks require a pinned publisher thumbprint and refuse unsigned packages.
  const prodDir = tempDir();
  await assert.rejects(() => updates.checkForUpdate({
    feed: FEED, publicKey, channel: 'stable', currentVersion: '7.2.18', origin: ORIGIN,
    fetchImpl: fakeFetch({ [FEED]: { json: () => manifest }, [downloadUrl]: { buffer: payload } }),
    destinationDir: prodDir, allowUnsignedDev: false,
  }), /thumbprint is pinned/);
  assert.equal(fs.existsSync(path.join(prodDir, 'Scoutdesk-Setup-7.3.0-stable.exe')), false);
});

test('verifyPackage requires checksum, valid Authenticode status and the pinned publisher certificate', () => {
  const dir = tempDir();
  const file = path.join(dir, 'Scoutdesk-Setup.exe');
  const payload = Buffer.from('MZ fake installer for verification tests');
  fs.writeFileSync(file, payload);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const manifest = { sha256 };
  const thumbprint = 'AB'.repeat(20);

  // Explicit sha256 argument must match too (used for rollback candidates).
  assert.throws(() => updates.verifyPackage(file, manifest, { expectedSha256: 'e'.repeat(64), allowUnsignedDev: true }), /checksum mismatch/);
  const dev = updates.verifyPackage(file, manifest, { allowUnsignedDev: true });
  assert.equal(dev.sha256, sha256);
  assert.equal(dev.publisherVerified, false);
  assert.throws(() => updates.verifyPackage(path.join(dir, 'missing.exe'), manifest, { allowUnsignedDev: true }), /missing/);

  const goodRunner = (command, args, options) => {
    assert.equal(command, 'powershell.exe');
    assert.equal(options.env.SD_UPDATE_FILE, file);
    return { status: 0, stdout: JSON.stringify({ status: 'Valid', subject: 'CN=Zylvoo Ltd', thumbprint: thumbprint.toLowerCase(), notAfter: '2028-01-01T00:00:00.0000000Z' }) };
  };
  const verified = updates.verifyPackage(file, manifest, { publisherThumbprint: thumbprint, runner: goodRunner });
  assert.equal(verified.publisherVerified, true);
  assert.equal(verified.authenticode.status, 'Valid');

  assert.throws(() => updates.verifyPackage(file, manifest, { publisherThumbprint: '', runner: goodRunner }), /thumbprint is pinned/);
  assert.throws(() => updates.verifyPackage(file, manifest, { publisherThumbprint: 'not-a-thumbprint', runner: goodRunner }), /thumbprint is pinned/);
  assert.throws(() => updates.verifyPackage(file, manifest, { publisherThumbprint: thumbprint, runner: () => ({ status: 0, stdout: JSON.stringify({ status: 'NotSigned', thumbprint: null }) }) }), /not publisher-signed \(status: NotSigned\)/);
  assert.throws(() => updates.verifyPackage(file, manifest, { publisherThumbprint: thumbprint, runner: () => ({ status: 0, stdout: JSON.stringify({ status: 'HashMismatch', thumbprint }) }) }), /not publisher-signed \(status: HashMismatch\)/);
  assert.throws(() => updates.verifyPackage(file, manifest, { publisherThumbprint: thumbprint, runner: () => ({ status: 0, stdout: JSON.stringify({ status: 'Valid', thumbprint: 'CD'.repeat(20) }) }) }), /does not match the pinned publisher certificate/);
  assert.throws(() => updates.verifyPackage(file, manifest, { publisherThumbprint: thumbprint, runner: () => ({ status: 0, stdout: 'not json' }) }), /unexpected response/);
  assert.throws(() => updates.verifyPackage(file, manifest, { publisherThumbprint: thumbprint, runner: () => ({ status: 0, stdout: JSON.stringify({ status: 'Valid', thumbprint }) }), expectedSha256: 'e'.repeat(64) }), /checksum mismatch/);
});

test('updater state: promotes pending installs, counts failed starts and selects verified rollback candidates', () => {
  const home = tempDir();
  const dir = tempDir();
  const goodFile = path.join(dir, 'Scoutdesk-Setup-7.2.18-stable.exe');
  fs.writeFileSync(goodFile, 'previous installer');
  const statePath = path.join(home, 'updates-state.json');
  fs.writeFileSync(statePath, JSON.stringify({
    lastGood: { version: '7.2.18', file: goodFile, sha256: 'f'.repeat(64), channel: 'stable' },
    previous: { version: '7.2.17', file: path.join(dir, 'gone.exe'), sha256: '1'.repeat(64) },
    pending: { version: '7.2.18', file: goodFile, sha256: 'f'.repeat(64), channel: 'stable' },
  }));

  // First start after installing the pending build promotes it to "last good" and keeps the older build as "previous".
  const first = updates.reconcileStartup({ getVersion: () => '7.2.18' }, home);
  assert.equal(first.state.lastGood.version, '7.2.18');
  assert.equal(first.state.pending, null);
  assert.equal(first.state.previous.version, '7.2.17');
  assert.equal(first.failedStarts, 1);
  assert.equal(first.rollbackCandidate, null);

  // Repeated failed starts of the same version surface a rollback candidate.
  const second = updates.reconcileStartup({ getVersion: () => '7.2.18' }, home);
  assert.equal(second.failedStarts, 2);
  assert.equal(second.rollbackCandidate, null);
  const third = updates.reconcileStartup({ getVersion: () => '7.2.18' }, home);
  assert.equal(third.failedStarts, 3);
  assert.ok(third.rollbackCandidate, 'three failed starts must offer a rollback candidate');
  assert.equal(third.rollbackCandidate.version, '7.2.18');

  // rollbackCandidate() skips entries whose installer file no longer exists.
  assert.equal(updates.rollbackCandidate({ previous: { version: '7.2.17', file: path.join(dir, 'gone.exe') } }), null);
  assert.equal(updates.rollbackCandidate(third.state).file, goodFile);
  // A new version resets the failed-start counter.
  const fresh = updates.reconcileStartup({ getVersion: () => '7.2.19' }, home);
  assert.equal(fresh.failedStarts, 1);
  assert.equal(fresh.rollbackCandidate, null);
});

test('updater start() is inert without a publisher configuration', () => {
  const home = tempDir();
  const instance = updates.start({ getVersion: () => '7.2.18' }, home, { showMessageBox: async () => ({ response: 1 }) }, { showItemInFolder() {} }, {});
  assert.equal(typeof instance.stop, 'function');
  assert.equal(typeof instance.check, 'undefined');
  instance.stop();
});
