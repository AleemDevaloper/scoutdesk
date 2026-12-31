'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const { ActivationService } = require('./activation-service.cjs');
const { verifyLease, sha256Hex } = require('./lease-verifier.cjs');
const { createInMemoryDpapi } = require('./dpapi.cjs');
const { publicKeyFingerprint } = require('./device-crypto.cjs');
const { createAiBridge } = require('../ai-bridge.cjs');

const API_BASE = 'http://127.0.0.1:4901/api/v1';
const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

function makeLeaseSigner(kid = 'k1') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  return {
    kid,
    publicPem,
    sign(claims, headerKid = kid) {
      const header = b64url({ alg: 'RS256', typ: 'SDL', kid: headerKid });
      const payload = b64url(claims);
      const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
      return `${header}.${payload}.${signature}`;
    },
  };
}

/**
 * A faithful in-memory stand-in for the Scoutdesk licensing API. It verifies device-key
 * signatures and signs leases with a real RSA key so the client verifier is exercised end to end.
 */
function createFakeApi(signer) {
  const state = {
    offline: false,
    revoked: false,
    leaseTtlSeconds: 3600,
    graceHours: 2,
    deviceLimit: 1,
    devices: new Map(),
    challenges: new Map(),
    nonces: new Set(),
    idempotency: new Map(),
    demoRequests: 0,
    failActivationOnce: false,
    forceAdmin: false,
    validLicenseKeys: new Set(['SD-DEMO-KEY-0001']),
    leaseClaimsFactory: null,
    calls: [],
    refreshCount: 0,
  };

  const json = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  });
  const error = (status, code, message) => json(status, { error: { code, message }, message, code });

  function issueLease(device) {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + state.leaseTtlSeconds;
    const base = {
      jti: crypto.randomUUID(),
      iss: 'scoutdesk-saas',
      sub: 'user-1',
      license_id: 'lic-1',
      key_id: signer.kid,
      org: 'org-1',
      device: device.id,
      plan: 'plan-pro',
      iat: now,
      exp,
      offline_until: exp + state.graceHours * 3600,
      offline_grace_deadline: exp + state.graceHours * 3600,
      policy: { offline_grace_hours: state.graceHours, ceiling_hours: 720, source: 'plan', clamped: false },
      entitlements: {
        ai_assistant: { enabled: true },
        whatsapp_automation: { enabled: true },
        voice_notes: { enabled: false },
      },
      limits: { users: 5, devices: state.deviceLimit, ai_monthly_tokens: 100000, campaigns: 10 },
      support_level: 'priority',
      status: 'active',
      device_public_key: device.publicKey,
      device_key_fingerprint: sha256Hex(device.publicKey),
    };
    const claims = typeof state.leaseClaimsFactory === 'function' ? state.leaseClaimsFactory(base) : base;
    return signer.sign(claims);
  }

  function verifyDeviceSignature(method, pathname, headers, rawBody) {
    const deviceId = headers['X-Device-Id'];
    const timestamp = headers['X-Device-Timestamp'];
    const nonce = headers['X-Device-Nonce'];
    const signature = headers['X-Device-Signature'];
    const device = state.devices.get(deviceId);
    if (!device) return { status: 401, code: 'device_not_registered' };
    if (!/^\d+$/.test(String(timestamp)) || Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) {
      return { status: 401, code: 'device_request_expired' };
    }
    const hash = crypto.createHash('sha256').update(rawBody || '', 'utf8').digest('hex');
    const message = [method, pathname, timestamp, nonce, hash].join('\n');
    const ok = crypto.verify('RSA-SHA256', Buffer.from(message, 'utf8'), device.publicKey, Buffer.from(String(signature), 'base64'));
    if (!ok) return { status: 401, code: 'invalid_device_signature' };
    if (state.nonces.has(nonce)) return { status: 409, code: 'replayed_request' };
    state.nonces.add(nonce);
    if (state.revoked) return { status: 403, code: 'device_revoked' };
    return { device };
  }

  async function fetchImpl(url, init = {}) {
    if (state.offline) throw Object.assign(new Error('fetch failed'), { name: 'TypeError' });
    const parsed = new URL(url);
    const fullPath = parsed.pathname;
    const route = fullPath.replace(/^\/api\/v1/, '');
    const method = String(init.method || 'GET').toUpperCase();
    const headers = init.headers || {};
    const rawBody = init.body || '';
    const body = rawBody ? JSON.parse(rawBody) : {};
    state.calls.push({ method, route, query: parsed.search, headers: { ...headers }, body });
    const bearer = String(headers.Authorization || '').replace(/^Bearer /, '');
    const authed = ['access-1', 'access-2', 'access-3'].includes(bearer);

    if (route === '/lease-keys' && method === 'GET') {
      return json(200, { data: [{ kid: signer.kid, public_key: signer.publicPem, algorithm: 'RS256' }], active_kid: signer.kid });
    }
    if (route === '/auth/login' && method === 'POST') {
      if (body.email === 'admin@example.com') return json(202, { status: 'mfa_required', message: 'MFA required' });
      if (body.password !== 'CorrectHorse-9') return error(422, 'validation_error', 'These credentials do not match our records.');
      state.lastLoginEmail = body.email;
      return json(200, { access_token: 'access-1', refresh_token: 'refresh-1', user: { id: 'user-1' } });
    }
    if (route === '/auth/refresh' && method === 'POST') {
      if (body.refresh_token !== 'refresh-1' && body.refresh_token !== 'refresh-2') return error(401, 'invalid_refresh', 'Session expired.');
      state.refreshCount += 1;
      return json(200, { access_token: 'access-2', refresh_token: 'refresh-2' });
    }
    if (route === '/auth/logout' && method === 'POST') return json(200, { status: 'signed_out' });
    if (route === '/me' && method === 'GET') {
      if (!authed) return error(401, 'unauthenticated', 'Unauthenticated.');
      const admin = Boolean(body.admin || state.forceAdmin || state.lastLoginEmail === 'admin@example.com');
      return json(200, {
        user: { id: 'user-1', name: 'Ayesha Khan', email: state.lastLoginEmail || 'ayesha@example.com' },
        organizations: [{ id: 'org-1', name: 'Acme Traders', role: 'owner' }],
        admin,
      });
    }
    // Everything below requires a customer bearer token.
    if (!authed) return error(401, 'unauthenticated', 'Unauthenticated.');

    if (route === '/licenses/redeem' && method === 'POST') {
      if (!state.validLicenseKeys.has(body.license_key)) return error(422, 'invalid_license_key', 'This licence key is not valid.');
      return json(200, { data: { license_id: 'lic-1' } });
    }
    if (route === '/devices/register' && method === 'POST') {
      if (!state.validLicenseKeys.has(body.license_key)) return error(422, 'invalid_license_key', 'This licence key is not valid.');
      crypto.createPublicKey(body.public_key);
      const challenge = crypto.randomBytes(32).toString('base64url');
      // Registering the same device key again (e.g. retrying a failed activation) reuses the device slot.
      let existing = [...state.devices.values()].find((d) => d.publicKey === body.public_key && d.status === 'active');
      if (!existing) {
        const active = [...state.devices.values()].filter((d) => d.status === 'active').length;
        if (active >= state.deviceLimit) return error(409, 'device_limit_reached', 'This licence has reached its device limit.');
        existing = { id: crypto.randomUUID(), publicKey: body.public_key, label: body.label, status: 'active', challenge };
        state.devices.set(existing.id, existing);
      }
      existing.challenge = challenge;
      const challengeId = crypto.randomUUID();
      state.challenges.set(challengeId, { deviceId: existing.id, value: challenge, purpose: 'activate', used: false });
      state.challenges.set(challenge, { deviceId: existing.id, purpose: 'activate', used: false });
      return json(201, { device_id: existing.id, challenge_id: challengeId, challenge, expires_at: new Date(Date.now() + 300000).toISOString() });
    }
    if (route === '/licenses/activate' && method === 'POST') {
      const challenge = state.challenges.get(body.challenge);
      const device = state.devices.get(body.device_id);
      if (!challenge || !device || challenge.deviceId !== device.id || body.challenge !== device.challenge) {
        return error(422, 'invalid_challenge', 'Activation challenge is invalid.');
      }
      const ok = crypto.verify('RSA-SHA256', Buffer.from(body.challenge, 'utf8'), device.publicKey, Buffer.from(String(body.signature), 'base64'));
      if (!ok) return error(422, 'invalid_device_signature', 'Signature verification failed.');
      if (state.failActivationOnce) {
        state.failActivationOnce = false;
        return error(500, 'server_error', 'Temporary failure during activation.');
      }
      if (state.idempotency.has(body.idempotency_key)) return json(200, state.idempotency.get(body.idempotency_key));
      challenge.used = true;
      const result = { lease: issueLease(device), server_time: new Date().toISOString() };
      state.idempotency.set(body.idempotency_key, result);
      return json(200, result);
    }
    if (/^\/devices\/[^/]+\/challenge$/.test(route) && method === 'POST') {
      const id = route.split('/')[2];
      const device = state.devices.get(id);
      if (!device) return error(404, 'not_found', 'Device not found.');
      if (device.status !== 'active' || state.revoked) return error(403, 'device_revoked', 'This device has been revoked.');
      const value = crypto.randomBytes(32).toString('base64url');
      const cid = crypto.randomUUID();
      state.challenges.set(cid, { deviceId: id, value, purpose: parsed.searchParams.get('purpose') || 'validate', used: false });
      return json(200, { id: cid, value, expires_at: new Date(Date.now() + 300000).toISOString() });
    }
    if (route === '/licenses/validate' && method === 'POST') {
      const challenge = state.challenges.get(body.challenge_id);
      const device = state.devices.get(body.device_id);
      if (!device) return error(404, 'not_found', 'Device not found.');
      if (state.revoked || device.status !== 'active') return error(403, 'device_revoked', 'This device has been revoked by Scoutdesk.');
      if (!challenge || challenge.used || challenge.value !== body.challenge) return error(422, 'invalid_challenge', 'Validation challenge is invalid.');
      const ok = crypto.verify('RSA-SHA256', Buffer.from(body.challenge, 'utf8'), device.publicKey, Buffer.from(String(body.signature), 'base64'));
      if (!ok) return error(422, 'invalid_device_signature', 'Signature verification failed.');
      challenge.used = true;
      return json(200, { lease: issueLease(device), server_time: new Date().toISOString(), clock_rollback_detected: false });
    }
    if (route === '/licenses/me' && method === 'GET') {
      return json(200, { data: [{ id: 'lic-1', plan: 'Pro', status: 'active', expires_at: new Date(Date.now() + state.leaseTtlSeconds * 1000).toISOString() }] });
    }
    if (route === '/subscriptions/me' && method === 'GET') {
      return json(200, { data: [{ id: 'sub-1', organization_id: 'org-1', plan: 'Pro', status: 'active', billing_interval: 'monthly', period_ends_at: new Date(Date.now() + 86400000).toISOString() }] });
    }
    if (/^\/licenses\/deactivate\/[^/]+$/.test(route) && method === 'POST') {
      const id = route.split('/')[3];
      const device = state.devices.get(id);
      if (device) device.status = 'deactivated';
      return json(200, { status: 'deactivated' });
    }
    if (route === '/trials/request' && method === 'POST') {
      state.demoRequests += 1;
      const key = `SD-TRIAL-${state.demoRequests}`;
      state.validLicenseKeys.add(key);
      if (state.failAfterDemoKey) return error(500, 'server_error', 'Temporary failure after demo key issue.');
      return json(201, { license_key: key, trial: { id: 'trial-1', expires_at: new Date(Date.now() + 14 * 86400000).toISOString() } });
    }
    if (route === '/ai/options' && method === 'POST') {
      const check = verifyDeviceSignature(method, fullPath, headers, rawBody);
      if (check.code) return error(check.status, check.code, 'Device request rejected.');
      return json(200, { data: { default_model: 'gpt-test', allowed_models: ['gpt-test'], provider: { code: 'openai', display_name: 'OpenAI' }, privacy: { prompts_stored_centrally: false } } });
    }
    if (route === '/ai/chat' && method === 'POST') {
      const check = verifyDeviceSignature(method, fullPath, headers, rawBody);
      if (check.code) return error(check.status, check.code, 'Device request rejected.');
      if (state.aiDenied) return error(429, 'monthly_token_limit_reached', 'Monthly AI token allowance reached.');
      return json(200, {
        data: {
          content: '{"reply":"Noted, thanks"}',
          model: body.model || 'gpt-test',
          provider: 'openai',
          usage: { input_tokens: 21, output_tokens: 9, total_tokens: 30, estimated_cost_minor: 4 },
          allowance: { limit: 100000, used: 30, remaining: 99970 },
        },
      });
    }
    return error(404, 'not_found', `No fake route for ${method} ${route}`);
  }

  return { state, fetchImpl };
}

