import http from "node:http";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { readSheet } from "read-excel-file/node";
import { ai, configured } from "./services.js";
import { requiresHumanFollowup } from "./reply-policy.js";
const env = process.env;
export async function parseBook(data) {
  const [header, ...rows] = await readSheet(Buffer.from(data, "base64"));
  if (rows.length > 500) throw Error("Use up to 500 rows per workbook");
  const keys = header.map((v) =>
    String(v)
      .toLowerCase()
      .replace(/[^a-z]/g, ""),
  );
  const col = (...names) => keys.findIndex((k) => names.includes(k));
  const n = col("name", "customername", "clientname", "company"),
    p = col(
      "phone",
      "whatsapp",
      "number",
      "whatsappnumber",
      "mobile",
      "phonenumber",
    );
  if (n < 0 || p < 0) throw Error("First sheet needs Name and Phone headers");
  const seen = new Set();
  return rows.map((row, i) => {
    const get = (j) => String(row[j] ?? "").trim();
    const name = get(n),
      phone = get(p)
        .replace(/^[+]/, "")
        .replace(/[ ()-]/g, ""),
      city = get(col("city")),
      notes = get(col("evidence", "notes"));
    const waOK = /^yes$/i.test(get(col("optin", "whatsappoptin"))) && !!notes;
    const issue =
      !name || !/^([1-9]\d{6,14})$/.test(phone)
        ? "Invalid name or number"
        : seen.has(phone)
          ? "Duplicate in sheet"
          : "";
    if (!issue) seen.add(phone);
    return { row: i + 2, name, phone, city, notes, waOK, issue };
  });
}
export function inbox({
  db,
  all,
  get,
  write,
  event,
  save,
  reply = sendCloud,
  model = ai,
}) {
  db.exec(`CREATE TABLE IF NOT EXISTS chats(id INTEGER PRIMARY KEY,phone TEXT,mid TEXT UNIQUE,at INTEGER,role TEXT,body TEXT);
 CREATE TABLE IF NOT EXISTS agents(phone TEXT PRIMARY KEY,mode TEXT);
 CREATE TABLE IF NOT EXISTS optouts(phone TEXT PRIMARY KEY);`);
  const history = (phone) =>
    db
      .prepare("select * from chats where phone=? order by id desc limit 30")
      .all(phone)
      .reverse();
  const add = (phone, mid, at, role, body) =>
    db
      .prepare(
        "insert or ignore into chats(phone,mid,at,role,body) values(?,?,?,?,?)",
      )
      .run(phone, mid, at, role, body).changes;
  const mode = (phone) =>
    db.prepare("select mode from agents where phone=?").get(phone)?.mode ||
    "Manual";
  function set(phone, value) {
    db.prepare("insert or replace into agents values(?,?)").run(phone, value);
  }
  const blocked = (phone) =>
    !!db.prepare("select 1 from optouts where phone=?").get(phone);
  const allowed = (l) =>
    l && !l.sample && l.waOK && l.stage !== "Blocked" && !blocked(l.phone);
  const enabled = () =>
    !!(
      env.WA_APP_SECRET &&
      env.WA_VERIFY_TOKEN &&
      env.WA_PHONE_ID &&
      env.WA_TOKEN
    );
  const ready = () =>
    enabled() &&
    configured().AI !== "Off" &&
    !!env.HUMAN_CONTACT &&
    !!env.BUSINESS_INFO;
  const last = (phone) =>
    db
      .prepare(
        "select * from chats where phone=? and role='Customer' order by id desc limit 1",
      )
      .get(phone);
  const fresh = (m) =>
    m && m.at <= Date.now() + 60000 && Date.now() - m.at < 86400000;
  const sending = new Set();
  async function deliver(l, text, trigger) {
    const p = l.phone,
      latest = last(p);
    if (
      !allowed(l) ||
      !fresh(latest) ||
      latest.mid !== trigger ||
      sending.has(p) ||
      !enabled()
    )
      throw Error("Check opt-in, latest customer message and 24-hour window");
    if (!text.trim() || text.length > 3500)
      throw Error("Reply must be 1–3500 characters");
    sending.add(p);
    try {
      const id = await reply(p, text);
      add(p, id, Date.now(), "Team", text);
      event(l.id, l.name + " · WhatsApp reply accepted");
    } finally {
      sending.delete(p);
    }
  }
  async function answer(l, thread) {
    const r = await model(
      "Write a brief WhatsApp customer service reply in the customer language. Use only the supplied business facts. No transactions, binding promises, invented prices, collection of private data or booking confirmations. If unsure, requested a person, complaint, or a booking needs confirmation, set handoff true. Return JSON {body:string,handoff:boolean}.",
      {
        facts: env.BUSINESS_INFO || configured().offer,
        conversation: thread.map(({ role, body }) => ({ role, body })),
      },
    );
    if (r.handoff !== false || typeof r.body !== "string" || !r.body.trim())
      return null;
    return r.body.trim().slice(0, 1800);
  }
  const jobs = new Map();
  function receive(m) {
    const p = m.from,
      text = String(m.text?.body || "").trim(),
      at = Number(m.timestamp) * 1000;
    if (!/^[1-9]\d{6,14}$/.test(p) || !m.id || !Number.isFinite(at) || !at)
      return;
    const l = all().find((v) => v.phone === p);
    if (!l || l.sample) return;
    if (!add(p, m.id, at, "Customer", text || "[Non-text message]")) return;
    if (
      /\b(stop|unsubscribe|opt out|do not contact|remove me|don.t message|no more messages)\b/i.test(
        text,
      )
    ) {
      db.prepare("insert or ignore into optouts values(?)").run(p);
      set(p, "Blocked");
      write({ ...l, stage: "Blocked", waOK: false, emailOK: false });
      event(l.id, l.name + " · Opted out");
      return;
    }
    if (l.stage === "Blocked") return;
    if (l.stage !== "Booked") write({ ...l, stage: "Replied" });
    event(l.id, l.name + " · Incoming WhatsApp");
    if (
      !text ||
      requiresHumanFollowup(text) ||
      !allowed(l) ||
      !fresh({ at })
    ) {
      set(p, "Takeover");
      return;
    }
    if (mode(p) !== "AI" || !ready()) return;
    const work = (jobs.get(p) || Promise.resolve())
      .then(async () => {
        if (last(p)?.mid !== m.id || mode(p) !== "AI") return;
        const thread = history(p);
        if (
          thread.filter(
            (x) => x.role === "Team" && Date.now() - x.at < 86400000,
          ).length >= 10
        ) {
          set(p, "Takeover");
          return;
        }
        const body = await answer(l, thread);
        if (last(p)?.mid !== m.id || mode(p) !== "AI") return;
        const current = get(l.id);
        if (current.phone !== p || !allowed(current)) return;
        if (!body) {
          set(p, "Takeover");
          event(l.id, l.name + " · Human follow-up needed");
          return;
        }
        await deliver(
          current,
          "AI assistant · " +
            body +
            "\n\nFor a person, reply HUMAN or contact " +
            env.HUMAN_CONTACT +
            ". Reply STOP to opt out.",
          m.id,
        );
      })
      .catch(() => {
        set(p, "Takeover");
        event(
          l.id,
          l.name + " · Reply unconfirmed. Check provider before following up.",
        );
      });
    jobs.set(p, work);
    work.finally(() => {
      if (jobs.get(p) === work) jobs.delete(p);
    });
    return work;
  }
  function webhook(req, res) {
    const u = new URL(req.url, "http://localhost");
    if (u.pathname !== "/whatsapp" || !enabled()) {
      res.writeHead(404).end();
      return;
    }
    if (
      req.method === "GET" &&
      u.searchParams.get("hub.mode") === "subscribe" &&
      u.searchParams.get("hub.verify_token") === env.WA_VERIFY_TOKEN
    ) {
      res.end(u.searchParams.get("hub.challenge"));
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(403).end();
      return;
    }
    let chunks = [],
      size = 0;
    req.on("data", (b) => {
      size += b.length;
      if (size > 1000000) req.destroy();
      else chunks.push(b);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks),
          expected = Buffer.from(
            "sha256=" +
              createHmac("sha256", env.WA_APP_SECRET).update(raw).digest("hex"),
          ),
          sig = Buffer.from(req.headers["x-hub-signature-256"] || "");
        if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) {
          res.writeHead(403).end();
          return;
        }
        for (const entry of JSON.parse(raw).entry || [])
          for (const change of entry.changes || []) {
            const v = change.value;
            if (v?.metadata?.phone_number_id !== env.WA_PHONE_ID) continue;
            for (const m of v.messages || []) receive(m);
          }
        res.end("OK");
      } catch {
        res.writeHead(400).end();
      }
    });
  }
  let batch;
  async function action(a, x) {
    if (a === "book") {
      const rows = await parseBook(x.data),
        known = new Set(all().map((l) => l.phone));
      for (const r of rows)
        if (known.has(r.phone) || blocked(r.phone))
          r.issue = "Existing or blocked";
      batch = { token: randomUUID(), rows };
      return batch;
    }
    if (a === "import") {
      if (!batch || batch.token !== x.token)
        throw Error("Preview the sheet again");
      const rows = batch.rows;
      batch = null;
      let added = 0,
        errors = [];
      for (const r of rows) {
        if (r.issue) {
          errors.push("Row " + r.row + " · " + r.issue);
          continue;
        }
        try {
          save({
            ...r,
            waOK: r.waOK && x.confirm === true,
            source: "Excel row " + r.row,
          });
          added++;
        } catch (err) {
          errors.push("Row " + r.row + " · " + err.message);
        }
      }
      return { added, errors };
    }
    const l = get(x.id),
      p = l.phone;
    if (!p) throw Error("Add a phone number first");
    if (a === "thread")
      return {
        history: history(p),
        mode: mode(p),
        mid: last(p)?.mid,
        active: !!fresh(last(p)),
        phone: p,
      };
    if (p !== x.phone || !allowed(l))
      throw Error("Verify the customer number and permission");
    if (a === "switch") {
      if (x.on && !ready())
        throw Error(
          "Configure AI, Meta webhook, business facts and human contact in .env first.",
        );
      set(p, x.on ? "AI" : "Manual");
      event(l.id, l.name + " · " + mode(p) + " mode");
      return {};
    }
    if (a === "reply") {
      set(p, "Manual");
      await deliver(l, String(x.body || ""), x.mid);
      return {};
    }
    if (a === "suggest") {
      const thread = history(p);
      if (x.context)
        thread.push({
          role: "Customer",
          body: String(x.context).slice(0, 3000),
        });
      if (!thread.length) throw Error("Paste the customer message first");
      return {
        body:
          (await answer(l, thread)) ||
          "Thanks for your message. I’ll ask a team member to follow up.",
      };
    }
    throw Error("Invalid action");
  }
  return {
    action,
    receive,
    blocked,
    mode,
    ready,
    enabled,
    add,
    set,
    webhook,
    start() {
      if (enabled())
        http
          .createServer(webhook)
          .listen(Number(env.WA_PORT || 4720), "127.0.0.1");
    },
  };
}
async function sendCloud(to, body) {
  if (!/^\d+$/.test(env.WA_PHONE_ID)) throw Error("Invalid Meta phone ID");
  const r = await fetch(
    "https://graph.facebook.com/" +
      (env.WA_VERSION || "v27.0") +
      "/" +
      env.WA_PHONE_ID +
      "/messages",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + env.WA_TOKEN,
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { preview_url: false, body },
      }),
    },
  );
  if (!r.ok)
    throw Error(
      "Meta HTTP " + r.status + ". Check message status before retrying.",
    );
  const id = (await r.json()).messages?.[0]?.id;
  if (!id) throw Error("Unknown delivery state");
  return id;
}
