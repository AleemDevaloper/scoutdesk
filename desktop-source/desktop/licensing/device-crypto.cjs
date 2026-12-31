'use strict';

const crypto = require('node:crypto');

function generateDeviceKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKey, privateKey };
}

function publicKeyFingerprint(publicKeyPem) {
  // Fingerprint the canonical SubjectPublicKeyInfo bytes, not PEM presentation text.
  // PHP/OpenSSL and Node can serialize the same key with different line endings.
  const key = crypto.createPublicKey(String(publicKeyPem));
  if (key.asymmetricKeyType !== 'rsa') throw new Error('Device public key must be RSA.');
  return crypto.createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex');
}

function signChallenge(privateKeyPem, challenge) {
  return crypto.sign('RSA-SHA256', Buffer.from(String(challenge), 'utf8'), privateKeyPem).toString('base64');
}

function isValidPublicKey(publicKeyPem) {
  try {
    const key = crypto.createPublicKey(publicKeyPem);
    return key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails?.modulusLength >= 2048;
  } catch {
    return false;
  }
}

module.exports = { generateDeviceKeyPair, publicKeyFingerprint, signChallenge, isValidPublicKey };
