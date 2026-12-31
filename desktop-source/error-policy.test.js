import test from "node:test";
import assert from "node:assert/strict";
import {
  GENERIC_SERVER_MESSAGE,
  INVALID_REQUEST_MESSAGE,
  NETWORK_MESSAGE,
  publicClientError,
  publicError,
} from "./error-policy.js";

test("publicError keeps safe validation errors as 4xx", () => {
  const result = publicError(Object.assign(new Error("Choose an active salesperson"), { status: 422, code: "validation_error" }));
  assert.deepEqual(result, {
    status: 422,
    body: { error: "Choose an active salesperson", code: "validation_error" },
  });
});

test("publicError maps SQLite and filesystem errors to a generic 500", () => {
  for (const err of [
    Object.assign(new Error("no such table: leads"), { name: "SqliteError", code: "ERR_SQLITE_ERROR" }),
    Object.assign(new Error("UNIQUE constraint failed: users.email"), { code: "SQLITE_CONSTRAINT_UNIQUE" }),
    Object.assign(new Error("ENOENT: no such file or directory, open 'C:\\Users\\demo\\data\\scoutdesk.db'"), { code: "ENOENT" }),
    new TypeError("Cannot read properties of undefined (reading 'id')"),
  ]) {
    const result = publicError(err);
    assert.equal(result.status, 500);
    assert.equal(result.body.code, "internal_error");
    assert.equal(result.body.error, GENERIC_SERVER_MESSAGE);
    assert.equal(JSON.stringify(result).includes("SQLITE"), false);
    assert.equal(JSON.stringify(result).includes("scoutdesk.db"), false);
  }
});

test("publicError turns malformed JSON into a safe 400", () => {
  let parseError;
  try {
    JSON.parse("{not json");
  } catch (err) {
    parseError = err;
  }
  assert.deepEqual(publicError(parseError), {
    status: 400,
    body: { error: INVALID_REQUEST_MESSAGE, code: "invalid_request" },
  });
});

test("publicError hides stack traces, paths and upstream 5xx messages", () => {
  for (const err of [
    new Error("boom at handler (C:\\app\\server.js:42:13)\n    at run (node:internal/process:1)"),
    Object.assign(new Error("Internal Server Error: /var/www/api"), { status: 500, code: "internal_error" }),
    new Error("fetch failed ECONNREFUSED 127.0.0.1:4901"),
    new Error("<!DOCTYPE html><html>Bad gateway</html>"),
    Object.assign(new Error("SQLSTATE[HY000] [2002] Connection refused (Connection: mysql, SQL: select * from licences)"), { status: 502, code: "http_502" }),
    Object.assign(new Error("No query results for model [App\\Models\\Licence] 42"), { status: 404, code: "not_found" }),
    new Error("vendor/laravel/framework/src/Illuminate/Database/Connection.php:822"),
  ]) {
    const result = publicError(err);
    assert.equal(result.status, 500);
    assert.equal(result.body.error, GENERIC_SERVER_MESSAGE);
    assert.equal(/server\.js|127\.0\.0\.1|DOCTYPE|\/var\/www/.test(JSON.stringify(result)), false);
  }
});

test("publicError accepts ordinary short errors without technical wording", () => {
  const result = publicError(new Error("Human handover active"));
  assert.deepEqual(result, { status: 400, body: { error: "Human handover active" } });
});

test("publicClientError sanitizes malformed, technical and 5xx responses", () => {
  const technical = publicClientError(400, { error: "SQLITE_ERROR: no such column: foo", code: "SQLITE_ERROR" });
  assert.equal(technical.message, GENERIC_SERVER_MESSAGE);
  assert.equal(technical.code, "internal_error");
  assert.equal(technical.status, 500);

  const upstream = publicClientError(502, { error: "Connection refused 127.0.0.1:4901" });
  assert.equal(upstream.message, GENERIC_SERVER_MESSAGE);
  assert.equal(upstream.status, 502);

  const malformed = publicClientError(200, null);
  assert.equal(malformed.message, GENERIC_SERVER_MESSAGE);

  const restricted = publicClientError(423, { error: "internal stack trace at C:\\x\\y.js:1" });
  assert.match(restricted.message, /restricted mode/i);

  const safe = publicClientError(400, { error: "Enter your current password.", code: "validation_error" });
  assert.equal(safe.message, "Enter your current password.");
  assert.equal(safe.code, "validation_error");

  assert.match(NETWORK_MESSAGE, /unreachable/i);
});
