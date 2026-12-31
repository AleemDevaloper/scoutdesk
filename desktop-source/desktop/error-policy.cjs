// Public-error policy for the Electron shell (CommonJS).
// Activation/update failures can originate in Node, Windows DPAPI or the
// licensing API. Only safe user-facing messages are passed over IPC.

const GENERIC_MESSAGE = "Something went wrong. Please try again.";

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

function safeCode(value) {
  return typeof value === "string" && SAFE_CODE.test(value) ? value : "error";
}

function looksInternalMessage(value) {
  return typeof value === "string" && INTERNAL_TEXT.test(value);
}

function isSafeMessage(value) {
  if (typeof value !== "string") return false;
  const message = value.trim();
  if (!message || message.length > 300) return false;
  if (/[\u0000-\u001f\u007f]/.test(message)) return false;
  return !looksInternalMessage(message);
}

function publicActivationError(error) {
  const status = Number(error?.status) || 0;
  const code = safeCode(error?.code);
  const message = typeof error?.message === "string" ? error.message.trim() : "";
  const internal =
    INTERNAL_NAMES.has(error?.name) ||
    INTERNAL_CODES.test(String(error?.code || "")) ||
    (status >= 500 && status <= 599) ||
    !isSafeMessage(message);

  if (internal) {
    // Keep network errors friendly; everything else becomes generic.
    if (code === "network_error" && isSafeMessage(message)) {
      return { code, status: 0, message };
    }
    return { code: "error", status: status >= 400 && status < 500 ? status : 0, message: GENERIC_MESSAGE };
  }

  return { code, status, message };
}

function sanitizeActivationStatus(status) {
  if (!status || typeof status !== "object" || !status.lastError) return status;
  const safe = publicActivationError({
    name: "Error",
    code: status.lastError.code,
    status: 0,
    message: status.lastError.message,
  });
  return {
    ...status,
    lastError: {
      ...status.lastError,
      code: safe.code,
      message: safe.message,
    },
  };
}

module.exports = {
  GENERIC_MESSAGE,
  INTERNAL_TEXT,
  isSafeMessage,
  looksInternalMessage,
  publicActivationError,
  sanitizeActivationStatus,
};
