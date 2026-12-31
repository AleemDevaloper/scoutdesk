const test = require("node:test");
const assert = require("node:assert/strict");
const {
  GENERIC_MESSAGE,
  publicActivationError,
  sanitizeActivationStatus,
} = require("./error-policy.cjs");

test("activation IPC keeps safe user errors", () => {
  const safe = publicActivationError(
    Object.assign(new Error("Enter your licence key."), { status: 422, code: "validation_error" }),
  );
  assert.deepEqual(safe, { code: "validation_error", status: 422, message: "Enter your licence key." });
});

test("activation IPC hides internal, filesystem and upstream errors", () => {
  for (const err of [
    Object.assign(new Error("ENOENT: no such file or directory, open 'C:\\Users\\demo\\AppData\\activate.json'"), { code: "ENOENT" }),
    Object.assign(new Error("DPAPI decrypt failed: 0x80090020 at dpapi.cjs:44"), { code: "ERR_DPAPI" }),
    new TypeError("Cannot read properties of undefined (reading 'status')"),
    Object.assign(new Error("<!DOCTYPE html><html>502 Bad Gateway</html>"), { status: 502, code: "http_502" }),
    Object.assign(new Error("SQLITE_CONSTRAINT: UNIQUE constraint failed"), { code: "SQLITE_CONSTRAINT" }),
    Object.assign(new Error("SQLSTATE[HY000] [2002] Connection refused"), { status: 502, code: "http_502" }),
  ]) {
    const result = publicActivationError(err);
    assert.equal(result.code, "error");
    assert.equal(result.message, GENERIC_MESSAGE);
    assert.equal(/\.cjs|ENOENT|DPAPI|SQLITE|DOCTYPE|undefined/.test(JSON.stringify(result)), false);
  }
});

test("activation IPC preserves friendly network error", () => {
  const result = publicActivationError(
    Object.assign(new Error("Cannot reach the Scoutdesk service. Check your internet connection and try again."), {
      status: 0,
      code: "network_error",
    }),
  );
  assert.equal(result.code, "network_error");
  assert.match(result.message, /Cannot reach the Scoutdesk service/);
});

test("activation status sanitizes persisted lastError before it reaches the UI", () => {
  const status = sanitizeActivationStatus({
    canOpenWorkspace: false,
    lastError: { code: "EACCES", message: "EACCES: permission denied, open 'C:\\Users\\demo\\file'", offline: false },
  });
  assert.equal(status.lastError.message, GENERIC_MESSAGE);
  assert.equal(status.lastError.code, "error");
});