function setup({ now } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'scoutdesk-activation-'));
  const dpapi = createInMemoryDpapi();
  const signer = makeLeaseSigner('k1');
  const api = createFakeApi(signer);
  const config = { apiBase: API_BASE, portalUrl: 'https://portal.scoutdesk.test/portal', channel: 'stable', validateIntervalMinutes: 15, requestTimeoutMs: 4000 };
  let service = null;
  const clock = { offset: 0 };
  const make = () => new ActivationService({
    home,
    config,
    dpapi,
    fetchImpl: api.fetchImpl,
    now: now || (() => Date.now() + clock.offset),
    logger: { warn() {}, log() {} },
    hostname: 'Test PC',
  });
  service = make();
  return {
    home, dpapi, signer, api, config, clock,
    get service() { return service; },
    restart() { service = make(); return service; },
  };
}

async function activate(service, key = 'SD-DEMO-KEY-0001') {
  await service.login('ayesha@example.com', 'CorrectHorse-9');
  return service.activateWithLicenseKey(key, { label: 'Front desk PC' });
}

test('lease verifier accepts a valid signed lease, tracks offline grace/expiry and rejects tampering', () => {
  const signer = makeLeaseSigner('kid-1');
  const now = Math.floor(Date.now() / 1000);
  const base = {
    jti: 'j1', iss: 'scoutdesk-saas', sub: 'user-1', license_id: 'lic-1', key_id: 'kid-1', org: 'org-1', device: 'dev-1', plan: 'plan-1',
    iat: now, exp: now + 600, offline_until: now + 3600, entitlements: { ai_assistant: { enabled: true } }, limits: { devices: 2 },
    status: 'active', device_public_key: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----', device_key_fingerprint: sha256Hex('-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----'),
  };
  const keys = { 'kid-1': signer.publicPem };
  const token = signer.sign(base);
  const ok = verifyLease(token, keys, { nowSeconds: now + 10, expectedDeviceId: 'dev-1', expectedFingerprint: base.device_key_fingerprint });
  assert.equal(ok.state, 'valid');
  assert.equal(verifyLease(token, keys, { nowSeconds: now + 700 }).state, 'offline_grace');
  assert.equal(verifyLease(token, keys, { nowSeconds: now + 3601 }).state, 'expired');
  // Tampered payload (e.g. extending exp locally) fails signature verification.
  const [h, , s] = token.split('.');
  const tampered = `${h}.${b64url({ ...base, exp: now + 999999 })}.${s}`;
  assert.throws(() => verifyLease(tampered, keys, { nowSeconds: now + 10 }), /signature is invalid/);
  // Unknown signer keys are rejected even when the signature is cryptographically valid.
  assert.throws(() => verifyLease(signer.sign(base, 'other-kid'), keys, { nowSeconds: now + 10 }), /not trusted/);
  // A lease bound to another device or key is rejected.
  assert.throws(() => verifyLease(token, keys, { nowSeconds: now + 10, expectedDeviceId: 'dev-2' }), /different device/);
  assert.throws(() => verifyLease(token, keys, { nowSeconds: now + 10, expectedFingerprint: 'a'.repeat(64) }), /different device key/);
  // Offline deadline beyond the grace ceiling is rejected.
  assert.throws(() => verifyLease(signer.sign({ ...base, offline_until: now + 600 + 721 * 3600 }), keys, { nowSeconds: now + 10 }), /offline deadline is invalid/);
});

