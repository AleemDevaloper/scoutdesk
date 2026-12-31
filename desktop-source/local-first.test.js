/**
 * Local-first architecture tests.
 *
 * 1. Unit coverage for local-data.js: canonical entities, organisation scoping, indexes, foreign
 *    keys, idempotent mirror sync, export, encrypted backup/restore and integrity checks.
 * 2. End-to-end worker coverage: a real server.js process stores a lead, a WhatsApp conversation
 *    and an AI response only in the local SQLite database; nothing is sent to Laravel/cloud; data
 *    survives a restart; restricted mode blocks changes while keeping data readable/exportable;
 *    licence IPC updates from the desktop main process take effect without restarting the worker.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createLocalStore, ENTITY_TABLES } from "./local-data.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("local data store: 16 owned entities, org scoping, mirror sync, export, encrypted backup/restore", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scoutdesk-local-unit-"));
  const dataDir = path.join(dir, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const dbFile = path.join(dataDir, "scoutdesk.db");
  const db = new DatabaseSync(dbFile);
  t.after(() => {
    try { db.close(); } catch { /* ignore */ }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  // The working tables the desktop app has always used.
  db.exec(`
    CREATE TABLE leads(id INTEGER PRIMARY KEY AUTOINCREMENT, doc TEXT NOT NULL);
    CREATE TABLE web_log(k TEXT PRIMARY KEY, phone TEXT, at INTEGER, role TEXT, body TEXT);
    CREATE TABLE chats(id INTEGER PRIMARY KEY, phone TEXT, mid TEXT UNIQUE, at INTEGER, role TEXT, body TEXT);
    CREATE TABLE ai_conversations(id TEXT PRIMARY KEY, title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE ai_messages(id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('user','assistant')), content TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE app_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE staff(name TEXT PRIMARY KEY, salt TEXT, digest BLOB, grants TEXT, enabled INTEGER, owner INTEGER);
  `);
  const createdAt = new Date(Date.now() - 3600_000).toISOString();
  const t1 = Date.now() - 30 * 60_000;
  const t2 = Date.now() - 25 * 60_000;
  db.prepare("INSERT INTO leads(doc) VALUES(?)").run(JSON.stringify({
    name: "Ayesha Traders", phone: "923001234567", email: "ayesha@traderstrust.com", city: "Lahore",
    source: "WhatsApp inbound", stage: "Qualified", notes: "Wants a POS demo", createdAt,
  }));
  db.prepare("INSERT INTO web_log(k,phone,at,role,body) VALUES(?,?,?,?,?)").run("w1", "923001234567", t1, "Customer", "Assalam o Alaikum, what is the price of your POS?");
  db.prepare("INSERT INTO web_log(k,phone,at,role,body) VALUES(?,?,?,?,?)").run("w2", "923001234567", t2, "AI", "Hello! Our POS starts at PKR 15,000. Would you like a demo?");
  db.prepare("INSERT INTO chats(phone,mid,at,role,body) VALUES(?,?,?,?,?)").run("923001234567", "MID-1", t1, "customer", "Assalam o Alaikum, what is the price of your POS?");
  db.prepare("INSERT INTO chats(phone,mid,at,role,body) VALUES(?,?,?,?,?)").run("923001234567", "MID-2", t2, "ai", "Hello! Our POS starts at PKR 15,000. Would you like a demo?");
  db.prepare("INSERT INTO ai_conversations(id,title,created_at,updated_at) VALUES(?,?,?,?)").run("conv-1", "Pipeline review", createdAt, createdAt);
  db.prepare("INSERT INTO ai_messages(conversation_id,role,content,created_at) VALUES(?,?,?,?)").run("conv-1", "user", "Summarise my pipeline", createdAt);
  db.prepare("INSERT INTO ai_messages(conversation_id,role,content,created_at) VALUES(?,?,?,?)").run("conv-1", "assistant", "You have one qualified lead: Ayesha Traders.", createdAt);
  db.prepare("INSERT INTO app_settings(key,value) VALUES(?,?)").run("businessName", "Ayesha Traders");
  db.prepare("INSERT INTO app_settings(key,value) VALUES(?,?)").run("autoBackup", "true");

  const backupDir = path.join(dataDir, "backups");
  const secretFile = path.join(dataDir, ".local-backup-key");
  const store = createLocalStore(db, { orgId: "org-acme", backupDir, secretFile });

  // 1. All canonical entities exist with indexes and foreign keys, scoped to the organisation.
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name));
  for (const table of ["leads", ...ENTITY_TABLES]) assert.ok(tables.has(table), `missing canonical local table ${table}`);
  const indexes = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'").all().map((row) => row.name));
  for (const index of ["idx_contacts_org", "idx_customers_org_stage", "idx_wa_conversations_org_last", "idx_wa_messages_conversation", "idx_ai_history_org", "idx_ai_responses_org", "idx_local_usage_org_at"]) {
    assert.ok(indexes.has(index), `missing index ${index}`);
  }
  const fk = db.prepare("PRAGMA foreign_key_list(whatsapp_messages)").all();
  assert.ok(fk.some((row) => row.table === "whatsapp_conversations"), "whatsapp_messages must reference whatsapp_conversations");
  assert.ok(db.prepare("PRAGMA foreign_key_list(customers)").all().some((row) => row.table === "contacts"));
  assert.equal(db.prepare("SELECT value FROM local_meta WHERE key='org_id'").get().value, "org-acme");

  // 2. Mirror sync populates canonical records from the working tables.
  const first = store.sync();
  assert.equal(first.leads, 1);
  assert.equal(first.contacts, 1);
  assert.equal(first.customers, 1);
  assert.equal(first.whatsapp_conversations, 1);
  assert.equal(first.whatsapp_messages, 2, "web_log and chats hold the same two turns");
  assert.equal(first.ai_conversation_history, 4, "two web_log rows + user and assistant ai_messages");
  assert.equal(first.ai_generated_responses, 2, "one AI web_log reply + one assistant ai_message");
  assert.equal(first.application_settings, 2);

  const contact = db.prepare("SELECT * FROM contacts WHERE org_id=?").get("org-acme");
  assert.equal(contact.name, "Ayesha Traders");
  assert.equal(contact.phone, "923001234567");
  assert.equal(contact.city, "Lahore");
  const customer = db.prepare("SELECT * FROM customers WHERE org_id=?").get("org-acme");
  assert.equal(customer.contact_id, contact.id);
  assert.equal(customer.stage, "Qualified");
  assert.equal(customer.lifecycle, "customer");
  const conversation = db.prepare("SELECT * FROM whatsapp_conversations WHERE org_id=?").get("org-acme");
  assert.equal(conversation.phone, "923001234567");
  assert.equal(conversation.message_count, 2);
  const messages = db.prepare("SELECT source_key, role, body FROM whatsapp_messages WHERE conversation_id=? ORDER BY id").all(conversation.id);
  assert.deepEqual(messages.map((m) => m.source_key), ["web:w1", "web:w2"], "inbox copies of the same turns are not duplicated");
  assert.match(messages[0].body, /what is the price of your POS/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_generated_responses WHERE source='ai_chat' AND org_id=?").get("org-acme").n, 1);
  // Another organisation's data is never visible through this store.
  db.prepare("INSERT INTO contacts(org_id, name, created_at, updated_at) VALUES('org-other','Other Org Lead','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')").run();
  assert.equal(store.exportData().contacts.length, 1);
  assert.equal(store.exportData().organisation_id, "org-acme");
  db.prepare("DELETE FROM contacts WHERE org_id='org-other'").run();

  // Re-running sync is idempotent: no duplicate contacts, conversations, messages or AI rows.
  const second = store.sync();
  assert.deepEqual(second, first);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM whatsapp_messages").get().n, 2);

  // 3. Local AI usage metadata (tokens/provider/model/cost only — never prompt content).
  store.recordUsage({ provider: "openai", model: "gpt-test", input_tokens: 12, output_tokens: 5, cost_minor: 2 });
  const usage = db.prepare("SELECT * FROM local_usage_records WHERE org_id=?").get("org-acme");
  assert.equal(usage.input_tokens, 12);
  assert.equal(usage.output_tokens, 5);
  assert.equal(usage.cost_minor, 2);
  assert.equal(usage.provider, "openai");

  // 4. Export contains leads, contacts, conversations, reports and stays local (returned to the caller only).
  const exported = store.exportData();
  assert.equal(exported.format, "scoutdesk-local-export");
  assert.equal(exported.leads.length, 1);
  assert.equal(exported.leads[0].name, "Ayesha Traders");
  assert.equal(exported.contacts.length, 1);
  assert.equal(exported.conversations.length, 1);
  assert.equal(exported.conversations[0].messages.length, 2);
  assert.deepEqual(exported.reports.totals, {
    leads: 1, contacts: 1, conversations: 1, messages: 2, sales_count: 0, sales_amount_cents: 0,
  });
  assert.deepEqual(exported.reports.ai_usage, { requests: 1, input_tokens: 12, output_tokens: 5 });
  assert.equal(exported.local_usage_records.length, 1);
  assert.equal(store.integrity().ok, true);

  // 5. Encrypted backup with a passphrase: no customer data is stored in plaintext on disk.
  const passphrase = "Local-first-test-passphrase-42";
  const backup = await store.createBackup({ passphrase });
  assert.match(backup.name, /^scoutdesk-backup-\d{13}-[a-f0-9]{6}\.sdb$/);
  assert.equal(backup.needsPassphrase, true);
  const rawBackup = fs.readFileSync(path.join(backupDir, backup.name));
  assert.equal(rawBackup.subarray(0, 19).toString("utf8"), "SCOUTDESK-BACKUP-1\0");
  assert.equal(rawBackup[19], 1, "flags byte marks a passphrase-protected backup");
  const rawText = rawBackup.toString("latin1");
  for (const secret of ["Ayesha Traders", "923001234567", "what is the price of your POS", "traderstrust.com"]) {
    assert.equal(rawText.includes(secret), false, `encrypted backup must not contain plaintext "${secret}"`);
  }
  assert.equal(fs.readdirSync(backupDir).some((name) => name.startsWith("scoutdesk-restore-")), false, "no plaintext database may be left behind");
  assert.equal(store.listBackups()[0].needsPassphrase, true);
  assert.equal(store.listBackups()[0].bytes, rawBackup.length);

  // Simulate local damage / change, then restore from the encrypted backup.
  db.prepare("INSERT INTO leads(doc) VALUES(?)").run(JSON.stringify({ name: "Lost After Backup", phone: "923009999999", city: "Karachi", stage: "New", createdAt }));
  db.prepare("DELETE FROM web_log WHERE k='w1'").run();
  store.sync();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM leads").get().n, 2);
  assert.throws(() => store.restoreBackup(backup.name, { passphrase: "wrong-passphrase" }), /could not be decrypted/i);
  assert.throws(() => store.restoreBackup(backup.name), /passphrase/i);
  const restored = store.restoreBackup(backup.name, { passphrase });
  assert.equal(restored.integrity.ok, true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM leads").get().n, 1);
  const restoredExport = store.exportData();
  assert.equal(restoredExport.leads[0].name, "Ayesha Traders");
  assert.equal(restoredExport.conversations[0].messages.length, 2, "restored WhatsApp messages include the previously deleted row");
  assert.equal(restoredExport.reports.totals.messages, 2);
  // Nothing from the post-backup state survived the restore.
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM leads WHERE doc LIKE '%Lost After Backup%'").get().n, 0);

  // 6. Backup with the workspace's local key (no passphrase) and tamper detection.
  const keyed = await store.createBackup({});
  assert.equal(keyed.needsPassphrase, false);
  assert.equal(fs.existsSync(secretFile), true);
  // On POSIX the key is owner-only (0600); on Windows the data folder is protected by the user profile ACL.
  if (process.platform !== "win32") assert.equal(fs.statSync(secretFile).mode & 0o077, 0, "local backup key is restricted to the current user");
  assert.equal(fs.readFileSync(secretFile, "utf8").trim().length, 64, "local backup key is a 256-bit random secret");
  const keyedFile = path.join(backupDir, keyed.name);
  const original = fs.readFileSync(keyedFile);
  // Flip one ciphertext byte: AES-GCM authentication and the SHA-256 digest both reject the file.
  const tampered = Buffer.from(original);
  tampered[tampered.length - 1] ^= 0xff;
  fs.writeFileSync(keyedFile, tampered);
  assert.throws(() => store.restoreBackup(keyed.name), /could not be decrypted|integrity/i);
  fs.writeFileSync(keyedFile, original);
  db.prepare("DELETE FROM leads").run();
  const keyedRestore = store.restoreBackup(keyed.name);
  assert.equal(keyedRestore.integrity.ok, true);
  assert.equal(store.exportData().leads.length, 1);
  assert.equal(store.exportData().leads[0].name, "Ayesha Traders");

  // 7. Backup filenames stay unique even when created in the same millisecond, and older backups are pruned.
  const names = new Set();
  for (let i = 0; i < 21; i += 1) names.add((await store.createBackup({ passphrase })).name);
  assert.equal(names.size, 21);
  assert.equal(store.listBackups().length, 20, "only the newest 20 encrypted backups are kept");
});

