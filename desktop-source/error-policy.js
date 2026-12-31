// Shared public-error policy for the Scoutdesk local worker and its React UI.
// Internal errors are logged by the server, but users only ever see safe,
// generic messages. Keep this module free of Node-only imports so it can be
// bundled into the browser app as well as imported by server.js and tests.

export const GENERIC_SERVER_MESSAGE =
  "Something went wrong on this PC. Please try again.";
export const INVALID_REQUEST_MESSAGE = "Invalid request.";
export const NETWORK_MESSAGE =
  "Local workspace is unreachable. Make sure Scoutdesk is running, then try again.";
export const RESTRICTED_MESSAGE =
  "Scoutdesk is in restricted mode (read-only). Your local records are safe. Renew your plan in the customer portal or reconnect, then validate the licence to make changes.";

const INTERNAL_NAMES = new Set([
  "SqliteError",
  "SyntaxError",
  "TypeError",
  "ReferenceError",
  "RangeError",
  "URIError",
  "EvalError",
  "AssertionError",
]);

const INTERNAL_CODES = /^(SQLITE_|ERR_SQLITE|ERR_|E[A-Z]{2,}$)/;

const INTERNAL_TEXT = /(sqlite|sql\b|select\s+.+\s+from|insert\s+into|update\s+\w+\s+set|delete\s+from|create\s+table|drop\s+table|alter\s+table|pragma|constraint\s+failed|unique\s+constraint|foreign\s+key|no\s+such\s+(table|column|function|index)|syntax\s+error|database\s+is\s+locked|cannot\s+read\s+propert|is\s+not\s+defined|is\s+not\s+a\s+function|undefined\s+is\s+not|null\s+is\s+not|unexpected\s+token|json\s+parse|fetch\s+failed|getaddrinfo|econnrefused|econnreset|etimedout|eai_again|socket\s+hang\s+up|enotfound|enoent|eacces|eperm|eisdir|enotdir|emfile|enospc|ebusy|erofs|eloop|stack\s+trace|node_modules|node:internal|\bat\s+[\w.<>]+\s+\(|\.(?:js|cjs|mjs|jsx|ts|php):\d+|[a-z]:\\|\/(?:users|home|var|tmp|app|srv)\/|file:\/\/|internal\s+server|exception|traceback|<!doctype|<\?php|certificate|self[\s-]signed|openssl|unhandled|worker\s+error|sqlstate|pdoexception|queryexception|illuminate|vendor[\\/]|stack\s*trace|bad\s+gateway|gateway\s+timeout|connection\s+refused|access\s+denied\s+for\s+user|allowed\s+memory\s+size|maximum\s+execution\s+time|fatal\s+error|parse\s+error|warning:|deprecated:|no\s+query\s+results\s+for\s+model)/i;

const SAFE_CODE = /^[a-z][a-z0-9_]{1,40}$/i;

export function looksInternalMessage(value) {
  if (typeof value !== "string") return false;
  return INTERNAL_TEXT.test(value);
}

export function isSafePublicMessage(value) {
  if (typeof value !== "string") return false;
  const message = value.trim();
  if (!message || message.length > 300) return false;
  if (/[\u0000-\u001f\u007f]/.test(message)) return false;
  return !looksInternalMessage(message);
}

export function safeCode(value) {
  return typeof value === "string" && SAFE_CODE.test(value) ? value : undefined;
}

/**
 * Maps any thrown value from the local worker to a safe HTTP payload.
 * Safe validation/auth messages keep their 4xx status; everything technical
 * (SQLite, fs, Node codes, stack-looking text, 5xx) becomes a generic 500.
 */
export function publicError(err) {
  const name = String(err?.name || "");
  const rawCode = typeof err?.code === "string" ? err.code : "";
  const status = Number(err?.status);
  const message = typeof err?.message === "string" ? err.message : "";

  if (name === "SyntaxError" || err instanceof SyntaxError) {
    return {
      status: 400,
      body: { error: INVALID_REQUEST_MESSAGE, code: "invalid_request" },
    };
  }

  const internal =
    INTERNAL_NAMES.has(name) ||
    INTERNAL_CODES.test(rawCode) ||
    looksInternalMessage(message) ||
    (status >= 500 && status <= 599);

  if (!internal && status >= 400 && status <= 499 && isSafePublicMessage(message)) {
    const code = safeCode(rawCode);
    return {
      status,
      body: { error: message.trim(), ...(code ? { code } : {}) },
    };
  }

  if (!internal && isSafePublicMessage(message)) {
    const code = safeCode(rawCode);
    return {
      status: 400,
      body: { error: message.trim(), ...(code ? { code } : {}) },
    };
  }

  return {
    status: 500,
    body: { error: GENERIC_SERVER_MESSAGE, code: "internal_error" },
  };
}

/**
 * Client-side boundary for api() responses. Even if a response is malformed,
 * non-JSON or contains a leaked internal message, the UI receives safe text.
 */
export function publicClientError(status, data) {
  const numeric = Number(status) || 0;
  const code = safeCode(data?.code);
  const raw =
    data && typeof data === "object"
      ? typeof data.error === "string"
        ? data.error
        : typeof data.message === "string"
          ? data.message
          : ""
      : "";

  // A non-error status or missing payload means the response was malformed.
  if (numeric < 400 || !data || typeof data !== "object") {
    const error = new Error(GENERIC_SERVER_MESSAGE);
    error.status = numeric >= 400 ? numeric : 502;
    error.code = "invalid_response";
    return error;
  }

  if (numeric === 423) {
    return Object.assign(new Error(RESTRICTED_MESSAGE), {
      status: 423,
      code: code || "restricted_mode",
    });
  }

  // A low status carrying SQL/path/stack wording is a leak, not a user error.
  if (looksInternalMessage(raw) || INTERNAL_CODES.test(String(data?.code || ""))) {
    const error = new Error(GENERIC_SERVER_MESSAGE);
    error.status = numeric >= 500 ? numeric : 500;
    error.code = "internal_error";
    return error;
  }

  let message;
  if (numeric >= 500 || numeric === 0) {
    message = GENERIC_SERVER_MESSAGE;
  } else if (isSafePublicMessage(raw)) {
    message = raw.trim();
  } else if (numeric === 401) {
    message = "Please sign in again.";
  } else if (numeric === 403) {
    message = "You do not have permission to do that.";
  } else if (numeric === 404) {
    message = "That item is no longer available.";
  } else if (numeric === 413) {
    message = "That request is too large.";
  } else if (numeric === 429) {
    message = "Too many requests. Wait a moment and try again.";
  } else {
    message = "The request could not be completed. Check the details and try again.";
  }

  const error = new Error(message);
  error.status = numeric;
  if (code) error.code = code;
  return error;
}
