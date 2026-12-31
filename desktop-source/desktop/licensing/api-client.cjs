'use strict';

class ApiError extends Error {
  constructor(message, { status = 0, code = '', payload = null, requestId = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
    this.requestId = requestId;
  }
}

function createApiClient({ apiBase, fetchImpl = globalThis.fetch, timeoutMs = 15000 }) {
  if (typeof fetchImpl !== 'function') throw new Error('A fetch implementation is required.');
  const base = String(apiBase).replace(/\/+$/, '');

  async function request(path, { method = 'GET', token = '', body, rawBody, headers = {}, query, timeoutMs: timeout = timeoutMs } = {}) {
    let url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
    if (query && Object.keys(query).length) {
      const qs = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== '') qs.set(key, String(value));
      }
      url += `?${qs.toString()}`;
    }
    const payload = rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined;
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          Accept: 'application/json',
          ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        ...(payload !== undefined ? { body: payload } : {}),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new ApiError(timedOut ? 'The Scoutdesk service timed out. Check your connection and try again.' : 'Cannot reach the Scoutdesk service. Check your internet connection and try again.', {
        status: 0,
        code: 'network_error',
        payload: null,
      });
    }
    const text = await response.text();
    let parsed = {};
    let parsedOk = false;
    if (text) {
      try {
        parsed = JSON.parse(text);
        parsedOk = Boolean(parsed && typeof parsed === 'object');
      } catch {
        parsedOk = false;
      }
    }
    if (!response.ok) {
      const error = parsed && typeof parsed.error === 'object' ? parsed.error : {};
      const validation = parsed?.errors && typeof parsed.errors === 'object'
        ? Object.values(parsed.errors).flat().filter(Boolean)[0]
        : null;
      // Never surface a raw HTML/proxy body or unparseable text to the user.
      const message = parsedOk
        ? (error.message || (typeof parsed.message === 'string' && parsed.message) || validation || `Scoutdesk service request failed (${response.status}).`)
        : `Scoutdesk service returned an unexpected response (${response.status}). Please try again.`;
      throw new ApiError(String(message), {
        status: response.status,
        code: String(error.code || (response.status === 422 ? 'validation_error' : response.status === 429 ? 'rate_limited' : `http_${response.status}`)),
        payload: parsedOk ? parsed : null,
        requestId: error.request_id || response.headers.get('x-request-id') || null,
      });
    }
    if (!parsedOk) {
      throw new ApiError('Scoutdesk service returned an unexpected response. Please try again.', {
        status: 502,
        code: 'invalid_response',
        payload: null,
      });
    }
    return parsed;
  }

  return { request };
}

module.exports = { ApiError, createApiClient };
