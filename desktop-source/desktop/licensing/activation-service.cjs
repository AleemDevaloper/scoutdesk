'use strict';

const os = require('node:os');
const path = require('node:path');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { loadConfig } = require('./config.cjs');
const { defaultDpapi } = require('./dpapi.cjs');
const { SecureStore } = require('./secure-store.cjs');
const { generateDeviceKeyPair, publicKeyFingerprint, signChallenge, isValidPublicKey } = require('./device-crypto.cjs');
const { verifyLease } = require('./lease-verifier.cjs');
const { ApiError, createApiClient } = require('./api-client.cjs');

const CLOCK_ROLLBACK_TOLERANCE_MS = 300000;
const KEY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * Main-process activation and licence service. Tokens, device keys and the signed lease
 * stay in the main process (or in DPAPI-protected files); renderer code only receives
 * the sanitised status returned by status().
 */
class ActivationService {
  constructor({
    home,
    config = loadConfig(),
    fetchImpl,
    dpapi,
    now = () => Date.now(),
    logger = console,
    hostname = os.hostname(),
  }) {
    if (!home) throw new Error('An application data directory is required.');
    this.home = home;
    this.config = config;
    this.now = now;
    this.logger = logger;
    this.hostname = hostname || 'Scoutdesk device';
    this.store = new SecureStore(path.join(home, 'licensing'), dpapi || defaultDpapi());
    this.api = createApiClient({ apiBase: config.apiBase, fetchImpl, timeoutMs: config.requestTimeoutMs });

    this.accessToken = null;
    this.refreshInFlight = null;
    this.deviceKey = null;
    this.session = null;
    this.activation = null;
    this.leaseKeys = {};
    this.keysFetchedAt = 0;
    this.account = null;
    this.organizations = [];
    this.lastError = null;
    this.listeners = new Set();

    this.loadLocalState();
  }

  loadLocalState() {
    const session = this.store.readJson('session');
    if (session && typeof session.refresh_token === 'string') {
      this.session = session;
      this.account = session.account || null;
      this.organizations = Array.isArray(session.organizations) ? session.organizations : [];
    }
    const activation = this.store.readJson('activation');
    if (activation && typeof activation.deviceId === 'string' && typeof activation.lease === 'string') {
      this.activation = activation;
    }
    const keyCache = this.store.readJson('lease-keys');
    if (keyCache && keyCache.keys && typeof keyCache.keys === 'object') {
      this.leaseKeys = keyCache.keys;
      this.keysFetchedAt = Number(keyCache.fetchedAt) || 0;
    }
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const status = this.status();
    for (const listener of this.listeners) {
      try {
        listener(status);
      } catch { /* Renderer listeners must never break licence validation. */ }
    }
  }

  loadDeviceKey() {
    if (this.deviceKey) return this.deviceKey;
    const privateKey = this.store.readText('device-key');
    if (!privateKey) return null;
    try {
      const publicKey = require('node:crypto').createPublicKey(privateKey).export({ type: 'spki', format: 'pem' });
      this.deviceKey = { privateKey, publicKey };
      return this.deviceKey;
    } catch {
      return null;
    }
  }

  ensureDeviceKey() {
    const existing = this.loadDeviceKey();
    if (existing) return existing;
    const pair = generateDeviceKeyPair();
    this.store.writeText('device-key', pair.privateKey);
    this.deviceKey = pair;
    return pair;
  }

  setRestriction(reason, code) {
    if (!this.activation) return;
    this.activation.restriction = {
      reason: String(reason || 'Licence validation was rejected.'),
      code: String(code || 'validation_rejected'),
      at: new Date(this.now()).toISOString(),
    };
    this.store.writeJson('activation', this.activation);
  }