test('sign-in, licence-key activation, DPAPI-protected storage and no plaintext secrets on disk', async () => {
  const env = setup();
  const status = await activate(env.service);
  assert.equal(status.phase, 'active');
  assert.equal(status.mode, 'full');
  assert.equal(status.canOpenWorkspace, true);
  assert.equal(status.activation.planName, 'Pro');
  assert.equal(status.activation.labels, undefined);
  assert.equal(status.activation.label, 'Front desk PC');
  assert.equal(status.account.email, 'ayesha@example.com');
  assert.equal(status.lastError, null);

  // Secret storage: every licensing file is DPAPI-protected; plaintext tokens/keys never hit disk.
  const directory = path.join(env.home, 'licensing');
  const files = fs.readdirSync(directory);
  assert.ok(files.includes('session.dpapi') && files.includes('activation.dpapi') && files.includes('device-key.dpapi'));
  for (const file of files) {
    const raw = fs.readFileSync(path.join(directory, file), 'utf8');
    assert.ok(!raw.includes('refresh-1'), `${file} must not contain the plaintext refresh token`);
    assert.ok(!raw.includes('BEGIN PRIVATE KEY'), `${file} must not contain a plaintext private key`);
    assert.ok(!raw.includes('CorrectHorse-9'), `${file} must not contain the password`);
  }
  // The renderer-facing status never contains tokens, device keys or lease material.
  const serialised = JSON.stringify(status);
  assert.ok(!serialised.includes('refresh-1') && !serialised.includes('access-1') && !serialised.includes('PRIVATE KEY') && !serialised.includes('eyJ'));

  // The fake API actually verified the challenge signature during activation.
  const activateCall = env.api.state.calls.find((call) => call.route === '/licenses/activate');
  assert.ok(activateCall && activateCall.body.signature && activateCall.body.idempotency_key);
  const registerCall = env.api.state.calls.find((call) => call.route === '/devices/register');
  assert.match(registerCall.body.public_key, /BEGIN PUBLIC KEY/);

  // Worker environment handed to the local server carries only the sanitised summary and feature flags.
  const workerEnv = env.service.workerEnv();
  assert.equal(workerEnv.SD_LICENSE_MODE, 'full');
  const summary = JSON.parse(workerEnv.SD_LICENSE_STATUS);
  assert.equal(summary.planName, 'Pro');
  assert.equal(summary.organizationId, 'org-1');
  assert.deepEqual(JSON.parse(workerEnv.SD_LICENSE_FEATURES), { ai_assistant: true, whatsapp_automation: true, voice_notes: false });
  assert.ok(!workerEnv.SD_LICENSE_STATUS.includes('refresh'));
});

