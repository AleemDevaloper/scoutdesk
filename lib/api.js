const clientApi = typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_SCOUTDESK_API : '';
const serverApi = typeof process !== 'undefined' ? process.env.SCOUTDESK_API_URL : '';
export const API_BASE = (clientApi || serverApi || 'http://127.0.0.1:9000/api/v1').replace(/\/+$/, '');

const ACCESS_KEY = 'sd_access';
const REFRESH_KEY = 'sd_refresh';

export function getAccessToken() {
  if (typeof window === 'undefined') return '';
  try { return window.sessionStorage.getItem(ACCESS_KEY) || ''; } catch { return ''; }
}

export function getRefreshToken() {
  if (typeof window === 'undefined') return '';
  try { return window.sessionStorage.getItem(REFRESH_KEY) || ''; } catch { return ''; }
}

export function setSession(tokens) {
  if (typeof window === 'undefined') return;
  try {
    if (tokens?.access_token) window.sessionStorage.setItem(ACCESS_KEY, tokens.access_token);
    if (tokens?.refresh_token) window.sessionStorage.setItem(REFRESH_KEY, tokens.refresh_token);
  } catch { /* Storage can be disabled by privacy settings; the session then lasts for this page view. */ }
}

export function clearSession() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ACCESS_KEY);
    window.sessionStorage.removeItem(REFRESH_KEY);
  } catch { /* ignore */ }
}

export class ApiError extends Error {
  constructor(message, status = 0, code = '', payload = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

function errorMessage(payload, status) {
  if (payload?.error?.message) return payload.error.message;
  if (typeof payload?.message === 'string' && payload.message) return payload.message;
  if (status === 429) return 'Too many requests. Please wait a minute and try again.';
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to do that.';
  if (status === 404) return 'That record could not be found.';
  if (status >= 500) return 'The service is temporarily unavailable. Please try again.';
  return `Request failed (${status}).`;
}

async function parseResponse(response) {
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { message: text.slice(0, 400) }; }
}

async function rawRequest(path, { method = 'GET', body, token = '', organizationId = '' } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(organizationId ? { 'X-Organization-Id': organizationId } : {}),
      },
      ...(body !== undefined ? { body: isForm ? body : JSON.stringify(body) } : {}),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('Cannot reach the Scoutdesk API. Check that the backend is running and try again.', 0, 'network_error');
  }
  const payload = await parseResponse(response);
  return { response, payload };
}

/**
 * Calls the Laravel API with the current customer/admin session.
 * A 401 triggers one rotating refresh attempt; a failed refresh clears the session.
 * `organizationId` selects the active customer organisation (sent as X-Organization-Id).
 * `body` may be a plain object (JSON) or FormData (multipart upload, used for installer releases).
 */
export async function apiRequest(path, { method = 'GET', body, auth = true, retry = true, organizationId = '' } = {}) {
  const token = auth ? getAccessToken() : '';
  const { response, payload } = await rawRequest(path, { method, body, token, organizationId });
  if (response.ok) return payload;

  if (response.status === 401 && auth && retry && getRefreshToken()) {
    const refresh = getRefreshToken();
    const refreshed = await rawRequest('/auth/refresh', { method: 'POST', body: { refresh_token: refresh } });
    if (refreshed.response.ok && refreshed.payload?.access_token) {
      setSession(refreshed.payload);
      return apiRequest(path, { method, body, auth, retry: false, organizationId });
    }
    clearSession();
    throw new ApiError('Your session has expired. Please sign in again.', 401, 'session_expired', refreshed.payload);
  }

  if (response.status === 401 && auth) clearSession();
  throw new ApiError(errorMessage(payload, response.status), response.status, payload?.error?.code || '', payload);
}

export async function logoutSession() {
  try {
    if (getAccessToken()) await apiRequest('/auth/logout', { method: 'POST', body: {} });
  } catch { /* Local sign-out still proceeds if the network is unavailable. */ }
  clearSession();
}

/**
 * Server-side helper for the public plan catalog. It never throws so marketing pages
 * remain available (with an honest unavailable note) when the API is down.
 */
export async function getPublicPlans() {
  try {
    const response = await fetch(`${API_BASE}/plans`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return { plans: [], live: false, checkout: { online_checkout: false, gateways: [] } };
    const json = await response.json();
    return {
      plans: Array.isArray(json?.data) ? json.data : [],
      live: true,
      checkout: {
        online_checkout: Boolean(json?.meta?.online_checkout),
        gateways: Array.isArray(json?.meta?.gateways) ? json.meta.gateways : [],
      },
    };
  } catch {
    return { plans: [], live: false, checkout: { online_checkout: false, gateways: [] } };
  }
}

export function rowsOf(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}
