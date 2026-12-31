/**
 * Local-first data ownership layer for the Scoutdesk desktop worker.
 *
 * All customer business records live in the local SQLite database only. This module:
 *  - creates the canonical local entities with organisation scoping, foreign keys and indexes;
 *  - mirrors the app's working tables (leads, web_log, chats, app_settings) into those entities
 *    so exports and backups contain one consistent model;
 *  - creates encrypted, integrity-checked local backups and restores them safely;
 *  - exports leads, contacts, conversations and reports as JSON;
 *  - records non-sensitive local AI usage metadata.
 *
 * Nothing in this module uploads data anywhere. There is no cloud sync for CRM or WhatsApp data.
 */

import { DatabaseSync, backup } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";

const BACKUP_MAGIC = Buffer.from("SCOUTDESK-BACKUP-1\0", "utf8");
const BACKUP_RE = /^scoutdesk-backup-(\d{13})-[a-f0-9]{6}\.sdb$/;
const RESTORE_RE = /^scoutdesk-restore-\d{13}-[a-f0-9]{8}\.db$/;
const KEEP_BACKUPS = 20;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS local_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS contacts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  lead_id INTEGER UNIQUE REFERENCES leads(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contacts_org ON contacts(org_id, name);
CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(org_id, phone);

CREATE TABLE IF NOT EXISTS customers(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  stage TEXT NOT NULL DEFAULT 'New',
  lifecycle TEXT NOT NULL DEFAULT 'lead',
  lifetime_value_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(org_id, contact_id)
);
CREATE INDEX IF NOT EXISTS idx_customers_org_stage ON customers(org_id, stage);

CREATE TABLE IF NOT EXISTS whatsapp_conversations(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  phone TEXT NOT NULL,
  lead_id INTEGER,
  display_name TEXT NOT NULL DEFAULT '',
  last_message_at INTEGER,
  message_count INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'AI',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(org_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_wa_conversations_org_last ON whatsapp_conversations(org_id, last_message_at);

CREATE TABLE IF NOT EXISTS whatsapp_messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  conversation_id INTEGER NOT NULL REFERENCES whatsapp_conversations(id) ON DELETE CASCADE,
  source_key TEXT UNIQUE,
  role TEXT NOT NULL,
  body TEXT NOT NULL,
  sent_at INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wa_messages_conversation ON whatsapp_messages(conversation_id, sent_at);

CREATE TABLE IF NOT EXISTS campaigns(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  status TEXT NOT NULL DEFAULT 'draft',
  scheduled_at INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_campaigns_org ON campaigns(org_id, status);

CREATE TABLE IF NOT EXISTS campaign_contacts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  sent_at INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(campaign_id, contact_id)
);

CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(org_id, name)
);

CREATE TABLE IF NOT EXISTS bookings(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  lead_id INTEGER,
  title TEXT NOT NULL,
  starts_at INTEGER,
  status TEXT NOT NULL DEFAULT 'scheduled',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookings_org_start ON bookings(org_id, starts_at);

CREATE TABLE IF NOT EXISTS sales(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending',
  sold_at INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_org_sold ON sales(org_id, sold_at);

CREATE TABLE IF NOT EXISTS customer_notes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_contact ON customer_notes(contact_id, created_at);

CREATE TABLE IF NOT EXISTS followups(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,
  lead_id INTEGER,
  title TEXT NOT NULL,
  due_at INTEGER,
  status TEXT NOT NULL DEFAULT 'open',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_followups_org_due ON followups(org_id, status, due_at);

CREATE TABLE IF NOT EXISTS ai_conversation_history(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  source TEXT NOT NULL,
  source_id TEXT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(org_id, source, source_id)
);
CREATE INDEX IF NOT EXISTS idx_ai_history_org ON ai_conversation_history(org_id, created_at);

CREATE TABLE IF NOT EXISTS ai_generated_responses(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  conversation_id INTEGER,
  source TEXT NOT NULL,
  source_id TEXT,
  phone TEXT,
  response TEXT NOT NULL,
  model TEXT,
  provider TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(org_id, source, source_id)
);
CREATE INDEX IF NOT EXISTS idx_ai_responses_org ON ai_generated_responses(org_id, created_at);

CREATE TABLE IF NOT EXISTS application_settings(
  org_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(org_id, key)
);

CREATE TABLE IF NOT EXISTS local_usage_records(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_minor INTEGER NOT NULL DEFAULT 0,
  purpose TEXT NOT NULL DEFAULT 'assistant',
  at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_local_usage_org_at ON local_usage_records(org_id, at);
`;

const ENTITY_TABLES = [
  "contacts", "customers", "whatsapp_conversations", "whatsapp_messages", "campaigns",
  "campaign_contacts", "bookings", "sales", "products", "customer_notes", "followups",
  "ai_conversation_history", "ai_generated_responses", "application_settings", "local_usage_records",
];

const iso = (ms = Date.now()) => new Date(ms).toISOString();
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

function tableExists(db, name, schema = "main") {
  return Boolean(db.prepare(`SELECT 1 FROM ${schema}.sqlite_master WHERE type='table' AND name=?`).get(name));
}

export function createLocalStore(db, { orgId = "local", backupDir = path.join("data", "backups"), secretFile = path.join("data", ".local-backup-key") } = {}) {
  const org = String(orgId || "local").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "local";
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(SCHEMA);
  db.prepare("INSERT INTO local_meta(key, value) VALUES('org_id', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(org);

  /* ----------------------------- mirror sync ----------------------------- */

  function sync() {
    db.exec("SAVEPOINT sd_local_sync");
    try {
      const now = iso();
      // Leads -> contacts -> customers (one contact per lead, one customer pipeline row per contact).
      const leads = db.prepare("SELECT id, doc FROM leads ORDER BY id").all();
      const upsertContact = db.prepare(`
        INSERT INTO contacts(org_id, lead_id, name, email, phone, city, source, created_at, updated_at)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(lead_id) DO UPDATE SET
          name = excluded.name, email = excluded.email, phone = excluded.phone, city = excluded.city,
          source = excluded.source, org_id = excluded.org_id, updated_at = excluded.updated_at
      `);
      const ownerOf = db.prepare("SELECT id FROM contacts WHERE lead_id = ?");
      const upsertCustomer = db.prepare(`
        INSERT INTO customers(org_id, contact_id, stage, lifecycle, notes, created_at, updated_at)
        VALUES(?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(org_id, contact_id) DO UPDATE SET
          stage = excluded.stage, lifecycle = excluded.lifecycle, notes = excluded.notes, updated_at = excluded.updated_at
      `);
      for (const row of leads) {
        let lead = {};
        try { lead = JSON.parse(row.doc) || {}; } catch { lead = {}; }
        if (lead.deletedAt) continue;
        const createdAt = iso(Date.parse(lead.createdAt || "") || now);
        upsertContact.run(org, row.id, String(lead.name || "Unnamed lead").slice(0, 300), String(lead.email || "").slice(0, 320), String(lead.phone || "").slice(0, 40), String(lead.city || "").slice(0, 160), String(lead.source || "").slice(0, 160), createdAt, now);
        const contact = ownerOf.get(row.id);
        if (contact) {
          const stage = String(lead.stage || "New").slice(0, 40);
          const won = ["Qualified", "Won", "Converted", "Booked", "Customer"].includes(stage);
          upsertCustomer.run(org, contact.id, stage, won ? "customer" : "lead", String(lead.notes || "").slice(0, 1500), createdAt, now);
        }
      }

      // WhatsApp conversations + messages (web_log and inbox chats).
      if (tableExists(db, "web_log")) {
        db.prepare(`
          INSERT INTO whatsapp_conversations(org_id, phone, lead_id, display_name, last_message_at, message_count, created_at, updated_at)
          SELECT ?, w.phone,
                 (SELECT c.id FROM contacts c WHERE c.lead_id = l.id LIMIT 1),
                 COALESCE(json_extract(l.doc, '$.name'), ''),
                 MAX(w.at), COUNT(*), ?, ?
          FROM web_log w
          LEFT JOIN leads l ON l.id = (SELECT l2.id FROM leads l2 WHERE json_extract(l2.doc, '$.phone') = w.phone ORDER BY l2.id LIMIT 1)
          WHERE w.phone IS NOT NULL AND w.phone <> ''
          GROUP BY w.phone
          ON CONFLICT(org_id, phone) DO UPDATE SET
            last_message_at = excluded.last_message_at,
            message_count = excluded.message_count,
            updated_at = excluded.updated_at,
            display_name = CASE WHEN excluded.display_name <> '' THEN excluded.display_name ELSE whatsapp_conversations.display_name END,
            lead_id = COALESCE(excluded.lead_id, whatsapp_conversations.lead_id)
        `).run(org, now, now);
        // Only real conversation turns become messages; agent log events (Opening/Attempt/…) stay in web_log.
        db.prepare(`
          INSERT OR IGNORE INTO whatsapp_messages(org_id, conversation_id, source_key, role, body, sent_at, created_at)
          SELECT ?, c.id, 'web:' || w.k, w.role, COALESCE(w.body, ''), w.at,
                 strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(w.at, 0) / 1000.0, 'unixepoch')
          FROM web_log w
          JOIN whatsapp_conversations c ON c.org_id = ? AND c.phone = w.phone
          WHERE lower(COALESCE(w.role, '')) IN ('customer', 'ai')
        `).run(org, org);
        db.prepare(`
          INSERT OR IGNORE INTO ai_conversation_history(org_id, source, source_id, role, content, created_at)
          SELECT ?, 'web_log', w.k, w.role, COALESCE(w.body, ''),
                 strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(w.at, 0) / 1000.0, 'unixepoch')
          FROM web_log w
          WHERE lower(COALESCE(w.role, '')) IN ('customer', 'ai')
        `).run(org);
        db.prepare(`
          INSERT OR IGNORE INTO ai_generated_responses(org_id, conversation_id, source, source_id, phone, response, created_at)
          SELECT ?, c.id, 'web_log', w.k, w.phone, COALESCE(w.body, ''),
                 strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(w.at, 0) / 1000.0, 'unixepoch')
          FROM web_log w
          JOIN whatsapp_conversations c ON c.org_id = ? AND c.phone = w.phone
          WHERE lower(COALESCE(w.role, '')) IN ('ai', 'assistant')
        `).run(org, org);
      }
      if (tableExists(db, "chats")) {
        db.prepare(`
          INSERT OR IGNORE INTO whatsapp_conversations(org_id, phone, display_name, last_message_at, message_count, created_at, updated_at)
          SELECT ?, phone, '', MAX(at), COUNT(*), ?, ? FROM chats WHERE phone IS NOT NULL AND phone <> '' GROUP BY phone
          ON CONFLICT(org_id, phone) DO UPDATE SET last_message_at = excluded.last_message_at, message_count = excluded.message_count, updated_at = excluded.updated_at
        `).run(org, now, now);
        // The web agent's log and the inbox store can both contain the same turn; a message already
        // captured from web_log (same role, body and approximately the same time) is not duplicated.
        db.prepare(`
          INSERT OR IGNORE INTO whatsapp_messages(org_id, conversation_id, source_key, role, body, sent_at, created_at)
          SELECT ?, c.id, 'chat:' || ch.mid, COALESCE(ch.role, 'Unknown'), COALESCE(ch.body, ''), ch.at,
                 strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(ch.at, 0) / 1000.0, 'unixepoch')
          FROM chats ch
          JOIN whatsapp_conversations c ON c.org_id = ? AND c.phone = ch.phone
          WHERE NOT EXISTS (
            SELECT 1 FROM whatsapp_messages m
            WHERE m.conversation_id = c.id
              AND lower(m.role) = lower(COALESCE(ch.role, ''))
              AND m.body = COALESCE(ch.body, '')
              AND ABS(COALESCE(m.sent_at, 0) - COALESCE(ch.at, 0)) <= 120000
          )
        `).run(org, org);
      }

      // Keep the denormalised message counter exact regardless of how many sources fed the conversation.
      db.exec(`
        UPDATE whatsapp_conversations
        SET message_count = (SELECT COUNT(*) FROM whatsapp_messages m WHERE m.conversation_id = whatsapp_conversations.id)
      `);

      // AI assistant conversations (ai_messages) are mirrored into the canonical AI history tables.
      if (tableExists(db, "ai_messages")) {
        db.prepare(`
          INSERT OR IGNORE INTO ai_conversation_history(org_id, source, source_id, role, content, created_at)
          SELECT ?, 'ai_chat', CAST(m.id AS TEXT), m.role, m.content, COALESCE(m.created_at, ?)
          FROM ai_messages m
        `).run(org, now);
        db.prepare(`
          INSERT OR IGNORE INTO ai_generated_responses(org_id, conversation_id, source, source_id, phone, response, created_at)
          SELECT ?, NULL, 'ai_chat', CAST(m.id AS TEXT), NULL, m.content, COALESCE(m.created_at, ?)
          FROM ai_messages m WHERE m.role = 'assistant'
        `).run(org, now);
      }

      // Application settings snapshot.
      if (tableExists(db, "app_settings")) {
        db.prepare(`
          INSERT INTO application_settings(org_id, key, value, updated_at)
          SELECT ?, key, value, ? FROM app_settings
          WHERE true
          ON CONFLICT(org_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        `).run(org, now);
      }
      db.exec("RELEASE SAVEPOINT sd_local_sync");
    } catch (error) {
      try { db.exec("ROLLBACK TO SAVEPOINT sd_local_sync"); db.exec("RELEASE SAVEPOINT sd_local_sync"); } catch { /* ignore */ }
      throw error;
    }
    return summaryCounts();
  }

  function summaryCounts() {
    const counts = {};
    for (const table of ["leads", "contacts", "customers", ...ENTITY_TABLES.slice(2)]) {
      if (!tableExists(db, table)) { counts[table] = 0; continue; }
      counts[table] = table === "leads"
        ? db.prepare("SELECT COUNT(*) AS n FROM leads").get().n
        : db.prepare(`SELECT COUNT(*) AS n FROM "${table}" WHERE org_id = ?`).get(org).n;
    }
    return counts;
  }

  function integrity() {
    const quick = db.prepare("PRAGMA quick_check").get();
    const full = db.prepare("PRAGMA integrity_check").get();
    const fk = db.prepare("PRAGMA foreign_key_check").all();
    return {
      ok: quick.quick_check === "ok" && full.integrity_check === "ok" && fk.length === 0,
      quick: quick.quick_check,
      integrity: full.integrity_check,
      foreignKeyViolations: fk.length,
    };
  }

  function listBackups() {
    if (!fs.existsSync(backupDir)) return [];
    return fs.readdirSync(backupDir)
      .filter((name) => BACKUP_RE.test(name))
      .sort()
      .reverse()
      .map((name) => {
        const file = path.join(backupDir, name);
        let needsPassphrase = false;
        try {
          const fd = fs.openSync(file, "r");
          const header = Buffer.alloc(BACKUP_MAGIC.length + 1);
          fs.readSync(fd, header, 0, header.length, 0);
          fs.closeSync(fd);
          needsPassphrase = header[BACKUP_MAGIC.length] === 1;
        } catch { /* unreadable headers are reported as passphrase-protected */ needsPassphrase = true; }
        return { name, at: Number(name.match(BACKUP_RE)[1]), bytes: fs.statSync(file).size, encrypted: true, needsPassphrase };
      });
  }

  function backupSecret() {
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    if (!fs.existsSync(secretFile)) {
      fs.writeFileSync(secretFile, randomBytes(32).toString("hex"), { encoding: "utf8", mode: 0o600, flag: "wx" });
      try { fs.chmodSync(secretFile, 0o600); } catch { /* Windows ACLs follow the user profile. */ }
    }
    const secret = fs.readFileSync(secretFile, "utf8").trim();
    if (secret.length < 32) throw new Error("Local backup key is missing or damaged.");
    return secret;
  }

  /**
   * Creates an encrypted backup (.sdb) of the live database. Without a passphrase the workspace's
   * local 256-bit backup key is used; with a passphrase the key is derived from the passphrase only,
   * so the file can be restored on another PC that does not have the local key.
   */
  async function createBackup({ passphrase = "" } = {}) {
    const secret = passphrase ? "" : backupSecret();
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = Date.now();
    const plainFile = path.join(backupDir, `scoutdesk-restore-${stamp}-${randomBytes(4).toString("hex")}.db`);
    try {
      await backup(db, plainFile);
      const check = new DatabaseSync(plainFile, { readOnly: true });
      try {
        if (check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error("Backup verification failed.");
      } finally {
        check.close();
      }
      const plain = fs.readFileSync(plainFile);
      const flags = Buffer.from([passphrase ? 1 : 0]);
      const salt = randomBytes(16);
      const iv = randomBytes(12);
      const key = scryptSync(String(passphrase || secret), salt, 32, { N: 16384, r: 8, p: 1 });
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const aad = Buffer.concat([BACKUP_MAGIC, flags, salt, iv]);
      cipher.setAAD(aad);
      const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
      const tag = cipher.getAuthTag();
      const digest = Buffer.from(sha256(plain), "hex");
      const output = path.join(backupDir, `scoutdesk-backup-${stamp}-${randomBytes(3).toString("hex")}.sdb`);
      fs.writeFileSync(output, Buffer.concat([aad, tag, digest, ciphertext]), { mode: 0o600 });
      for (const old of listBackups().slice(KEEP_BACKUPS)) {
        try { fs.unlinkSync(path.join(backupDir, old.name)); } catch { /* best effort */ }
      }
      return { name: path.basename(output), bytes: fs.statSync(output).size, at: stamp, needsPassphrase: Boolean(passphrase), integrity: "ok" };
    } finally {
      try { fs.rmSync(plainFile, { force: true }); } catch { /* ignore */ }
    }
  }

  function readPlainBackup(name, passphrase = "") {
    if (!BACKUP_RE.test(String(name || ""))) throw new Error("Unknown backup file.");
    const file = path.join(backupDir, name);
    if (!fs.existsSync(file)) throw new Error("Backup file not found.");
    const raw = fs.readFileSync(file);
    const head = BACKUP_MAGIC.length + 1 + 16 + 12 + 16 + 32;
    if (raw.length <= head || !raw.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)) throw new Error("This is not a Scoutdesk encrypted backup.");
    const flags = raw[BACKUP_MAGIC.length];
    const needsPassphrase = flags === 1;
    if (needsPassphrase && !passphrase) {
      const error = new Error("This backup is protected by a passphrase. Enter the passphrase used when it was created.");
      error.code = "passphrase_required";
      throw error;
    }
    let offset = BACKUP_MAGIC.length + 1;
    const salt = raw.subarray(offset, offset + 16); offset += 16;
    const iv = raw.subarray(offset, offset + 12); offset += 12;
    const tag = raw.subarray(offset, offset + 16); offset += 16;
    const digest = raw.subarray(offset, offset + 32); offset += 32;
    const ciphertext = raw.subarray(offset);
    const secret = needsPassphrase ? "" : backupSecret();
    const key = scryptSync(String(passphrase || secret), salt, 32, { N: 16384, r: 8, p: 1 });
    let plain;
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(Buffer.concat([BACKUP_MAGIC, Buffer.from([flags]), salt, iv]));
      decipher.setAuthTag(tag);
      plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      throw new Error("Backup could not be decrypted. Check the passphrase or the backup file.");
    }
    if (sha256(plain) !== digest.toString("hex")) throw new Error("Backup integrity check failed.");
    return plain;
  }

  /** Restores an encrypted backup into the live database inside one transaction. */
  function restoreBackup(name, { passphrase = "" } = {}) {
    const plain = readPlainBackup(name, passphrase);
    fs.mkdirSync(backupDir, { recursive: true });
    const temp = path.join(backupDir, `scoutdesk-restore-${Date.now()}-${randomBytes(4).toString("hex")}.db`);
    fs.writeFileSync(temp, plain, { mode: 0o600 });
    try {
      const check = new DatabaseSync(temp, { readOnly: true });
      try {
        if (check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error("Backup database failed its integrity check.");
        if (!tableExists(check, "leads") || !tableExists(check, "web_log") || !tableExists(check, "staff")) {
          throw new Error("Backup does not look like a Scoutdesk workspace database.");
        }
      } finally {
        check.close();
      }
      const quoted = temp.replace(/'/g, "''");
      db.exec("PRAGMA foreign_keys = OFF");
      db.exec(`ATTACH DATABASE '${quoted}' AS restored`);
      try {
        const current = db.prepare("SELECT name, sql FROM main.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
        const currentNames = new Set(current.map((row) => row.name));
        const restored = db.prepare("SELECT name, sql FROM restored.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
        db.exec("BEGIN IMMEDIATE");
        try {
          for (const table of current) db.exec(`DELETE FROM main."${table.name.replace(/"/g, '""')}"`);
          for (const table of restored) {
            const safe = table.name.replace(/"/g, '""');
            if (!currentNames.has(table.name)) {
              // A table that exists in the backup but not yet in this workspace is recreated from the backup schema.
              db.exec(String(table.sql || "").replace(/^CREATE TABLE\s+/i, "CREATE TABLE IF NOT EXISTS "));
              if (table.sql && !/^CREATE TABLE\s/i.test(table.sql)) throw new Error("Unsupported table definition in backup.");
            }
            if (currentNames.has(table.name) || tableExists(db, table.name)) {
              db.exec(`INSERT INTO main."${safe}" SELECT * FROM restored."${safe}"`);
            }
          }
          db.exec("COMMIT");
        } catch (error) {
          try { db.exec("ROLLBACK"); } catch { /* ignore */ }
          throw error;
        }
      } finally {
        try { db.exec("DETACH DATABASE restored"); } catch { /* ignore */ }
        db.exec("PRAGMA foreign_keys = ON");
      }
      sync();
      return { restored: name, integrity: integrity(), counts: summaryCounts() };
    } finally {
      try { fs.rmSync(temp, { force: true }); } catch { /* ignore */ }
    }
  }

  function exportData() {
    const rows = (sql, ...args) => db.prepare(sql).all(...args);
    const leads = rows("SELECT id, doc FROM leads ORDER BY id").map((row) => {
      try { return { id: row.id, ...JSON.parse(row.doc) }; } catch { return { id: row.id }; }
    });
    const conversations = rows("SELECT * FROM whatsapp_conversations WHERE org_id = ? ORDER BY last_message_at DESC", org).map((conversation) => ({
      ...conversation,
      messages: rows("SELECT role, body, sent_at, created_at FROM whatsapp_messages WHERE conversation_id = ? ORDER BY COALESCE(sent_at, 0), id", conversation.id),
    }));
    const stages = rows("SELECT stage, COUNT(*) AS count FROM customers WHERE org_id = ? GROUP BY stage ORDER BY count DESC", org);
    const usage = rows("SELECT COALESCE(SUM(input_tokens),0) AS input_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens, COUNT(*) AS requests FROM local_usage_records WHERE org_id = ?", org)[0] || {};
    return {
      format: "scoutdesk-local-export",
      format_version: 1,
      generated_at: iso(),
      organisation_id: org,
      notice: "This file contains customer records exported from your local Scoutdesk workspace. Store it securely.",
      leads,
      contacts: rows("SELECT * FROM contacts WHERE org_id = ? ORDER BY id", org),
      customers: rows("SELECT * FROM customers WHERE org_id = ? ORDER BY id", org),
      conversations,
      campaigns: rows("SELECT * FROM campaigns WHERE org_id = ? ORDER BY id", org),
      campaign_contacts: rows("SELECT * FROM campaign_contacts WHERE org_id = ? ORDER BY id", org),
      bookings: rows("SELECT * FROM bookings WHERE org_id = ? ORDER BY id", org),
      sales: rows("SELECT * FROM sales WHERE org_id = ? ORDER BY id", org),
      products: rows("SELECT * FROM products WHERE org_id = ? ORDER BY id", org),
      customer_notes: rows("SELECT * FROM customer_notes WHERE org_id = ? ORDER BY id", org),
      followups: rows("SELECT * FROM followups WHERE org_id = ? ORDER BY id", org),
      ai_conversation_history: rows("SELECT * FROM ai_conversation_history WHERE org_id = ? ORDER BY id", org),
      ai_generated_responses: rows("SELECT * FROM ai_generated_responses WHERE org_id = ? ORDER BY id", org),
      local_usage_records: rows("SELECT * FROM local_usage_records WHERE org_id = ? ORDER BY id", org),
      reports: {
        totals: {
          leads: leads.filter((lead) => !lead.deletedAt).length,
          contacts: rows("SELECT COUNT(*) AS n FROM contacts WHERE org_id = ?", org)[0].n,
          conversations: conversations.length,
          messages: conversations.reduce((total, item) => total + item.messages.length, 0),
          sales_count: rows("SELECT COUNT(*) AS n FROM sales WHERE org_id = ?", org)[0].n,
          sales_amount_cents: rows("SELECT COALESCE(SUM(amount_cents),0) AS n FROM sales WHERE org_id = ? AND status = 'paid'", org)[0].n,
        },
        pipeline_by_stage: stages,
        ai_usage: { requests: usage.requests || 0, input_tokens: usage.input_tokens || 0, output_tokens: usage.output_tokens || 0 },
      },
    };
  }

  function recordUsage({ provider = null, model = null, input_tokens = 0, output_tokens = 0, cost_minor = 0, purpose = "assistant", at = Date.now() } = {}) {
    try {
      db.prepare("INSERT INTO local_usage_records(org_id, provider, model, input_tokens, output_tokens, cost_minor, purpose, at, created_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .run(org, provider ? String(provider).slice(0, 80) : null, model ? String(model).slice(0, 160) : null, Math.max(0, Math.round(Number(input_tokens) || 0)), Math.max(0, Math.round(Number(output_tokens) || 0)), Math.max(0, Math.round(Number(cost_minor) || 0)), String(purpose || "assistant").slice(0, 40), Number(at) || Date.now(), iso());
    } catch { /* Local usage accounting must never break an AI response. */ }
  }

  function summary() {
    return {
      organisationId: org,
      counts: summaryCounts(),
      backups: listBackups().slice(0, 8),
      backupDirectory: backupDir,
      integrity: integrity(),
      backupKeyPresent: fs.existsSync(secretFile),
    };
  }

  return { orgId: org, sync, summary, integrity, listBackups, createBackup, restoreBackup, exportData, recordUsage };
}

export { ENTITY_TABLES };