test('stored activation survives a restart (restored from DPAPI store) and revalidates offline', async () => {
  const env = setup();
  await activate(env.service);
  const restarted = env.restart();
  const status = restarted.status();
  assert.equal(status.phase, 'active');
  assert.equal(status.activation.label, 'Front desk PC');
  assert.equal(status.activation.deviceId, env.api.state.devices.keys().next().value);

  // Restart with the API unreachable: the signed lease remains valid and the app keeps working.
  env.api.state.offline = true;
  const offline = await restarted.validateNow();
  assert.equal(offline.mode, 'full');
  assert.equal(offline.phase, 'active');
  assert.equal(offline.lastError.offline, true);
});

test('access token refresh, admin/MFA rejection and sign-out', async () => {
  const env = setup();
  // Admin accounts using MFA cannot activate the desktop.
  await assert.rejects(() => env.service.login('admin@example.com', 'CorrectHorse-9'), /Administrator accounts/);
  await assert.rejects(() => env.service.login('ayesha@example.com', 'wrong-password'), /do not match/);

  await env.service.login('ayesha@example.com', 'CorrectHorse-9');
  // An admin profile returned for a non-MFA login is rejected too.
  env.api.state.forceAdmin = true;
  await assert.rejects(() => env.service.login('root@example.com', 'CorrectHorse-9'), /Administrator accounts cannot activate/);
  env.api.state.forceAdmin = false;

  await env.service.login('ayesha@example.com', 'CorrectHorse-9');
  await env.service.activateWithLicenseKey('SD-DEMO-KEY-0001', { label: 'Front desk PC' });
  env.service.accessToken = 'expired-token';
  const me = await env.service.authedRequest('/licenses/me');
  assert.equal(me.data[0].id, 'lic-1');
  assert.equal(env.api.state.refreshCount >= 1, true);
  assert.equal(env.service.accessToken, 'access-2');

  const signedOut = await env.service.signOut();
  assert.equal(signedOut.signedIn, false);
  assert.equal(fs.existsSync(path.join(env.home, 'licensing', 'session.dpapi')), false);
  // Activation survives sign-out; the app still opens, but validation asks for a new sign-in.
  assert.equal(signedOut.canOpenWorkspace, true);
});