  evaluateLocal() {
    if (!this.activation || !this.activation.lease || !this.activation.deviceId) {
      return {
        hasActivation: false,
        leaseState: 'missing',
        mode: 'restricted',
        reason: null,
        claims: null,
        disabledFeatures: [],
        clockRollbackDetected: false,
      };
    }
    const localNow = this.now();
    const previousHigh = Number(this.activation.highWater) || 0;
    const clockRollbackDetected = Boolean(this.activation.clockRollbackDetected)
      || (previousHigh > 0 && localNow < previousHigh - CLOCK_ROLLBACK_TOLERANCE_MS);
    // Remember the furthest wall-clock time this activation has ever been observed at. If the
    // Windows clock is later moved backwards, the lease is still evaluated at the high-water mark,
    // so rolling the clock back can never extend an expired lease or its offline grace period.
    let highWater = previousHigh;
    if (localNow > previousHigh + 60000) highWater = localNow;
    let dirty = highWater !== previousHigh;
    if (clockRollbackDetected && !this.activation.clockRollbackDetected) {
      this.activation.clockRollbackDetected = true;
      dirty = true;
    }
    if (dirty) {
      this.activation.highWater = highWater;
      try {
        this.store.writeJson('activation', this.activation);
      } catch { /* A read-only data folder must not stop the workspace from opening. */ }
    }
    const effectiveNowMs = Math.max(localNow, highWater);
    let verified;
    try {
      verified = verifyLease(this.activation.lease, this.leaseKeys, {
        nowSeconds: Math.floor(effectiveNowMs / 1000),
        expectedDeviceId: this.activation.deviceId,
        expectedFingerprint: this.activation.publicKey ? publicKeyFingerprint(this.activation.publicKey) : null,
      });
    } catch (error) {
      return {
        hasActivation: true,
        leaseState: 'invalid',
        mode: 'restricted',
        reason: `Stored activation could not be verified. Re-activate this device. (${error.message})`,
        claims: null,
        disabledFeatures: [],
        clockRollbackDetected,
      };
    }
    const restriction = this.activation.restriction;
    const recordedLicenseExpiry = Date.parse(this.activation.meta?.licenseExpiresAt || '');
    const recordedLicenseStatus = String(this.activation.meta?.licenseStatus || '').toLowerCase();
    const licenseExpired = Number.isFinite(recordedLicenseExpiry) && effectiveNowMs >= recordedLicenseExpiry;
    const licenseInactive = recordedLicenseStatus && !['active', 'trialing'].includes(recordedLicenseStatus);
    const leaseState = licenseExpired || licenseInactive ? 'license_expired' : verified.state;
    let mode = 'full';
    let reason = null;
    if (restriction) {
      mode = 'restricted';
      reason = restriction.reason;
    } else if (licenseExpired || licenseInactive) {
      mode = 'restricted';
      reason = 'The licence has expired or is no longer active. Sign in after renewal to restore access.';
    } else if (leaseState === 'expired') {
      mode = 'restricted';
      reason = 'The licence has expired and the signed offline grace period has ended. Connect to the internet and renew to restore full access.';
    }
    const disabledFeatures = Object.entries(verified.claims.entitlements || {})
      .filter(([, entry]) => !entry || entry.enabled !== true)
      .map(([feature]) => feature);
    return {
      hasActivation: true,
      leaseState,
      mode,
      reason,
      claims: verified.claims,
      issuedAt: verified.issuedAt,
      expiresAt: verified.expiresAt,
      offlineUntil: verified.offlineUntil,
      disabledFeatures,
      clockRollbackDetected,
    };
  }

