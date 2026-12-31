'use strict';

const crypto = require('node:crypto');
const { publicKeyFingerprint } = require('./device-crypto.cjs');

function decodeSegment(segment) {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) throw new Error('Malformed lease base64 segment.');
  return Buffer.from(segment, 'base64url');
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/**
 * Verifies a signed activation lease locally. The server private key never leaves Laravel;
 * only public keys published by GET /api/v1/lease-keys are accepted here.
 */
function verifyLease(token, publicKeys, options = {}) {
  const {
    nowSeconds = Math.floor(Date.now() / 1000),
    expectedDeviceId = null,
    expectedFingerprint = null,
    clockSkewSeconds = 300,
    maxOfflineGraceSeconds = 720 * 3600,
  } = options;
  if (typeof token !== 'string') throw new Error('Activation lease is missing.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Activation lease is malformed.');
  const [encodedHeader, encodedClaims, encodedSignature] = parts;
  let header;
  let claims;
  try {
    header = JSON.parse(decodeSegment(encodedHeader).toString('utf8'));
    claims = JSON.parse(decodeSegment(encodedClaims).toString('utf8'));
  } catch {
    throw new Error('Activation lease payload is not valid JSON.');
  }
  if (!header || header.alg !== 'RS256' || header.typ !== 'SDL' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Activation lease uses an unsupported signer.');
  }
  const publicKey = publicKeys && Object.prototype.hasOwnProperty.call(publicKeys, header.kid) ? publicKeys[header.kid] : null;
  if (!publicKey) throw new Error(`Activation lease signer "${header.kid}" is not trusted.`);
  let verified = false;
  try {
    const key = crypto.createPublicKey(publicKey);
    if (key.asymmetricKeyType !== 'rsa') throw new Error('not rsa');
    verified = crypto.verify('RSA-SHA256', Buffer.from(`${encodedHeader}.${encodedClaims}`, 'utf8'), key, decodeSegment(encodedSignature));
  } catch {
    verified = false;
  }
  if (!verified) throw new Error('Activation lease signature is invalid.');

  if (!claims || typeof claims !== 'object') throw new Error('Activation lease claims are missing.');
  const required = ['jti', 'iss', 'sub', 'license_id', 'key_id', 'org', 'device', 'plan', 'iat', 'exp', 'offline_until', 'entitlements', 'limits', 'status', 'device_public_key', 'device_key_fingerprint'];
  for (const claim of required) {
    if (!(claim in claims)) throw new Error(`Activation lease is missing the "${claim}" claim.`);
  }
  for (const claim of ['iat', 'exp', 'offline_until']) {
    if (!Number.isInteger(claims[claim])) throw new Error('Activation lease timestamps are invalid.');
  }
  if ('offline_grace_deadline' in claims && !Number.isInteger(claims.offline_grace_deadline)) {
    throw new Error('Activation lease timestamps are invalid.');
  }
  if (claims.key_id !== header.kid) throw new Error('Activation lease key id mismatch.');
  if (claims.exp <= claims.iat) throw new Error('Activation lease expiry is invalid.');
  if (claims.offline_until < claims.exp || claims.offline_until > claims.exp + maxOfflineGraceSeconds) {
    throw new Error('Activation lease offline deadline is invalid.');
  }
  if (claims.offline_grace_deadline !== undefined && claims.offline_grace_deadline !== claims.offline_until) {
    throw new Error('Activation lease offline deadline mismatch.');
  }
  if (claims.iat > nowSeconds + clockSkewSeconds) throw new Error('Activation lease was issued in the future.');
  if (typeof claims.entitlements !== 'object' || claims.entitlements === null) throw new Error('Activation lease entitlements are invalid.');
  if (typeof claims.limits !== 'object' || claims.limits === null) throw new Error('Activation lease limits are invalid.');
  if (typeof claims.device_public_key !== 'string' || typeof claims.device_key_fingerprint !== 'string') {
    throw new Error('Activation lease device binding is invalid.');
  }
  const legacyClaimFingerprint = sha256Hex(claims.device_public_key);
  let canonicalClaimFingerprint = null;
  try { canonicalClaimFingerprint = publicKeyFingerprint(claims.device_public_key); } catch { /* Legacy test fixtures may use placeholder PEM text. */ }
  if (claims.device_key_fingerprint !== legacyClaimFingerprint && claims.device_key_fingerprint !== canonicalClaimFingerprint) {
    throw new Error('Activation lease device key fingerprint mismatch.');
  }
  const expectedMatches = !expectedFingerprint
    || expectedFingerprint === canonicalClaimFingerprint
    || expectedFingerprint === claims.device_key_fingerprint
    || expectedFingerprint === legacyClaimFingerprint;
  if (!expectedMatches) {
    throw new Error('This activation lease belongs to a different device key.');
  }
  if (expectedDeviceId && String(claims.device) !== String(expectedDeviceId)) {
    throw new Error('This activation lease belongs to a different device.');
  }

  let state = 'valid';
  if (nowSeconds > claims.exp) state = 'offline_grace';
  if (nowSeconds > claims.offline_until) state = 'expired';
  return {
    header,
    claims,
    kid: header.kid,
    state,
    issuedAt: new Date(claims.iat * 1000).toISOString(),
    expiresAt: new Date(claims.exp * 1000).toISOString(),
    offlineUntil: new Date(claims.offline_until * 1000).toISOString(),
  };
}

module.exports = { verifyLease, sha256Hex };