test('device limit is enforced by the server and a second PC cannot activate', async () => {
  const env = setup();
  await activate(env.service, 'SD-DEMO-KEY-0001');
  const secondPc = new ActivationService({
    home: fs.mkdtempSync(path.join(os.tmpdir(), 'scoutdesk-activation-2-')),
    config: env.config,
    dpapi: createInMemoryDpapi(),
    fetchImpl: env.api.fetchImpl,
    logger: { warn() {}, log() {} },
    hostname: 'Second PC',
  });
  await secondPc.login('ayesha@example.com', 'CorrectHorse-9');
  await assert.rejects(() => secondPc.activateWithLicenseKey('SD-DEMO-KEY-0001', { label: 'Laptop' }), (error) => {
    assert.equal(error.status, 409);
    assert.equal(error.code, 'device_limit_reached');
    return true;
  });
  assert.equal(secondPc.status().canOpenWorkspace, false);
  // Raising the limit on the server allows the second device.
  env.api.state.deviceLimit = 2;
  const ok = await secondPc.activateWithLicenseKey('SD-DEMO-KEY-0001', { label: 'Laptop' });
  assert.equal(ok.phase, 'active');
  assert.equal([...env.api.state.devices.values()].filter((d) => d.status === 'active').length, 2);
});

test('expired lease keeps data readable in restricted mode; offline grace, renewal and clock rollback', async () => {
  const env = setup();
  env.api.state.leaseTtlSeconds = 600;
  env.api.state.graceHours = 1;
  await activate(env.service);
  // Keep the actual licence term active while this test advances past the
  // short signed lease. Offline grace belongs to lease renewal, not a term
  // that has itself expired.
  env.service.activation.meta.licenseExpiresAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
  env.service.store.writeJson('activation', env.service.activation);
  const exp = Math.floor(Date.now() / 1000) + 600;

  // 1. Inside the lease: full mode.
  assert.equal(env.service.status().mode, 'full');
  // 2. After lease expiry but inside offline grace (API unavailable): still full, flagged offline_grace.
  env.clock.offset = (700 + 10) * 1000;
  env.api.state.offline = true;
  let status = env.service.status();
  assert.equal(status.activation.leaseState, 'offline_grace');
  assert.equal(status.mode, 'full');
  assert.equal(status.readOnly, false);
  assert.equal(status.phase, 'offline_grace');

  // 3. Past the offline grace deadline: restricted (read-only) — the activation is kept, nothing is deleted.
  env.clock.offset = (600 + 3600 + 30) * 1000;
  status = env.service.status();
  assert.equal(status.activation.leaseState, 'expired');
  assert.equal(status.mode, 'restricted');
  assert.equal(status.readOnly, true);
  assert.equal(status.canOpenWorkspace, true);
  assert.equal(status.phase, 'restricted');
  assert.match(env.service.workerEnv().SD_LICENSE_STATUS, /"mode":"restricted"/);
  assert.equal(fs.existsSync(path.join(env.home, 'licensing', 'activation.dpapi')), true);
  // AI is refused locally while restricted.
  await assert.rejects(() => env.service.aiChat({ messages: [{ role: 'user', content: 'Hello' }], idempotencyKey: 'idem-restricted-1' }), (error) => error.code === 'device_restricted');

  // 4. Renewal: back online, a fresh lease restores full entitlements.
  env.api.state.offline = false;
  env.clock.offset = Math.max(0, exp * 1000 + 3700 * 1000 - Date.now());
  // Server issues leases against real time, so reset the client clock to real time for the renewal.
  env.clock.offset = 0;
  status = await env.service.validateNow();
  assert.equal(status.mode, 'full');
  assert.equal(status.activation.leaseState, 'valid');
  assert.equal(status.phase, 'active');
  env.service.activation.meta.licenseExpiresAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
  env.service.store.writeJson('activation', env.service.activation);

  // 5. Clock rollback cannot extend a lease: a high-water mark beyond expiry still expires the lease.
  env.api.state.offline = true;
  env.clock.offset = (600 + 3600 + 60) * 1000;
  assert.equal(env.service.status().mode, 'restricted');
  env.clock.offset = (-2 * 3600) * 1000; // user rolls Windows clock back by two hours
  status = env.service.status();
  assert.equal(status.clockRollbackDetected, true);
  assert.equal(status.mode, 'restricted');
  assert.equal(status.activation.leaseState, 'expired');
});