  status() {
    const local = this.evaluateLocal();
    const hasActivation = Boolean(this.activation && local.hasActivation);
    const claims = local.claims;
    const pending = this.store.readJson('pending-license');
    let phase;
    if (!hasActivation) phase = this.session ? 'signed_in' : 'unactivated';
    else if (local.mode !== 'full') phase = 'restricted';
    else phase = local.leaseState === 'offline_grace' ? 'offline_grace' : 'active';
    const meta = this.activation?.meta || {};
    return {
      configured: true,
      apiBase: this.config.apiBase,
      renewalUrl: this.config.portalUrl,
      phase,
      mode: hasActivation ? local.mode : 'unactivated',
      canOpenWorkspace: hasActivation,
      readOnly: hasActivation && local.mode !== 'full',
      signedIn: Boolean(this.session),
      account: this.account ? { id: this.account.id || null, name: this.account.name || '', email: this.account.email || '' } : null,
      organizations: this.organizations.map((org) => ({ id: org.id, name: org.name, role: org.role })),
      pendingActivation: Boolean(pending && pending.license_key),
      pendingOrganizationId: pending?.organization_id || null,
      activation: hasActivation ? {
        deviceId: this.activation.deviceId,
        label: this.activation.label || null,
        licenseId: claims?.license_id || this.activation.licenseId || null,
        organizationId: claims?.org || this.activation.orgId || null,
        planId: claims?.plan || null,
        planName: meta.planName || null,
        status: claims?.status || null,
        supportLevel: claims?.support_level || 'standard',
        leaseState: local.leaseState,
        restricted: local.mode !== 'full',
        restrictedReason: local.reason,
        issuedAt: local.issuedAt || null,
        expiresAt: local.expiresAt || null,
        offlineUntil: local.offlineUntil || null,
        offlineGraceHours: claims?.policy?.offline_grace_hours ?? null,
        offlineGraceSource: claims?.policy?.source ?? null,
        clockRollbackDetected: Boolean(local.clockRollbackDetected),
        lastValidatedAt: this.activation.lastValidatedAt || null,
        serverTime: this.activation.serverTime || null,
        limits: claims?.limits || null,
        entitlements: claims?.entitlements || {},
        disabledFeatures: local.disabledFeatures || [],
        subscription: meta.subscription || null,
        licenseExpiresAt: meta.licenseExpiresAt || null,
      } : null,
      clockRollbackDetected: Boolean(local.clockRollbackDetected),
      lastError: this.lastError,
      nextValidationMinutes: this.config.validateIntervalMinutes,
    };
  }

  workerEnv() {
    const status = this.status();
    const activation = status.activation;
    const summary = {
      managed: Boolean(activation),
      mode: status.mode === 'full' ? 'full' : 'restricted',
      phase: status.phase,
      planName: activation?.planName || null,
      status: activation?.status || null,
      leaseState: activation?.leaseState || null,
      expiresAt: activation?.expiresAt || null,
      licenseExpiresAt: activation?.licenseExpiresAt || null,
      offlineUntil: activation?.offlineUntil || null,
      offlineGraceHours: activation?.offlineGraceHours ?? null,
      renewalUrl: status.renewalUrl,
      reason: activation?.restrictedReason || null,
      organizationId: activation?.organizationId || null,
      organizationName: activation ? (this.organizations.find((o) => o.id === activation.organizationId)?.name
        || this.activation?.meta?.organizationName || null) : null,
      accountEmail: status.account?.email || null,
      lastValidatedAt: activation?.lastValidatedAt || null,
      clockRollbackDetected: Boolean(status.clockRollbackDetected),
    };
    const features = {};
    for (const [name, entry] of Object.entries(activation?.entitlements || {})) {
      features[name] = Boolean(entry && entry.enabled === true);
    }
    return {
      SD_LICENSE_MODE: summary.mode,
      SD_LICENSE_STATUS: JSON.stringify(summary),
      SD_LICENSE_FEATURES: JSON.stringify(features),
    };
  }

