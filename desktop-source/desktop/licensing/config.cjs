'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FALLBACK = {
  apiBase: 'http://127.0.0.1:4901/api/v1',
  portalUrl: 'http://localhost:3000/portal',
  channel: 'stable',
  validateIntervalMinutes: 15,
  requestTimeoutMs: 15000,
};

function normaliseUrl(value, label) {
  let parsed;
  try {
    parsed = new URL(String(value));
  } catch {
    throw new Error(`${label} is not a valid URL.`);
  }
  const local = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && local)) {
    throw new Error(`${label} must use HTTPS outside local development.`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

function loadConfig({ env = process.env, configPath = path.join(__dirname, '..', 'cloud-config.json') } = {}) {
  let fileConfig = {};
  try {
    fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch { /* Bundled defaults are used when the optional file is absent. */ }
  const merged = { ...FALLBACK, ...fileConfig };
  const apiBase = env.SCOUT_API_BASE || merged.apiBase;
  const portalUrl = env.SCOUT_PORTAL_URL || merged.portalUrl;
  const channel = String(env.SCOUT_CHANNEL || merged.channel || 'stable').toLowerCase();
  const validateIntervalMinutes = Number(env.SCOUT_VALIDATE_INTERVAL_MINUTES || merged.validateIntervalMinutes || 15);
  const requestTimeoutMs = Number(env.SCOUT_API_TIMEOUT_MS || merged.requestTimeoutMs || 15000);
  return {
    apiBase: normaliseUrl(apiBase, 'Scoutdesk API base URL'),
    portalUrl: normaliseUrl(portalUrl, 'Scoutdesk portal URL'),
    channel: ['stable', 'beta'].includes(channel) ? channel : 'stable',
    validateIntervalMinutes: Math.min(1440, Math.max(1, Number.isFinite(validateIntervalMinutes) ? validateIntervalMinutes : 15)),
    requestTimeoutMs: Math.min(60000, Math.max(1000, Number.isFinite(requestTimeoutMs) ? requestTimeoutMs : 15000)),
    apiConfigured: Boolean(env.SCOUT_API_BASE || fileConfig.apiBase),
  };
}

module.exports = { loadConfig, normaliseUrl, FALLBACK };