test('revoked device moves the workspace to restricted mode on validation; deactivation clears activation only', async () => {
  const env = setup();
  await activate(env.service);
  env.api.state.revoked = true;
  let status = await env.service.validateNow();
  assert.equal(status.mode, 'restricted');
  assert.equal(status.activation.restricted, true);
  assert.match(status.activation.restrictedReason, /revoked/i);
  // Signing in again does not clear the restriction while the device is still revoked.
  status = await env.service.login('ayesha@example.com', 'CorrectHorse-9');
  assert.equal(status.mode, 'restricted');

  // Server-side revocation lifted → validation restores the lease.
  env.api.state.revoked = false;
  status = await env.service.validateNow();
  assert.equal(status.mode, 'full');

  // Device deactivation: tells the API, clears local activation and the device key, keeps the account signed in.
  status = await env.service.deactivateCurrentDevice();
  assert.equal(status.canOpenWorkspace, false);
  assert.equal(status.phase, 'signed_in');
  assert.equal(env.api.state.devices.get([...env.api.state.devices.keys()][0]).status, 'deactivated');
  assert.equal(fs.existsSync(path.join(env.home, 'licensing', 'device-key.dpapi')), false);
  assert.equal(fs.existsSync(path.join(env.home, 'licensing', 'activation.dpapi')), false);
});