  /** @returns {Promise<object>} sanitised status */
  async login(email, password) {
    if (!email || !password) throw new ApiError('Enter your email and password.', { status: 422, code: 'validation_error' });
    const result = await this.api.request('/auth/login', {
      method: 'POST',
      body: { email: String(email).trim(), password: String(password) },
    });
    if (result?.status === 'mfa_required') {
      throw new ApiError('Administrator accounts manage licences in the Scoutdesk web console. Desktop activation uses a customer account.', {
        status: 403,
        code: 'admin_mfa_not_supported',
      });
    }
    if (!result?.access_token || !result?.refresh_token) {
      throw new ApiError('Unexpected sign-in response from Scoutdesk.', { status: 502, code: 'unexpected_login_response' });
    }
    this.accessToken = result.access_token;
    let profile;
    try {
      profile = await this.api.request('/me', { token: this.accessToken });
    } catch (error) {
      this.accessToken = null;
      throw error;
    }
    if (profile?.admin) {
      this.accessToken = null;
      throw new ApiError('Administrator accounts cannot activate the desktop workspace.', { status: 403, code: 'admin_not_allowed' });
    }
    this.session = {
      refresh_token: result.refresh_token,
      account: profile?.user || null,
      organizations: Array.isArray(profile?.organizations) ? profile.organizations : [],
    };
    this.account = this.session.account;
    this.organizations = this.session.organizations;
    this.store.writeJson('session', this.session);
    this.lastError = null;
    if (this.activation) {
      try { await this.validateNow('account-change'); } catch { /* validateNow records the restriction */ }
    }
    this.emit();
    return this.status();
  }

  async register({ name, email, password, passwordConfirmation, organizationName }) {
    const result = await this.api.request('/auth/register', {
      method: 'POST',
      body: {
        name: String(name || '').trim(),
        email: String(email || '').trim(),
        password: String(password || ''),
        password_confirmation: String(passwordConfirmation ?? password ?? ''),
        organization_name: String(organizationName || '').trim(),
      },
    });
    this.emit();
    return {
      status: result?.status || 'verification_required',
      message: result?.message || 'Check your email to verify the account before signing in.',
      organization: result?.organization || null,
    };
  }