/* -------------------------------------------------------------------------------------------- *
 * End-to-end worker tests
 * -------------------------------------------------------------------------------------------- */

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function makeGateway(key) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      calls.push({ url: req.url, headers: req.headers, body });
      if (req.headers["x-scout-worker"] !== key) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Worker key rejected.", code: "forbidden" } }));
        return;
      }
      let parsed = {};
      try { parsed = JSON.parse(body); } catch { /* validated by the gateway in production */ }
      const content = parsed.json ? JSON.stringify({ connected: true }) : "Noted.";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ content, model: "gpt-test", provider: "openai", usage: { input_tokens: 12, output_tokens: 5, total_tokens: 17, estimated_cost_minor: 2 } }));
    });
  });
  return { server, calls };
}

const MOCK_SOURCE = `
import mail from "nodemailer";
mail.createTransport = () => ({ sendMail: async (m) => ({ accepted: [m?.to?.[0]?.address || "test@example.org"], messageId: "mail-test" }) });
import { appendFileSync } from "node:fs";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const target = String(url);
  try {
    appendFileSync(process.env.SD_TEST_CAPTURE, JSON.stringify({
      url: target,
      method: (opts && opts.method) || "GET",
      headers: (opts && opts.headers) || {},
      body: typeof (opts && opts.body) === "string" ? opts.body.slice(0, 12000) : "",
    }) + "\\n");
  } catch {}
  const parsed = new URL(target);
  if (parsed.hostname !== "127.0.0.1") throw new Error("Blocked outbound network call in local-first test: " + parsed.hostname);
  return realFetch(url, opts);
};
`;