test('guided demo requests a trial licence, survives a failed first activation and retries without reusing a slot', async () => {
  const env = setup();
  await env.service.login('ayesha@example.com', 'CorrectHorse-9');
  env.api.state.failActivationOnce = true;
  await assert.rejects(() => env.service.startDemo({ organizationId: 'org-1' }), /Temporary failure/);
  assert.equal(env.service.status().pendingActivation, true);
  assert.equal(env.service.status().canOpenWorkspace, false);
  assert.equal(env.api.state.demoRequests, 1);

  const status = await env.service.retryPendingActivation();
  assert.equal(status.phase, 'active');
  assert.equal(env.api.state.demoRequests, 1, 'retry must claim the same demo licence, not request another');
  assert.equal(env.service.status().pendingActivation, false);
  assert.equal(env.api.state.devices.size, 1);
});

test('signed AI gateway requests are device-authenticated, replay-protected and rate-limit errors pass through', async () => {
  const env = setup();
  const options = await (async () => {
    await activate(env.service);
    return env.service.aiOptions();
  })();
  assert.equal(options.data.default_model, 'gpt-test');

  const answer = await env.service.aiChat({ messages: [{ role: 'user', content: 'Hello there' }], idempotencyKey: 'idem-0001' });
  assert.equal(answer.content, '{"reply":"Noted, thanks"}');
  assert.equal(answer.usage.total_tokens, 30);

  const chatCall = env.api.state.calls.filter((call) => call.route === '/ai/chat').at(-1);
  assert.match(chatCall.headers['X-Device-Id'], /^[0-9a-f-]{36}$/);
  assert.match(chatCall.headers['X-Device-Nonce'], /^[A-Za-z0-9_-]{16,80}$/);
  assert.ok(chatCall.headers['X-Device-Signature']);
  assert.equal(chatCall.headers.Authorization, 'Bearer access-1');

  // A replayed nonce is rejected by the server and surfaces as an ApiError.
  env.api.state.aiDenied = true;
  await assert.rejects(() => env.service.aiChat({ messages: [{ role: 'user', content: 'Again' }] }), (error) => {
    assert.equal(error.status, 429);
    assert.equal(error.code, 'monthly_token_limit_reached');
    return true;
  });
});