  async refreshSession() {
    if (!this.session?.refresh_token) {
      throw new ApiError('Sign in to continue.', { status: 401, code: 'signed_out' });
    }
    if (this.refreshInFlight) return this.refreshInFlight;
    this.refreshInFlight = (async () => {
      try {
        const result = await this.api.request('/auth/refresh', {
          method: 'POST',
          body: { refresh_token: this.session.refresh_token },
        });
        if (!result?.access_token || !result?.refresh_token) {
          throw new ApiError('Unexpected session refresh response.', { status: 502, code: 'unexpected_refresh_response' });
        }
        this.accessToken = result.access_token;
        this.session = { ...this.session, refresh_token: result.refresh_token };
        this.store.writeJson('session', this.session);
        return this.accessToken;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          this.accessToken = null;
          this.session = null;
          this.account = null;
          this.organizations = [];
          this.store.remove('session');
          if (this.activation) {
            this.setRestriction(error.message || 'Your session was revoked. Sign in again to validate this device.', error.code || 'session_revoked');
          }
        }
        throw error;
      } finally {
        this.refreshInFlight = null;
      }
    })();
    return this.refreshInFlight;
  }

  async authedRequest(route, options = {}) {
    if (!this.session?.refresh_token) {
      throw new ApiError('Sign in to continue.', { status: 401, code: 'signed_out' });
    }
    let token = this.accessToken || await this.refreshSession();
    try {
      return await this.api.request(route, { ...options, token });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && !options.retried) {
        this.accessToken = null;
        token = await this.refreshSession();
        return this.api.request(route, { ...options, token, retried: true });
      }
      throw error;
    }
  }

  async fetchLeaseKeys(force = false) {
    const fresh = Object.keys(this.leaseKeys).length > 0
      && Date.now() - this.keysFetchedAt < KEY_CACHE_TTL_MS;
    if (!force && fresh) return this.leaseKeys;
    try {
      const result = await this.api.request('/lease-keys');
      const keys = {};
      for (const item of Array.isArray(result?.data) ? result.data : []) {
        if (item && typeof item.kid === 'string' && typeof item.public_key === 'string' && (!item.algorithm || item.algorithm === 'RS256')) {
          keys[item.kid] = item.public_key;
        }
      }
      if (Object.keys(keys).length) {
        this.leaseKeys = keys;
        this.keysFetchedAt = Date.now();
        this.store.writeJson('lease-keys', { keys, fetchedAt: this.keysFetchedAt, activeKid: result?.active_kid || null });
      }
      return this.leaseKeys;
    } catch (error) {
      if (Object.keys(this.leaseKeys).length) return this.leaseKeys;
      throw error;
    }
  }

  async verifyLeaseWithKeys(lease, { deviceId, publicKey, serverTime }) {
    const localNow = this.now();
    const serverEpoch = Date.parse(serverTime || '') || 0;
    const previousHigh = Number(this.activation?.highWater) || 0;
    const effectiveNowMs = Math.max(localNow, previousHigh, serverEpoch);
    const fingerprint = publicKeyFingerprint(publicKey);
    const options = {
      nowSeconds: Math.floor(effectiveNowMs / 1000),
      expectedDeviceId: deviceId,
      expectedFingerprint: fingerprint,
    };
    let keys = await this.fetchLeaseKeys(false);
    try {
      return verifyLease(lease, keys, options);
    } catch (firstError) {
      try {
        keys = await this.fetchLeaseKeys(true);
        return verifyLease(lease, keys, options);
      } catch {
        throw firstError;
      }
    }
  }

  acceptLease(lease, serverTime, { deviceId, publicKey, label, serverClockRollback = false }) {
    return this.verifyLeaseWithKeys(lease, { deviceId, publicKey, serverTime }).then((verified) => {
      const localNow = this.now();
      const serverEpoch = Date.parse(serverTime || '') || 0;
      const previousHigh = Number(this.activation?.highWater) || 0;
      const localRollback = previousHigh > 0 && localNow < previousHigh - CLOCK_ROLLBACK_TOLERANCE_MS;
      // A freshly validated lease comes from the server, so its server time is trusted and resets the
      // high-water mark (a one-off clock rollback is still flagged on the activation).
      const highWater = Math.max(localNow, serverEpoch || 0);
      const previousMeta = this.activation?.meta || {};
      this.activation = {
        deviceId,
        label: label || this.activation?.label || 'Scoutdesk device',
        licenseId: verified.claims.license_id,
        orgId: verified.claims.org,
        publicKey,
        lease,
        lastValidatedAt: new Date(localNow).toISOString(),
        serverTime: serverTime || null,
        highWater,
        restriction: null,
        clockRollbackDetected: Boolean(serverClockRollback || localRollback),
        meta: previousMeta,
      };
      this.store.writeJson('activation', this.activation);
      return verified;
    });
  }

  async refreshMeta() {
    if (!this.activation) return;
    try {
      const licenses = await this.authedRequest('/licenses/me');
      const licenseRow = (Array.isArray(licenses?.data) ? licenses.data : [])
        .find((item) => String(item.id) === String(this.activation.licenseId)) || null;
      let subscription = null;
      try {
        const subscriptions = await this.authedRequest('/subscriptions/me');
        const rows = (Array.isArray(subscriptions?.data) ? subscriptions.data : [])
          .filter((item) => String(item.organization_id) === String(this.activation.orgId));
        subscription = rows.find((item) => ['active', 'trialing', 'grace_period', 'past_due', 'cancelled'].includes(item.status)) || rows[0] || null;
      } catch { /* Trial or standalone licences do not need a subscription row. */ }
      const org = this.organizations.find((item) => item.id === this.activation.orgId);
      this.activation.meta = {
        planName: licenseRow?.plan || this.activation.meta?.planName || null,
        licenseStatus: licenseRow?.status || null,
        licenseExpiresAt: licenseRow?.expires_at || null,
        organizationName: org?.name || this.activation.meta?.organizationName || null,
        subscription: subscription ? {
          id: subscription.id,
          plan: subscription.plan || null,
          status: subscription.status || null,
          billingInterval: subscription.billing_interval || null,
          periodEndsAt: subscription.period_ends_at || null,
          cancelledAt: subscription.cancelled_at || null,
        } : (this.activation.meta?.subscription || null),
      };
      this.store.writeJson('activation', this.activation);
    } catch { /* Display metadata is best-effort; the signed lease remains authoritative. */ }
  }

  async activateWithLicenseKey(licenseKey, { label } = {}) {
    const key = String(licenseKey || '').trim();
    if (!key) throw new ApiError('Enter your licence key.', { status: 422, code: 'validation_error' });
    await this.authedRequest('/licenses/redeem', { method: 'POST', body: { license_key: key } });
    return this.registerAndActivate({ license_key: key }, label);
  }

  async activateForSignedInAccount({ label } = {}) {
    if (!this.session?.refresh_token) throw new ApiError('Sign in first to activate this device.', { status: 401, code: 'signed_out' });
    const response = await this.authedRequest('/licenses/me');
    const now = this.now();
    const candidates = (Array.isArray(response?.data) ? response.data : [])
      .filter((license) => ['active', 'trialing'].includes(String(license.status || '').toLowerCase()))
      .filter((license) => {
        const starts = license.starts_at ? Date.parse(license.starts_at) : 0;
        const expires = license.expires_at ? Date.parse(license.expires_at) : Infinity;
        return (!Number.isFinite(starts) || starts <= now) && (!Number.isFinite(expires) || expires > now);
      })
      .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));
    if (!candidates.length) {
      throw new ApiError('No active license is assigned to this account. Ask your organization administrator to assign or renew a license.', { status: 403, code: 'license_unavailable' });
    }
    let lastError = null;
    for (const license of candidates) {
      try {
        return await this.registerAndActivate({ license_id: license.id }, label);
      } catch (error) {
        lastError = error;
        if (error instanceof ApiError && (error.code === 'network_error' || error.status === 0 || error.status >= 500)) throw error;
      }
    }
    throw lastError || new ApiError('No assigned license could activate this device.', { status: 403, code: 'license_unavailable' });
  }

  async registerAndActivate(licenseBinding, label) {
    const deviceLabel = String(label || '').trim().slice(0, 160) || this.hostname || 'Scoutdesk device';
    const deviceKey = this.ensureDeviceKey();
    const registered = await this.authedRequest('/devices/register', {
      method: 'POST',
      body: { ...licenseBinding, public_key: deviceKey.publicKey, label: deviceLabel },
    });
    if (!registered?.device_id || !registered?.challenge_id || !registered?.challenge) {
      throw new ApiError('The Scoutdesk service returned an incomplete device registration.', { status: 502, code: 'unexpected_device_response' });
    }
    const signature = signChallenge(deviceKey.privateKey, registered.challenge);
    const activated = await this.authedRequest('/licenses/activate', {
      method: 'POST',
      body: {
        device_id: registered.device_id,
        challenge_id: registered.challenge_id,
        challenge: registered.challenge,
        signature,
        idempotency_key: randomUUID(),
      },
    });
    await this.acceptLease(activated?.lease, activated?.server_time, {
      deviceId: registered.device_id,
      publicKey: deviceKey.publicKey,
      label: deviceLabel,
    });
    this.store.remove('pending-license');
    this.lastError = null;
    await this.refreshMeta();
    this.emit();
    return this.status();
  }

  async startDemo({ organizationId, label } = {}) {
    if (!this.session?.refresh_token) throw new ApiError('Sign in first to start a demo.', { status: 401, code: 'signed_out' });
    const orgId = organizationId || this.organizations[0]?.id;
    if (!orgId) throw new ApiError('Choose an organization for the demo.', { status: 422, code: 'validation_error' });
    const pending = this.store.readJson('pending-license');
    if (pending?.license_key && String(pending.organization_id) === String(orgId)) {
      return this.activateWithLicenseKey(pending.license_key, { label: label || pending.label });
    }
    const created = await this.authedRequest('/trials/request', {
      method: 'POST',
      body: { organization_id: orgId },
    });
    if (!created?.license_key) {
      throw new ApiError('The Scoutdesk service did not return a demo licence key.', { status: 502, code: 'unexpected_trial_response' });
    }
    const deviceLabel = String(label || '').trim().slice(0, 160) || this.hostname || 'Scoutdesk device';
    this.store.writeJson('pending-license', {
      license_key: created.license_key,
      organization_id: orgId,
      label: deviceLabel,
      created_at: new Date(this.now()).toISOString(),
    });
    this.emit();
    return this.activateWithLicenseKey(created.license_key, { label: deviceLabel });
  }

  async retryPendingActivation() {
    const pending = this.store.readJson('pending-license');
    if (!pending?.license_key) throw new ApiError('There is no pending activation to retry.', { status: 404, code: 'no_pending_activation' });
    return this.activateWithLicenseKey(pending.license_key, { label: pending.label });
  }

  /**
   * Sends a request to the Laravel AI gateway authenticated by the customer session and a
   * registered-device signature. Provider credentials never exist on this machine.
   */
  async signedDeviceRequest(pathname, { method = 'POST', body } = {}) {
    if (!this.session?.refresh_token) throw new ApiError('Sign in to your Scoutdesk account to use AI features.', { status: 401, code: 'signed_out' });
    if (!this.activation?.deviceId) throw new ApiError('Activate this device before using AI features.', { status: 403, code: 'device_not_activated' });
    const local = this.evaluateLocal();
    if (local.mode !== 'full') {
      throw new ApiError(local.reason || 'This device is in restricted mode. Renew your licence and validate again to use AI features.', { status: 403, code: 'device_restricted' });
    }
    const key = this.loadDeviceKey();
    if (!key) throw new ApiError('The device key is missing. Re-activate this device.', { status: 403, code: 'device_key_missing' });
    const rawBody = body === undefined ? '' : JSON.stringify(body);
    const timestamp = String(Math.floor(this.now() / 1000));
    const nonce = randomBytes(24).toString('base64url');
    const basePath = new URL(this.config.apiBase).pathname.replace(/\/+$/, '');
    const signedPath = `${basePath}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
    const bodyHash = createHash('sha256').update(rawBody, 'utf8').digest('hex');
    const message = [String(method).toUpperCase(), signedPath, timestamp, nonce, bodyHash].join('\n');
    const signature = require('node:crypto').sign('RSA-SHA256', Buffer.from(message, 'utf8'), key.privateKey).toString('base64');
    return this.authedRequest(pathname, {
      method,
      rawBody,
      headers: {
        'X-Device-Id': this.activation.deviceId,
        'X-Device-Timestamp': timestamp,
        'X-Device-Nonce': nonce,
        'X-Device-Signature': signature,
      },
    });
  }

  async aiOptions() {
    return this.signedDeviceRequest('/ai/options', { method: 'POST', body: {} });
  }

  async aiChat({ messages, model, maxTokens, temperature, idempotencyKey } = {}) {
    const body = {
      messages: Array.isArray(messages) ? messages : [],
      idempotency_key: idempotencyKey || `desk-${randomUUID()}`,
    };
    if (model) body.model = String(model);
    if (Number.isFinite(Number(maxTokens)) && Number(maxTokens) >= 16) body.max_tokens = Math.min(8192, Math.round(Number(maxTokens)));
    if (temperature !== undefined && temperature !== null && Number.isFinite(Number(temperature))) body.temperature = Math.max(0, Math.min(2, Number(temperature)));
    const result = await this.signedDeviceRequest('/ai/chat', { method: 'POST', body });
    return result?.data || null;
  }

  async validateNow() {
    if (!this.activation?.deviceId || !this.activation?.lease) {
      this.emit();
      return this.status();
    }
    const preferred = this.loadDeviceKey();
    if (!preferred) {
      this.setRestriction('The device key is missing. Re-activate this device.', 'device_key_missing');
      this.emit();
      return this.status();
    }
    try {
      const challenge = await this.authedRequest(`/devices/${encodeURIComponent(this.activation.deviceId)}/challenge`, {
        method: 'POST',
        query: { purpose: 'validate' },
      });
      if (!challenge?.id || !challenge?.value) {
        throw new ApiError('The Scoutdesk service returned an incomplete validation challenge.', { status: 502, code: 'unexpected_challenge_response' });
      }
      const signature = signChallenge(preferred.privateKey, challenge.value);
      const validated = await this.authedRequest('/licenses/validate', {
        method: 'POST',
        body: {
          device_id: this.activation.deviceId,
          challenge_id: challenge.id,
          challenge: challenge.value,
          signature,
          client_timestamp: Math.floor(this.now() / 1000),
        },
      });
      await this.acceptLease(validated?.lease, validated?.server_time, {
        deviceId: this.activation.deviceId,
        publicKey: preferred.publicKey,
        label: this.activation.label,
        serverClockRollback: Boolean(validated?.clock_rollback_detected),
      });
      this.lastError = null;
      await this.refreshMeta();
    } catch (error) {
      const offlineSafe = error instanceof ApiError
        && (error.code === 'network_error' || error.code === 'signed_out' || error.status === 0 || error.status >= 500);
      if (!offlineSafe) {
        this.setRestriction(error.message || 'Licence validation was rejected by the Scoutdesk service.', error.code || 'validation_rejected');
      }
      this.lastError = {
        code: error.code || 'validation_failed',
        message: error.message || 'Licence validation could not reach the Scoutdesk service.',
        offline: offlineSafe,
      };
    }
    this.emit();
    return this.status();
  }

  async deactivateCurrentDevice() {
    if (!this.activation?.deviceId) return this.status();
    const deviceId = this.activation.deviceId;
    try {
      if (this.session?.refresh_token) {
        const key = this.loadDeviceKey();
        if (key) {
          const challenge = await this.authedRequest(`/devices/${encodeURIComponent(deviceId)}/challenge`, {
            method: 'POST',
            query: { purpose: 'deactivate' },
          });
          const signature = signChallenge(key.privateKey, challenge.value);
          await this.authedRequest(`/licenses/deactivate/${encodeURIComponent(deviceId)}`, {
            method: 'POST',
            body: {
              challenge_id: challenge.id,
              challenge: challenge.value,
              signature,
              idempotency_key: randomUUID(),
            },
          });
        }
      }
    } catch (error) {
      const unreachable = error instanceof ApiError && (error.code === 'network_error' || error.status === 0 || error.status >= 500);
      if (unreachable) throw error;
      // A device that is already revoked or no longer exists on the server can still be cleared locally.
    }
    this.store.remove('activation');
    this.store.remove('device-key');
    this.activation = null;
    this.deviceKey = null;
    this.lastError = null;
    this.emit();
    return this.status();
  }

  async signOut() {
    try {
      if (this.session?.refresh_token) {
        if (!this.accessToken) await this.refreshSession().catch(() => null);
        if (this.accessToken) await this.api.request('/auth/logout', { method: 'POST', token: this.accessToken, body: {} });
      }
    } catch { /* Local sign-out always proceeds. */ }
    this.accessToken = null;
    this.session = null;
    this.account = null;
    this.organizations = [];
    this.store.remove('session');
    this.emit();
    return this.status();
  }
}

module.exports = { ActivationService, ApiError, CLOCK_ROLLBACK_TOLERANCE_MS };