async function launchWorker({ cwd, mockFile, dbPath, gatewayUrl, gatewayKey, licenseEnv, captureFile }) {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const logs = { text: "" };
  const env = { ...process.env };
  for (const key of ["OPENROUTER_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GROQ_API_KEY", "OLLAMA_MODEL", "BRAVE_API_KEY", "WA_TOKEN", "WA_PHONE_ID", "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "FROM_EMAIL", "SCOUT_WORKER_KEY", "SD_AI_GATEWAY_URL", "SD_AI_GATEWAY_KEY", "SD_LICENSE_MODE", "SD_LICENSE_STATUS", "SD_LICENSE_FEATURES"]) {
    delete env[key];
  }
  Object.assign(env, {
    PORT: String(port), DB_PATH: dbPath, SHOW_BROWSER: "0", SD_ENGINE: "test", SD_TEST_CAPTURE: captureFile,
    SMTP_HOST: "fake", SMTP_USER: "test", SMTP_PASS: "test", FROM_EMAIL: "me@example.org",
    SD_AI_GATEWAY_URL: gatewayUrl, SD_AI_GATEWAY_KEY: gatewayKey,
    ...licenseEnv,
  });
  fs.writeFileSync(captureFile, "");
  const child = spawn(process.execPath, ["--import", pathToFileURL(mockFile).href, path.join(ROOT, "server.js")], {
    cwd, env, stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  child.stdout.on("data", (chunk) => { logs.text += chunk; });
  child.stderr.on("data", (chunk) => { logs.text += chunk; });
  let exited = false;
  child.once("exit", () => { exited = true; });
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (exited) throw new Error("Worker exited before becoming ready:\n" + logs.text);
    try {
      const res = await fetch(origin + "/state");
      if (res.status === 200) break;
    } catch { /* not listening yet */ }
    await sleep(120);
  }
  if (exited) throw new Error("Worker exited before becoming ready:\n" + logs.text);

  const worker = {
    child, port, origin, logs, captureFile,
    async get(pathname, cookie) {
      const res = await fetch(origin + pathname, { headers: cookie ? { Cookie: cookie } : {} });
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data, headers: res.headers };
    },
    async post(action, body = {}, cookie = "") {
      const res = await fetch(`${origin}/${action}`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data, headers: res.headers };
    },
    async login() {
      const res = await worker.post("login", { name: "owner", password: "Scoutdesk-Local-1" });
      assert.equal(res.status, 200, `login failed: ${JSON.stringify(res.data)}\n${logs.text}`);
      const cookie = res.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
      assert.match(cookie, /^sd=[a-f0-9]{64}$/);
      return cookie;
    },
    sendLicense(license, expectedMode, expectedReadOnly = false) {
      child.send({ type: "license", env: license });
      return (async () => {
        const until = Date.now() + 5000;
        while (Date.now() < until) {
          const state = await worker.get("/state", cookieRef.value);
          if (state.data?.license?.mode === expectedMode && state.data?.license?.readOnly === expectedReadOnly) return state.data.license;
          await sleep(80);
        }
        throw new Error("Licence IPC update was not applied in time. Logs:\n" + logs.text);
      })();
    },
    async stop() {
      if (exited) return;
      child.kill();
      await Promise.race([once(child, "exit"), sleep(5000)]);
    },
  };
  const cookieRef = { value: "" };
  worker.cookieRef = cookieRef;
  return worker;
}

const openReaders = [];
function closeReaders() {
  while (openReaders.length) {
    try { openReaders.pop().close(); } catch { /* already closed */ }
  }
}
function readDb(dbPath) {
  const raw = new DatabaseSync(dbPath, { readOnly: true });
  openReaders.push(raw);
  const count = (table, where = "", ...args) => raw.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get(...args).n;
  return {
    count,
    all: (sql, ...args) => raw.prepare(sql).all(...args),
    get: (sql, ...args) => raw.prepare(sql).get(...args),
  };
}

test("local-first worker: CRM, WhatsApp and AI stay local; restart, restricted mode and licence IPC", { timeout: 180000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scoutdesk-local-e2e-"));
  const home = path.join(dir, "home");
  const dbPath = path.join(home, "data", "orgs", "org-1", "scoutdesk.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(path.join(home, "data"), { recursive: true });
  const mockFile = path.join(dir, "mock.mjs");
  fs.writeFileSync(mockFile, MOCK_SOURCE.replace('"nodemailer"', JSON.stringify(pathToFileURL(require.resolve("nodemailer")).href)));

  const gatewayKey = "worker-bridge-secret-" + Math.random().toString(36).slice(2);
  const gateway = makeGateway(gatewayKey);
  await new Promise((resolve) => gateway.server.listen(0, "127.0.0.1", resolve));
  const gatewayUrl = `http://127.0.0.1:${gateway.server.address().port}`;

  const workers = [];
  t.after(async () => {
    for (const worker of workers) await worker.stop();
    closeReaders();
    await new Promise((resolve) => gateway.server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const future = new Date(Date.now() + 86400000).toISOString();
  const fullLicense = () => ({
    SD_LICENSE_MODE: "full",
    SD_LICENSE_STATUS: JSON.stringify({
      managed: true, mode: "full", phase: "active", planName: "Pro", status: "active", leaseState: "valid",
      organizationId: "org-1", organizationName: "Acme Traders", accountEmail: "ayesha@traderstrust.com",
      expiresAt: future, offlineUntil: null, renewalUrl: "http://localhost:3000/portal", lastValidatedAt: new Date().toISOString(),
      reason: null, clockRollbackDetected: false,
    }),
    SD_LICENSE_FEATURES: JSON.stringify({ ai_assistant: true, whatsapp_automation: true, voice_notes: false }),
  });
  const restrictedLicense = () => ({
    SD_LICENSE_MODE: "restricted",
    SD_LICENSE_STATUS: JSON.stringify({
      managed: true, mode: "restricted", phase: "restricted", planName: "Pro", status: "active", leaseState: "expired",
      organizationId: "org-1", organizationName: "Acme Traders", accountEmail: "ayesha@traderstrust.com",
      expiresAt: new Date(Date.now() - 4 * 3600_000).toISOString(), offlineUntil: new Date(Date.now() - 3600_000).toISOString(),
      renewalUrl: "http://localhost:3000/portal", lastValidatedAt: new Date(Date.now() - 6 * 3600_000).toISOString(),
      reason: "The licence has expired and the signed offline grace period has ended. Connect to the internet and renew to restore full access.",
      clockRollbackDetected: false,
    }),
    SD_LICENSE_FEATURES: JSON.stringify({ ai_assistant: false, whatsapp_automation: false, voice_notes: false }),
  });

  /* ---------------------------- first run (licensed) ---------------------------- */
  const first = await launchWorker({ cwd: home, mockFile, dbPath, gatewayUrl, gatewayKey, licenseEnv: fullLicense(), captureFile: path.join(dir, "capture-1.jsonl") });
  workers.push(first);
  // Managed desktop activation now provisions and authenticates the local
  // owner automatically, so the old second local setup form must stay unused.
  const licensedState = await first.get("/state");
  assert.equal(licensedState.status, 200, `licensed state failed: ${JSON.stringify(licensedState.data)}\n${first.logs.text}`);
  assert.equal(licensedState.data.license.managed, true);
  let cookie = licensedState.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  assert.match(cookie, /^sd=[a-f0-9]{64}$/);
  first.cookieRef.value = cookie;

  // /state exposes the sanitised licence summary (never lease, tokens or keys).
  let state = await first.get("/state", cookie);
  assert.equal(state.status, 200);
  assert.equal(state.data.license.managed, true);
  assert.equal(state.data.license.mode, "full");
  assert.equal(state.data.license.readOnly, false);
  assert.equal(state.data.license.planName, "Pro");
  assert.equal(state.data.license.organizationId, "org-1");
  assert.equal(state.data.license.organizationName, "Acme Traders");
  assert.equal(state.data.cfg.AI, "Scoutdesk AI", "managed workspaces use the Scoutdesk AI gateway");
  const stateText = JSON.stringify(state.data);
  assert.equal(/refresh_token|device-key|PRIVATE KEY|SCOUT_LEASE/.test(stateText), false);

  // Step 1: create a lead through the real worker action; it is saved in local SQLite.
  const lead = await first.post("lead", {
    name: "Ayesha Traders", phone: "923001234567", email: "ayesha@traderstrust.com", city: "Lahore",
    source: "WhatsApp inbound", notes: "Interested in the retail POS and inventory module",
  }, cookie);
  assert.equal(lead.status, 200, JSON.stringify(lead.data));
  assert.ok(lead.data.id > 0);
  assert.equal(lead.data.name, "Ayesha Traders");
  const leadId = lead.data.id;
  let db = readDb(dbPath);
  assert.equal(db.count("leads"), 1);
  assert.equal(JSON.parse(db.get("SELECT doc FROM leads WHERE id=?", leadId).doc).name, "Ayesha Traders");
  assert.equal(db.count("contacts"), 0, "mirror sync has not run yet");

  // Canonical mirror: the lead becomes a contact + customer pipeline row in the org's own database.
  const data = await first.post("sdLocalData", {}, cookie);
  assert.equal(data.status, 200);
  assert.equal(data.data.counts.leads, 1);
  assert.equal(data.data.counts.contacts, 1);
  assert.equal(data.data.counts.customers, 1);
  assert.equal(data.data.organisationId, "org-1");
  assert.equal(data.data.integrity.ok, true);
  db = readDb(dbPath);
  assert.equal(db.get("SELECT name, phone FROM contacts").name, "Ayesha Traders");
  assert.equal(db.get("SELECT stage FROM customers").stage, "New");

  // Step 2: a WhatsApp conversation arrives (the web agent writes web_log + inbox writes chats).
  const t1 = Date.now() - 20000;
  const t2 = Date.now() - 10000;
  const customerText = "Assalam o Alaikum, do you have a POS system for a clothing store in Lahore?";
  const aiText = "Yes — our retail POS starts at PKR 15,000 with inventory and WhatsApp receipts.";
  const raw = new DatabaseSync(dbPath);
  raw.exec("PRAGMA busy_timeout = 5000");
  raw.prepare("INSERT INTO web_log(k,phone,at,role,body) VALUES(?,?,?,?,?)").run("live:1", "923001234567", t1, "Customer", customerText);
  raw.prepare("INSERT INTO web_log(k,phone,at,role,body) VALUES(?,?,?,?,?)").run("live:2", "923001234567", t2, "AI", aiText);
  raw.prepare("INSERT INTO chats(phone,mid,at,role,body) VALUES(?,?,?,?,?)").run("923001234567", "WA-MID-1", t1, "customer", customerText);
  raw.prepare("INSERT INTO chats(phone,mid,at,role,body) VALUES(?,?,?,?,?)").run("923001234567", "WA-MID-2", t2, "ai", aiText);
  raw.close();

  const exported = await first.post("sdLocalExport", {}, cookie);
  assert.equal(exported.status, 200);
  assert.equal(exported.data.leads.length, 1);
  assert.equal(exported.data.leads[0].name, "Ayesha Traders");
  assert.equal(exported.data.contacts.length, 1);
  assert.equal(exported.data.conversations.length, 1);
  assert.equal(exported.data.conversations[0].phone, "923001234567");
  assert.equal(exported.data.conversations[0].display_name, "Ayesha Traders");
  assert.deepEqual(exported.data.conversations[0].messages.map((m) => m.body), [customerText, aiText]);
  assert.equal(exported.data.conversations[0].message_count, 2, "the same two turns logged by web_log and chats are stored once");
  assert.equal(exported.data.ai_conversation_history.length, 2);
  assert.equal(exported.data.ai_generated_responses.length, 1);
  assert.equal(exported.data.reports.totals.messages, 2);
  db = readDb(dbPath);
  assert.equal(db.count("whatsapp_conversations"), 1);
  assert.equal(db.count("whatsapp_messages"), 2);
  assert.equal(db.count("whatsapp_messages", "WHERE instr(body, ?) > 0", "clothing store in Lahore"), 1);

  // Step 3: AI processes a request through the main-process gateway bridge. The response and usage are
  // accounted locally; the provider credential never exists in the worker, only the one-time bridge key.
  const ai = await first.post("aiConnect", {}, cookie);
  assert.equal(ai.status, 200, `aiConnect failed: ${JSON.stringify(ai.data)}\n${first.logs.text}`);
  assert.equal(ai.data.provider, "Scoutdesk AI");
  assert.equal(ai.data.connected, true);
  assert.equal(gateway.calls.length, 1);
  assert.equal(gateway.calls[0].headers["x-scout-worker"], gatewayKey);
  const gatewayBody = JSON.parse(gateway.calls[0].body);
  assert.equal(gatewayBody.json, true);
  assert.deepEqual(gatewayBody.messages.map((m) => m.role), ["system", "user"]);
  assert.equal(JSON.stringify(gatewayBody).includes("Ayesha Traders"), false);
  assert.equal(JSON.stringify(gatewayBody).includes("923001234567"), false);
  const afterAi = await first.post("sdLocalExport", {}, cookie);
  assert.equal(afterAi.data.local_usage_records.length, 1);
  assert.equal(afterAi.data.local_usage_records[0].provider, "openai");
  assert.equal(afterAi.data.local_usage_records[0].model, "gpt-test");
  assert.equal(afterAi.data.local_usage_records[0].input_tokens, 12);
  assert.equal(afterAi.data.local_usage_records[0].output_tokens, 5);
  assert.equal(afterAi.data.local_usage_records[0].cost_minor, 2);
  assert.equal(afterAi.data.reports.ai_usage.requests, 1);
  assert.equal(afterAi.data.reports.ai_usage.input_tokens, 12);

  // Step 4: inspect every outbound request the worker made. Only the loopback AI bridge was contacted and
  // no request (to Laravel or anywhere else) carried CRM or WhatsApp content.
  const captured = fs.readFileSync(first.captureFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  assert.equal(captured.length, 1, `expected exactly one outbound request (the AI gateway), got: ${captured.map((c) => c.url).join(", ")}`);
  for (const call of captured) {
    const url = new URL(call.url);
    assert.equal(url.hostname, "127.0.0.1");
    assert.equal(call.url.startsWith(gatewayUrl), true, "worker may only contact the main-process AI bridge");
    const serialised = JSON.stringify(call);
    for (const secret of ["Ayesha Traders", "923001234567", customerText, "clothing store in Lahore", "Wants a POS", "Assalam o Alaikum"]) {
      assert.equal(serialised.includes(secret), false, `outbound request leaked local CRM/WhatsApp data: ${secret}`);
    }
  }

  // Add a second lead and an encrypted local backup before restarting.
  const secondLead = await first.post("lead", {
    name: "Bilal Motors", phone: "923007654321", email: "bilal@bilalmotors.com", city: "Islamabad", source: "Referral", notes: "Fleet booking follow-up",
  }, cookie);
  assert.equal(secondLead.status, 200, JSON.stringify(secondLead.data));
  const preRestartBackup = await first.post("sdLocalBackup", { create: true, passphrase: "Backup-Passphrase-77" }, cookie);
  assert.equal(preRestartBackup.status, 200, JSON.stringify(preRestartBackup.data));
  assert.equal(preRestartBackup.data.items.length, 1);
  assert.equal(preRestartBackup.data.items[0].needsPassphrase, true);
  const backupName = preRestartBackup.data.items[0].name;
  assert.ok(fs.existsSync(path.join(home, "data", "backups", backupName)), "backup is stored in the local data folder");
  assert.equal(fs.readFileSync(path.join(home, "data", "backups", backupName)).toString("latin1").includes("Ayesha Traders"), false);
  await first.stop();

  /* --------------------- restart: data persists; restricted mode --------------------- */
  const second = await launchWorker({ cwd: home, mockFile, dbPath, gatewayUrl, gatewayKey, licenseEnv: fullLicense(), captureFile: path.join(dir, "capture-2.jsonl") });
  workers.push(second);
  const restartedState = await second.get("/state");
  assert.equal(restartedState.status, 200, `restart activation failed: ${JSON.stringify(restartedState.data)}\n${second.logs.text}`);
  assert.equal(restartedState.data.license.mode, "full");
  cookie = restartedState.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  assert.match(cookie, /^sd=[a-f0-9]{64}$/);
  second.cookieRef.value = cookie;
  state = await second.get("/state", cookie);
  assert.equal(state.data.license.mode, "full");
  let exportedAfterRestart = await second.post("sdLocalExport", {}, cookie);
  assert.equal(exportedAfterRestart.data.leads.length, 2, "leads survive a worker restart");
  assert.deepEqual(exportedAfterRestart.data.leads.map((l) => l.name).sort(), ["Ayesha Traders", "Bilal Motors"]);
  assert.equal(exportedAfterRestart.data.conversations[0].messages.length, 2, "WhatsApp conversation survives a worker restart");
  assert.equal(exportedAfterRestart.data.local_usage_records.length, 1, "AI usage history survives a worker restart");

  // The desktop main process pushes a restricted (expired lease) licence state over IPC.
  const before = gateway.calls.length;
  const restricted = await second.sendLicense(restrictedLicense(), "restricted", true);
  assert.equal(restricted.phase, "restricted");
  assert.match(restricted.reason, /expired/i);
  state = await second.get("/state", cookie);
  assert.equal(state.data.license.readOnly, true);
  assert.equal(state.data.license.mode, "restricted");

  // Mutations and AI are refused with 423 licence_restricted…
  const blockedLead = await second.post("lead", { name: "Should Not Save", phone: "923001112233", city: "Multan" }, cookie);
  assert.equal(blockedLead.status, 423);
  assert.equal(blockedLead.data.code, "licence_restricted");
  assert.match(blockedLead.data.error, /restricted mode/i);
  const blockedAi = await second.post("aiConnect", {}, cookie);
  assert.equal(blockedAi.status, 423);
  assert.equal(blockedAi.data.code, "licence_restricted");
  assert.equal(gateway.calls.length, before, "no AI request is sent while restricted");

  // …while every local record stays readable, exportable and backable-up. Nothing is deleted on expiry.
  exportedAfterRestart = await second.post("sdLocalExport", {}, cookie);
  assert.equal(exportedAfterRestart.status, 200);
  assert.equal(exportedAfterRestart.data.leads.length, 2);
  assert.equal(exportedAfterRestart.data.conversations[0].messages.length, 2);
  const restrictedBackup = await second.post("sdLocalBackup", { create: true, passphrase: "Backup-Passphrase-77" }, cookie);
  assert.equal(restrictedBackup.status, 200);
  assert.equal(restrictedBackup.data.items.length, 2);
  const licenseAction = await second.post("sdLicense", {}, cookie);
  assert.equal(licenseAction.status, 200);
  assert.equal(licenseAction.data.license.readOnly, true);
  db = readDb(dbPath);
  assert.equal(db.count("leads"), 2);
  assert.equal(db.count("leads", "WHERE doc LIKE '%Should Not Save%'"), 0);

  // Renewal: a fresh signed lease from the main process restores full mode without a restart.
  const restoredFull = await second.sendLicense(fullLicense(), "full", false);
  assert.equal(restoredFull.phase, "active");
  const afterRenewal = await second.post("lead", { name: "Recovered Renewal Lead", phone: "923001111222", email: "owner@recovered.example", city: "Faisalabad" }, cookie);
  assert.equal(afterRenewal.status, 200, JSON.stringify(afterRenewal.data));
  const aiAgain = await second.post("aiConnect", {}, cookie);
  assert.equal(aiAgain.status, 200, JSON.stringify(aiAgain.data));
  assert.equal(gateway.calls.length, before + 1);
  await second.stop();

  /* ------------- cold start directly in restricted mode (env from main process) ------------- */
  const third = await launchWorker({ cwd: home, mockFile, dbPath, gatewayUrl, gatewayKey, licenseEnv: restrictedLicense(), captureFile: path.join(dir, "capture-3.jsonl") });
  workers.push(third);
  const coldState = await third.get("/state");
  assert.equal(coldState.status, 200);
  assert.equal(coldState.data.login, true, "an expired licence does not silently create a signed-in workspace session");
  assert.equal(coldState.data.setup, false, "the local owner is retained for renewal");
  const coldBlocked = await third.post("lead", { name: "Blocked Cold Start", phone: "923004445566", city: "Quetta" });
  assert.equal(coldBlocked.status, 401, "expired cold start requires activation before workspace access");
  db = readDb(dbPath);
  assert.equal(db.count("leads"), 3, "local records remain on disk while the expired workspace is signed out");
  assert.equal(db.count("whatsapp_messages"), 2);
  const coldCapture = fs.readFileSync(third.captureFile, "utf8").split("\n").filter(Boolean);
  assert.equal(coldCapture.length, 0, "a restricted cold start makes no outbound requests");

  // Renewal restores the licensed owner session without a second credentials screen.
  const restoredFullCold = await third.sendLicense(fullLicense(), "full", false);
  assert.equal(restoredFullCold.phase, "active");
  const renewedState = await third.get("/state");
  assert.equal(renewedState.status, 200);
  cookie = renewedState.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  assert.match(cookie, /^sd=[a-f0-9]{64}$/);
  third.cookieRef.value = cookie;
  const coldExport = await third.post("sdLocalExport", {}, cookie);
  assert.equal(coldExport.data.leads.length, 3);
  assert.equal(coldExport.data.conversations[0].messages.length, 2);

  // Restore the encrypted backup taken before the restart: removes the two leads added afterwards,
  // keeps the original lead, WhatsApp conversation and AI usage record intact.
  const restored = await third.post("sdLocalRestore", { name: backupName, passphrase: "Backup-Passphrase-77" }, cookie);
  assert.equal(restored.status, 200, `restore failed: ${JSON.stringify(restored.data)}\n${third.logs.text}`);
  assert.equal(restored.data.integrity.ok, true);
  const finalExport = await third.post("sdLocalExport", {}, cookie);
  // The backup was taken after "Bilal Motors" was added, so those two leads remain and everything
  // created after the backup ("Recovered Renewal Lead") is gone.
  assert.deepEqual(finalExport.data.leads.map((l) => l.name).sort(), ["Ayesha Traders", "Bilal Motors"]);
  assert.equal(finalExport.data.conversations[0].messages.length, 2);
  assert.equal(finalExport.data.local_usage_records.length, 1);
  const wrongPass = await third.post("sdLocalRestore", { name: backupName, passphrase: "nope" }, cookie);
  assert.equal(wrongPass.status, 400);
  assert.match(wrongPass.data.error, /could not be decrypted/i);
  // The local database also holds the canonical entity rows after restore.
  db = readDb(dbPath);
  assert.equal(db.count("contacts"), 2);
  assert.equal(db.count("customers"), 2);
  assert.equal(db.count("whatsapp_messages"), 2);
  assert.equal(JSON.parse(db.get("SELECT doc FROM leads ORDER BY id LIMIT 1").doc).name, "Ayesha Traders");
});

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