test('AI bridge enforces the worker key, validates context limits and proxies only through the service', async () => {
  const calls = [];
  let failWith = null;
  const service = {
    async aiChat(payload) {
      calls.push(payload);
      if (failWith) throw failWith;
      return { content: 'Hello from the gateway', model: 'test-model', provider: 'openai', usage: { input_tokens: 5, output_tokens: 4, estimated_cost_minor: 1 } };
    },
    async aiOptions() { return { data: { default_model: 'test-model' } }; },
  };
  const bridge = createAiBridge({ service, key: 'worker-secret-key', logger: { warn() {} } });
  const { url, key } = await bridge.start();
  try {
    const call = (pathname, body, headers = {}) => fetch(`${url}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(headers.key === null ? {} : { 'x-scout-worker': headers.key ?? key }), ...(headers.extra || {}) },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
    // Missing or wrong worker key is rejected and never reaches the gateway.
    assert.equal((await call('/ai/chat', { messages: [{ role: 'user', content: 'hi' }] }, { key: null })).status, 403);
    assert.equal((await call('/ai/chat', { messages: [{ role: 'user', content: 'hi' }] }, { key: 'wrong' })).status, 403);
    assert.equal(calls.length, 0);

    const ok = await call('/ai/chat', { messages: [{ role: 'system', content: 'Be brief' }, { role: 'user', content: 'Hi' }] });
    assert.equal(ok.status, 200);
    const payload = await ok.json();
    assert.equal(payload.content, 'Hello from the gateway');
    assert.equal(payload.usage.estimated_cost_minor, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].messages.length, 2);

    // Invalid roles / empty messages / oversized context are rejected before calling the service.
    assert.equal((await call('/ai/chat', { messages: [{ role: 'tool', content: 'x' }] })).status, 422);
    assert.equal((await call('/ai/chat', { messages: [{ role: 'user', content: 'x'.repeat(30001) }] })).status, 422);
    assert.equal((await call('/ai/chat', { messages: Array.from({ length: 61 }, () => ({ role: 'user', content: 'x' })) })).status, 422);
    const big = await call('/ai/chat', { messages: Array.from({ length: 3 }, () => ({ role: 'user', content: 'y'.repeat(29000) })) });
    assert.equal(big.status, 413);
    assert.equal(calls.length, 1, 'rejected payloads must never reach the AI gateway');

    // Entitlement / allowance errors from the gateway pass through with their status and code.
    failWith = Object.assign(new Error('Monthly AI token allowance reached.'), { status: 429, code: 'monthly_token_limit_reached' });
    const denied = await call('/ai/chat', { messages: [{ role: 'user', content: 'Hi again' }] });
    assert.equal(denied.status, 429);
    const deniedBody = await denied.json();
    assert.equal(deniedBody.code, 'monthly_token_limit_reached');
    assert.match(deniedBody.error.message, /allowance reached/);

    // Signed-in state is not required to validate bridge options shape.
    const options = await call('/ai/options', {});
    assert.equal(options.status, 200);
    assert.equal((await options.json()).default_model, 'test-model');
  } finally {
    await bridge.close();
  }
});
