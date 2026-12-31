import { INVALID_REQUEST_MESSAGE, publicError } from "./error-policy.js";
import {planInstruction} from "./live-commands.js";
import {policy} from "./rules71.js"
import {operations7} from "./operations7.js"
import {learning} from "./learning.js"
import { duplicates } from "./prospect.js";
import { windows, autoStart, setStartup, notifyHold } from "./windows.js";
import { outcomes } from "./outcomes.js";
import { growth } from "./growth.js";
import { team } from "./team.js";
import { salesDesk } from "./sales.js";
import { studio } from "./desk.js";
import { webAgent } from "./web-agent.js";
import { inbox } from "./inbox.js";
import { journal, matches, thread } from "./journal.js";
import { assistant } from "./assistant.js";
import { settingsStore, zylvooCompanyProfile } from "./settings.js";
import { saveOpenRouterKey, saveOpenRouterModel, saveVisionSettings } from "./ai-config.js";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { randomUUID, createHash } from "node:crypto";
import {
  configured,
  ai,
  chooseResearchLink,
  search,
  dispatch,
  setUsageSink,
} from "./services.js";
import { applyLicenseEnv, currentLicense, isRestricted, licenseView } from "./licence-state.js";
import { createLocalStore } from "./local-data.js";
import { valid, launch, inspect, practice } from "./browser.js";
applyLicenseEnv(process.env);
const port = Number(process.env.PORT || 4719),
  host = "127.0.0.1:" + port,
  origin = "http://" + host;
mkdirSync("data", { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || "data/scoutdesk.db");
db.exec(`CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY AUTOINCREMENT,doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, at TEXT, lead INTEGER, entry TEXT, fingerprint TEXT UNIQUE);`);
db.exec(
  "create table if not exists web_log(k text primary key,phone text,at integer,role text,body text)",
);
// Local-first store: the signed-in organisation's own SQLite file (scoped by the desktop main process).
const localStore = createLocalStore(db, {
  orgId: currentLicense().organizationId || "local",
});
setUsageSink((usage) => localStore.recordUsage(usage));
try {
  localStore.sync();
} catch (error) {
  console.warn("Local data sync skipped", error.message);
}
setInterval(() => {
  try {
    localStore.sync();
  } catch {
    /* Mirror sync is best-effort; working tables remain authoritative for the UI. */
  }
}, 30000).unref();
for (const row of db
  .prepare(
    "select l.id,l.doc from leads l join web_log w on w.phone=(json_extract(l.doc,'$.phone')) where w.k like 'first:%' and w.role='Opening'",
  )
  .all()) {
  const lead = JSON.parse(row.doc);
  if (["New", "Drafted"].includes(lead.stage)) {
    lead.stage = "Contacted";
    db.prepare("update leads set doc=? where id=?").run(
      JSON.stringify(lead),
      row.id,
    );
  }
}
const appSettings = settingsStore(db);
db.exec(
  "create table if not exists app_migrations(name text primary key,applied_at text not null)",
);
if (
  !db
    .prepare("select name from app_migrations where name=?")
    .get("zylvoo-company-profile-v1")
) {
  appSettings.save({ ...appSettings.get(), ...zylvooCompanyProfile });
  db.prepare("insert into app_migrations values(?,?)").run(
    "zylvoo-company-profile-v1",
    new Date().toISOString(),
  );
}
const all = (includeDeleted = false) => {
  const rows = db
    .prepare("select * from leads order by id desc")
    .all()
    .map((row) => ({ ...JSON.parse(row.doc), id: row.id }));
  return includeDeleted ? rows : rows.filter((lead) => !lead.deletedAt);
};
const get = (id, includeDeleted = false) => {
  let x = all(includeDeleted).find((v) => v.id === Number(id));
  if (!x) throw Error("Lead not found");
  return x;
};
function event(id, entry, key = null) {
  db.prepare(
    "insert into history(at,lead,entry,fingerprint) values(?,?,?,?)",
  ).run(new Date().toISOString(), id, entry, key);
}
const write = (x) =>
  db.prepare("update leads set doc=? where id=?").run(JSON.stringify(x), x.id);
const busy = new Set();
const duplicate = (l, id, auto = false) =>
  all().some(
    (v) =>
      v.id !== id &&
      ((l.email && v.email === l.email) ||
        (l.phone && v.phone === l.phone) ||
        (v.name.toLowerCase() === l.name.toLowerCase() &&
          v.city.toLowerCase() === l.city.toLowerCase()) ||
        (auto && v.source && v.source === l.source)),
  );
function save(x, auto = false, actor="") {
  let old = x.id ? get(x.id) : {},
    l = { ...old };
  if (busy.has(old.id)) throw Error("Send in progress");
  for (let k of ["name", "city", "email", "phone", "source", "notes"])
    l[k] = String(x[k] ?? old[k] ?? "")
      .trim()
      .slice(0, 1500);
  l.phone = l.phone.replace(/[+ ().-]/g, "").replace(/^00/, "");
  l.email = l.email.toLowerCase();
  if (
    !l.name ||
    (l.email && !/^[a-z0-9_.+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(l.email)) ||
    (l.phone && !/^\d{7,15}$/.test(l.phone))
  )
    throw Error("Check name, email and phone number");
  if (duplicate(l, old.id, auto)) throw Error("Duplicate skipped");
  l.sample =
    !!old.sample || !!(auto && x.sample) || l.email.endsWith(".example");
  l.stage = old.stage === "Blocked" ? "Blocked" : x.stage || old.stage || "New";
  if (
    ![
      "New",
      "Drafted",
      "Contacted",
      "Replied",
      "Qualified",
      "Demo Requested",
      "Booked",
      "Converted",
      "Lost",
      "Blocked",
    ].includes(l.stage)
  )
    throw Error("Invalid stage");
  l.emailOK = !!x.emailOK && !!l.email && l.stage !== "Blocked" && !l.sample;
  l.waOK =
    !!x.waOK &&
    /^[1-9]\d{6,14}$/.test(l.phone) &&
    l.stage !== "Blocked" &&
    !l.sample;
  if (old.phone && old.phone !== l.phone) delete l.waOptInEvidence;
  if (wa.blocked(l.phone)) {
    l.stage = "Blocked";
    l.waOK = false;
    l.emailOK = false;
  }
  if (l.waOK && !old.waOK && !l.waOptInEvidence && l.notes.trim().length < 8)
    throw Error(
      "Add a WhatsApp opt-in evidence reference in Notes before confirming.",
    );
  if(!l.waOK)delete l.waOptInEvidence;
  else if(actor&&!l.waOptInEvidence&&l.notes.trim().length>=8)l.waOptInEvidence={source:l.notes.trim().slice(0,300),confirmedBy:actor,confirmedAt:new Date().toISOString()};
  if (old.phone && (!l.waOK || old.phone !== l.phone))
    wa.set(old.phone, "Manual");
  if (old.id && ["Converted", "Booked", "Lost", "Blocked"].includes(l.stage))
    ops.cancel(l.id);
  if (old.id) write(l);
  else
    l.id = Number(
      db.prepare("insert into leads(doc) values(?)").run(JSON.stringify(l))
        .lastInsertRowid,
    );
  if (old.id && (old.phone !== l.phone || !l.waOK || l.stage === "Blocked"))
    db.prepare(
      "update web_followups set status='cancelled',reason='Lead permission or eligibility changed.' where lead=? and status='scheduled'",
    ).run(l.id);
  event(
    l.id,
    l.name + " · " + (old.id ? "Updated" : "Added") + " · " + l.stage,
  );
  return l;
}
let job = { running: false, logs: [], results: [] },
  shot,
  browser;
async function research(x) {
  job = { running: true, logs: [], results: [], stop: false };
  shot = null;
  const log = (msg, img) => {
    job.logs.unshift(msg);
    if (img) shot = img;
  };
  try {
    let n = Math.min(20, Math.max(1, Number(x.limit) || 5));
    let urls =
      x.mode === "practice"
        ? [practice]
        : x.mode === "search"
          ? await search(x.query, n)
          : [...new Set(x.urls.trim().split(/\s+/))].slice(0, n);
    if (!urls.length)
      throw Error("No websites found. Try a more specific search.");
    if (job.stop) return;
    browser = await launch();
    for (let url of urls) {
      if (job.stop) break;
      try {
        log("Opening " + valid(url).hostname);
        let l = await inspect(
          browser,
          url,
          x.goal,
          x.useAI,
          log,
          () => job.stop,
        );
        if (job.stop) break;
        l.city = x.city || "";
        job.results.push(l);
        if (!l.email && !l.phone) {
          log("No contact found · " + l.name);
          continue;
        }
        if (!/^\d{7,15}$/.test(l.phone)) l.phone = "";
        if (!l.email && !l.phone) continue;
        save(l, true);
        log("Saved " + l.name);
      } catch (err) {
        log(err.message.slice(0, 280));
      }
    }
  } catch (err) {
    log(err.message.slice(0, 400));
  } finally {
    await browser?.close().catch(() => {});
    browser = null;
    log(job.stop ? "Stopped" : "Finished");
    job.running = false;
  }
}
const wa = inbox({ db, all, get, write, event, save });
const users = team(db, { accountEmail: currentLicense().accountEmail }),
  sales = salesDesk(db, appSettings, event),
  desk = studio(save);
db.exec(
  "CREATE TABLE IF NOT EXISTS web_log(k TEXT PRIMARY KEY,phone TEXT,at INTEGER,role TEXT,body TEXT)",
);
const ops = growth({ db, get, all, write, event, sales, appSettings });
const web = webAgent({
  listContacts: () => all(),
  notifyHold: () =>
    process.env.SD_ENGINE === "electron"
      ? process.send?.({ alert: "handover" })
      : notifyHold(),
  ops,
  lookupLead: (phone) => all().find((l) => l.phone === phone),
  findLead: (phone, name) =>
    all(true).find((l) => l.phone === phone) ||
    save({
      name: "WhatsApp +" + phone,
      phone,
      source: "WhatsApp inbound",
      notes: "Incoming enquiry only. No marketing permission.",
    }),
  sales,
  db,
  get,
  write,
  event,
  wa,
  dailyLimit: () => appSettings.get().whatsappDailyLimit,
  followupSettings: () => appSettings.get(),
});

const brain64=learning(db);
const assistantChat = assistant({
  db,
  context: (allowed, question = "") =>
    !allowed
      ? {
          ...brain64.context("",question),businessName: process.env.BUSINESS_NAME,
          offer: process.env.OFFER,
          info: process.env.BUSINESS_INFO,
        }
      : {
          offer: process.env.OFFER || configured().offer,
          info: process.env.BUSINESS_INFO || "",
          businessName: process.env.BUSINESS_NAME || "",
          businessType: process.env.BUSINESS_TYPE || "",
          targetAudience: process.env.TARGET_AUDIENCE || "",
          ...brain64.context("",question),approvedTrainingDocuments: sales.trainingDocuments(question),
          selectedCustomers: matches(all(), question).map((l) => ({
            name: l.name,
            stage: l.stage,
            phone: l.phone,
            history: thread(db,l.phone||"").slice(-12).map(({at,role,body})=>({at,role,body:body.slice(0,450)})),
          })),
          liveLeads: all()
            .slice(0, 200)
            .map((lead) => ({
              id: lead.id,
              name: lead.name,
              phone: lead.phone,
              city: lead.city,
              stage: lead.stage,
              waOptedIn: !!lead.waOK,
              held: !!sales.signal(lead.id)?.held,
              assigned: sales.signal(lead.id)?.assigned || "",
              score: sales.signal(lead.id)?.score || 0,
              reason: sales.signal(lead.id)?.reason || "",
            })),
          whatsappStatus: db
            .prepare(
              "select phone,status,reason,at from whatsapp_status order by at desc limit 200",
            )
            .all(),
          recentWhatsApp: db
            .prepare(
              "select phone,at,role,body from web_log order by at desc limit 50",
            )
            .all(),
          recentActivity: db
            .prepare(
              "select at,lead,entry from history order by id desc limit 100",
            )
            .all(),
          operations: {
            ...web.pulse(),
            daily: web.dailyStatus(),
            total: all().length,
            held: db
              .prepare("select count(*) n from signals where held=1")
              .get().n,
            stages: db
              .prepare(
                "select json_extract(doc,'$.stage') stage,count(*) n from leads where json_extract(doc,'$.deletedAt') is null group by stage",
              )
              .all(),
          },
        },
});
const rules71=policy(db)
const control=operations7({db,get,all,write,event,web,sales,users});
const approvals = new Map();
async function action(a, x, me = { name: "system" }) {
  if (["webReconcile","webAvailability", "webMode"].includes(a)) users.check(me, "lead");
  if (["webFindChat","webReplyOnce","webTypingTest"].includes(a)) users.check(me,"webJournal");
  if (["webJournal", "webJournalDelete", "webJournalDeleteAll"].includes(a)) {
    if (a !== "webJournal") users.check(me, "webJournal");
    return journal(db, all(), a === "webJournalDelete" ? { deleteId: x.id } : a === "webJournalDeleteAll" ? { deleteAll: true } : x);
  }
  if (a === "webSendDocument") {
    users.check(me, "training");
    users.check(me, "sales");
    const file = db
      .prepare(
        "select name,mime,data from ai_business_documents where id=? and approved=1",
      )
      .get(Number(x.documentId));
    if (!file) throw Error("Choose an approved document");
    return web.action(a, {
      id: x.id,
      name: file.name,
      mime: file.mime,
      data: Buffer.from(file.data).toString("base64"),
    });
  }
  if (a==="chatLivePlan") {users.check(me,"webOpen");users.check(me,"webHistory");return planInstruction(x.message,configured().AI==="Off"?null:ai)}
  if (a.startsWith("web")) return web.action(a, x);
  if (a.startsWith("chat")) {
    const result = await assistantChat.action(a, x, users.can(me, "sales"));
    if (["chatRename", "chatTrash", "chatRestore", "chatPurge"].includes(a))
      event(null, me.name + " · " + a.slice(4) + " AI conversation");
    return result;
  }
  if (a === "trash")
    return {
      leads: all(true).filter((lead) => lead.deletedAt),
      conversations: (await assistantChat.action("chatTrashList", {}))
        .conversations,
    };
  if (a === "leadTrashBulk") {
    if (!Array.isArray(x.ids) || !x.ids.length || x.ids.length > 500)
      throw Error("Select 1–500 leads.");
    const ids = [...new Set(x.ids.map(Number))];
    if (x.duplicatesOnly) {
      const safe = new Set(
        duplicates(
          all().map((l) => ({
            ...l,
            signal: sales.signal(l.id),
            webAttempted: !!db
              .prepare("select 1 from web_log where phone=?")
              .get(l.phone),
          })),
        )
          .filter((l) => l.safe)
          .map((l) => l.id),
      );
      if (ids.some((id) => !safe.has(id)))
        throw Error("Duplicate list changed. Refresh before continuing.");
    }
    for (const id of ids) {
      get(id);
      if (busy.has(id)) throw Error("Send in progress");
    }
    for (const id of ids) await action("leadTrash", { id }, me);
    return { deleted: ids.length };
  }
  if (a === "leadTrash") {
    const lead = get(x.id);
    if (busy.has(lead.id)) throw Error("Send in progress");
    await web.action("webPause", { id: lead.id });
    ops.cancel(lead.id);
    lead.deletedAt = new Date().toISOString();
    lead.deletedBy = me.name;
    write(lead);
    db.prepare(
      "update web_followups set status='cancelled',reason='Lead moved to Trash.' where lead=? and status='scheduled'",
    ).run(lead.id);
    event(lead.id, lead.name + " · Moved to Trash");
    return {};
  }
  if (a === "leadRestore") {
    const lead = get(x.id, true);
    if (!lead.deletedAt) throw Error("Lead is not in Trash");
    const restored = { ...lead };
    delete restored.deletedAt;
    delete restored.deletedBy;
    if (duplicate(restored, restored.id))
      throw Error("Cannot restore lead because a duplicate is active.");
    if (wa.blocked(restored.phone)) {
      restored.stage = "Blocked";
      restored.waOK = false;
      restored.emailOK = false;
    }
    write(restored);
    event(restored.id, restored.name + " · Restored from Trash");
    return {};
  }
  if (a === "leadPurge") {
    const lead = get(x.id, true);
    if (!lead.deletedAt)
      throw Error("Move lead to Trash before permanent deletion");
    if (busy.has(lead.id)) throw Error("Send in progress");
    await web.action("webPause", { id: lead.id });
    db.prepare(
      "update web_followups set status='cancelled',reason='Lead permanently deleted.' where lead=? and status='scheduled'",
    ).run(lead.id);
    event(lead.id, lead.name + " · Permanently deleted from Trash");
    db.prepare("delete from leads where id=?").run(lead.id);
    return {};
  }
  if (a === "settingsSave") {
    const saved = appSettings.save(x);
    if (!saved.whatsappFollowupEnabled)
      db.prepare(
        "update web_followups set status='cancelled',reason='Follow-ups disabled in Settings.' where status='scheduled'",
      ).run();
    return saved;
  }
  if (a === "aiKeySave") {
    saveOpenRouterKey(x.key);
    return { saved: true, provider: "OpenRouter" };
  }
  if (a === "aiModelSave") {
    const result = saveOpenRouterModel(x.model);
    return { saved: true, ...result };
  }
  if (a === "aiVisionSave") {
    const result = saveVisionSettings(x.model, x.enabled);
    return { saved: true, ...result };
  }
  if (a === "aiConnect") {
    const provider = configured().AI;
    if (provider === "Off")
      throw Error(
        "Save an OpenRouter key or configure another AI provider first.",
      );
    const text = await ai("Return JSON with connected set to true.", {});
    if (text.connected !== true)
      throw Error("The AI provider did not pass its connection test.");
    return { provider, connected: true, message: "Chat API connected." };
  }
  if (a === "aiTest") {
    const provider = configured().AI;
    if (provider === "Off")
      throw Error(
        "AI is Off. Connect OpenRouter in Settings or configure OPENAI_API_KEY or OLLAMA_MODEL privately.",
      );
    const text = await ai("Return JSON with connected set to true.", {});
    if (text.connected !== true)
      throw Error("The configured AI provider did not pass the text test.");
    const decision = await chooseResearchLink({
      goal: "Test research link selection",
      links: [],
    });
    if (decision.next !== -1)
      throw Error("The configured AI provider did not pass the research test.");
    return { provider, text: true, research: true };
  }
  if (
    ["switch", "reply"].includes(a) ||
    (x.channel === "wa" && ["send", "preview"].includes(a))
  )
    throw Error("Cloud disabled in Web edition");
  if (["book", "import", "thread", "switch", "reply", "suggest"].includes(a))
    return wa.action(a, x);
  if (a === "leadOptInConfirm") {
    if (
      !Array.isArray(x.ids) ||
      x.ids.length < 1 ||
      x.ids.length > 500 ||
      new Set(x.ids.map(Number)).size !== x.ids.length
    )
      throw Error("Select 1–500 distinct leads.");
    const source = String(x.evidenceSource || "").trim();
    if (!source.length || source.length > 300)
      throw Error("Enter an evidence reference between 1 and 300 characters.");
    if (x.confirm !== true)
      throw Error("Confirm that every selected lead explicitly opted in.");
    const leads = x.ids.map((id) => get(id));
    const confirmedLeads = [];
    for (const lead of leads) {
      if (lead.waOK) continue;
      if (
        lead.sample ||
        lead.stage === "Blocked" ||
        !/^[1-9]\d{6,14}$/.test(lead.phone) ||
        wa.blocked(lead.phone)
      )
        throw Error(
          lead.name +
            " cannot be confirmed: check its phone and blocked status.",
        );
      confirmedLeads.push(lead);
    }
    if (!confirmedLeads.length) return { confirmed: 0 };
    const confirmedAt = new Date().toISOString();
    db.exec("begin");
    try {
      for (const lead of confirmedLeads) {
        write({
          ...lead,
          waOK: true,
          waOptInEvidence: {
            source,
            confirmedAt,
            confirmedBy: me.name,
          },
        });
        event(
          lead.id,
          lead.name + " · WhatsApp opt-in confirmed with evidence",
        );
      }
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
    return { confirmed: confirmedLeads.length };
  }
  if (a === "leadOptInReset") {
    if (
      !Array.isArray(x.ids) ||
      x.ids.length < 1 ||
      x.ids.length > 500 ||
      new Set(x.ids.map(Number)).size !== x.ids.length
    )
      throw Error("Select 1–500 distinct leads.");
    const leads = x.ids.map((id) => get(id));
    const resetLeads = leads.filter((lead) => lead.waOK);
    db.exec("begin");
    try {
      for (const lead of resetLeads) {
        lead.waOK = false;
        delete lead.waOptInEvidence;
        write(lead);
        event(
          lead.id,
          lead.name + " · Manual WhatsApp opt-in confirmation reset",
        );
      }
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
    return { reset: resetLeads.length };
  }
  if (a === "lead") return save(x,false,me.name);
  if (a === "run") {
    if (job.running) throw Error("Research already running");
    if (x.useAI && configured().AI === "Off")
      throw Error("Configure an AI provider in .env first");
    void research(x);
    return {};
  }
  if (a === "stop") {
    job.stop = true;
    await browser?.close();
    return {};
  }
  let l = get(x.id);
  if (l.stage === "Blocked" || busy.has(l.id)) throw Error("Blocked or busy");
  let c = x.channel;
  if (!["email", "wa"].includes(c)) throw Error("Unknown channel");
  if (a === "compose") {
    let r = await ai(
      "Write one brief B2B introduction in a consistent company-wide team voice for the specified channel. Do not use the recipient's name, city or company name and do not imply a personal relationship. Use only the approved company facts and offer. Ask whether a short discussion about the recipient organization's workflow would be useful. Do not promise a fixed demo length, price, feature, delivery date or result. Return JSON with strings subject and body.",
      {
        company: process.env.BUSINESS_NAME,
        facts: process.env.BUSINESS_INFO,
        channel: c,
        offer: x.offer,
        sender: x.sender,
      },
    );
    return { subject: String(r.subject || ""), body: String(r.body || "") };
  }
  const body = String(x.body || "")
      .trim()
      .slice(0, 6000),
    subject = String(x.subject || "")
      .replace(/[\r\n]/g, " ")
      .trim()
      .slice(0, 200);
  if (a === "draft") {
    if (!body) throw Error("Enter a message");
    l[c + "Draft"] = { subject, body };
    if (l.stage === "New") l.stage = "Drafted";
    write(l);
    event(l.id, l.name + " · Saved " + c + " draft");
    return {};
  }
  if (a === "draftDelete") {
    if (!["email", "wa"].includes(c)) throw Error("Unknown channel");
    if (!l[c + "Draft"]) throw Error("No saved draft to delete");
    delete l[c + "Draft"];
    if (l.stage === "Drafted" && !l.emailDraft && !l.waDraft) l.stage = "New";
    write(l);
    event(l.id, l.name + " · Deleted saved " + c + " draft");
    return {};
  }
  const cfg = configured(),
    recipient = c === "email" ? l.email : l.phone;
  if (l.sample || !(c === "email" ? l.emailOK : l.waOK))
    throw Error("Record channel permission on a real contact first");
  const content =
    c === "wa" ? cfg.template + " / " + cfg.language : subject + "\n" + body;
  const key = createHash("sha256")
    .update(JSON.stringify([recipient, c, content]))
    .digest("hex");
  if (a === "preview") {
    if (
      c === "email"
        ? !body || !subject || cfg.Email !== "SMTP"
        : cfg.WhatsApp !== "Cloud"
    )
      throw Error("Check provider settings and required fields");
    approvals.clear();
    let token = randomUUID();
    approvals.set(token, {
      key,
      enableAI: c === "wa" && x.enableAI === true && wa.ready(),
      expires: Date.now() + 90000,
    });
    return { token, recipient, content };
  }
  if (a === "send") {
    let p = approvals.get(x.token);
    approvals.delete(x.token);
    if (!p || p.key !== key || p.expires < Date.now())
      throw Error("Review again before sending");
    if (db.prepare("select id from history where fingerprint=?").get(key))
      throw Error("Already attempted. Check provider history before retrying.");
    busy.add(l.id);
    try {
      event(l.id, l.name + " · Attempted " + c + " to " + recipient, key);
      const ref = await dispatch(l, c, subject, body);
      if (c === "wa") wa.add(l.phone, ref, Date.now(), "Template", content);
      const current = get(l.id);
      if (
        p.enableAI &&
        current.waOK &&
        current.stage !== "Blocked" &&
        wa.mode(current.phone) === "Manual" &&
        current.stage !== "Replied"
      ) {
        wa.set(current.phone, "AI");
        event(l.id, l.name + " · AI replies enabled");
      }
      if (["New", "Drafted"].includes(current.stage))
        current.stage = "Contacted";
      write(current);
      event(l.id, l.name + " · Provider accepted " + c + " · " + ref);
      return { ref };
    } catch (err) {
      event(l.id, l.name + " · Unconfirmed send. Check provider.");
      throw err;
    } finally {
      busy.delete(l.id);
    }
  }
  throw Error("Unknown action");
}
export const server = http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
    try {
      if (
        process.env.SCOUT_WORKER_KEY &&
        req.headers["x-scout-worker"] !== process.env.SCOUT_WORKER_KEY
      ) {
        res.writeHead(403).end();
        return;
      }
      if (req.headers.host !== host) throw Error("Open " + origin);
      let path = req.url.split("?")[0];
      if (
        [
          "/",
          "/style.css",
          "/enterprise.css",
          "/app.js",
          "/mark.svg",
          "/spark.svg",
          "/orbit.svg",
        ].includes(path)
      ) {
        res.setHeader(
          "Content-Type",
          path === "/"
            ? "text/html; charset=utf-8"
            : path.endsWith("js")
              ? "text/javascript; charset=utf-8"
              : path.endsWith(".svg")
                ? "image/svg+xml"
                : "text/css",
        );
        return res.end(
          readFileSync(
            new URL(
              "./public" + (path === "/" ? "/index.html" : path),
              import.meta.url,
            ),
          ),
        );
      }
      if (path === "/contacts.xlsx") {
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        return res.end(
          readFileSync(new URL("./Contacts.xlsx", import.meta.url)),
        );
      }
      let me = users.current(req);
      if (!me && path === "/state" && currentLicense().managed && !isRestricted()) {
        // The new session cookie is only sent to the browser in this response;
        // it cannot be read from req.headers.cookie until the next request.
        me = users.licensedSession(req, res, currentLicense().accountEmail) || users.current(req);
      }
      const can = (g) => users.can(me, g);
      if (path === "/state" && !me) {
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify({
            login: true,
            setup: users.setup(),
            accountEmail: currentLicense().accountEmail,
            backend: "Node.js",
          }),
        );
      }
      if (!me && !["/login", "/setup", "/logout"].includes(path))
        return res
          .writeHead(401)
          .end(JSON.stringify({ error: "Sign in first" }));
      if (path === "/shot" && shot && can("research")) {
        res.setHeader("Content-Type", "image/jpeg");
        return res.end(shot);
      }
      res.setHeader("Content-Type", "application/json");
      if (path === "/state") {
        const attemptedPhones = new Set(web.firstContactedPhones());
        const outcome = can("sales")
          ? outcomes(db, appSettings.get().interestScore)
          : null;
        return res.end(
          JSON.stringify({
            me,
            license: licenseView(),
            agents: me.owner
              ? users
                  .list()
                  .filter((u) => u.enabled && users.can(u, "sales"))
                  .map((u) => u.name)
              : [],
            leads: can("sales")
              ? all().map((l) => ({
                  ...l,
                  agent: "Web",
                  webAttempted: attemptedPhones.has(l.phone),
                  uncertainOpening: !!db
                    .prepare(
                      "select 1 from web_log where k=? and role='Attempt'",
                    )
                    .get("first:" + l.phone),
                  ...outcome(l, sales.signal(l.id)),
                  whatsappStatus:
                    db
                      .prepare(
                        "select status,reason,at from whatsapp_status where phone=?",
                      )
                      .get(l.phone) ||
                    (attemptedPhones.has(l.phone)
                      ? {
                          status: "Attempt needs review",
                          reason:
                            "Send attempt recorded. Inspect the chat; it was not confirmed.",
                          at: null,
                        }
                      : null),
                  signal: sales.signal(l.id),
                }))
              : [],
            backend: "Node.js",
            dockTicket: can("outreach") ? process.env.SD_DOCK_KEY : undefined,
            windows,
            autostart: me.owner ? autoStart() : false,
            cfg: { ...configured(), WhatsApp: "Web" },
            settings: can("settings") ? appSettings.get() : {},
            replySetup: [
              configured().AI === "Off" && "AI provider",
              !process.env.BUSINESS_INFO?.trim() && "business details",
              !process.env.HUMAN_CONTACT?.trim() && "human follow-up contact",
            ].filter(Boolean),
            whatsappDaily: web.dailyStatus(),
            due: can("sales") ? ops.due() : 0,
            pulse: can("sales") ? web.pulse() : null,
            job: can("research") ? job : { running: false },
            shot: can("research") && !!shot,
            history: !can("sales")
              ? []
              : db
                  .prepare(
                    "select at,entry from history order by id desc limit 100",
                  )
                  .all(),
          }),
        );
      }
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        throw Error(INVALID_REQUEST_MESSAGE);
      let buf = "";
      req.setEncoding("utf8");
      for await (let s of req) {
        buf += s;
        const maxInput =
          path === "/book"
            ? 1500000
            : ["/sdVoice","/chatSend", "/trainingUpload", "/webSendDocument"].includes(
                  path,
                )
              ? 14000000
              : 50000;
        if (buf.length > maxInput) throw Error("Input too long");
      }
      const a = path.slice(1),
        x = JSON.parse(buf),
        done = (r) => res.end(JSON.stringify(r));
      if (["login", "setup", "logout"].includes(a)) {
        if (me && a === "logout") await desk.close(me.name);
        return done(users.auth(a, x, req, res));
      }
      // Restricted mode: records stay readable and exportable, but nothing in the workspace may be changed
      // and no automation/AI call may be started. This mirrors the signed lease enforced by the main process.
      const restrictedAllowed = new Set([
        "sdBackup", "sdControl", "sdLicense", "sdLocalData", "sdLocalIntegrity", "sdLocalExport", "sdLocalBackup", "sdLocalRestore",
        "webStatus", "webDiagnostics",
      ]);
      if (isRestricted() && !restrictedAllowed.has(a)) {
        res.statusCode = 423;
        return res.end(
          JSON.stringify({
            error:
              "Scoutdesk is in restricted mode (read-only). Your local records are safe. Renew your plan in the customer portal or reconnect, then validate the licence to make changes.",
            code: "licence_restricted",
            license: licenseView(),
          }),
        );
      }
      users.check(me, a);
      if (a === "sdLicense") return done({ license: licenseView(), local: localStore.summary() });
      if (a === "sdLocalData") { localStore.sync(); return done(localStore.summary()); }
      if (a === "sdLocalIntegrity") return done(localStore.integrity());
      if (a === "sdLocalExport") { localStore.sync(); return done(localStore.exportData()); }
      if (a === "sdLocalBackup") {
        if (x.create) await localStore.createBackup({ passphrase: String(x.passphrase || "") });
        return done({ items: localStore.listBackups(), directory: localStore.summary().backupDirectory, error: "" });
      }
      if (a === "sdLocalRestore") {
        return done(localStore.restoreBackup(String(x.name || ""), { passphrase: String(x.passphrase || "") }));
      }
      if(a==="sdRules")return done(rules71.action(x,me));
      if(["sdBackup","sdControl","sdVoice","sdOperator"].includes(a))return done(await control.action(a,x,me));
      if(a==="aiMemory")return done(brain64.action(x,me));
      if (a === "startup") return done(await setStartup(x.enabled));
      if (a === "growth") return done(await ops.action(x, me, can("training")));
      const active = () => !!users.current(req);
      if (a === "members") return done(users.list());
      if (a === "member") {
        const members = users.save(x);
        event(null, me.name + " updated access for " + x.name);
        if (x.edit) {
          await desk.close(x.name);
          await web.action("webStop", {});
          job.stop = true;
        }
        return done(members);
      }
      if (["desk", "deskRead"].includes(a))
        return done(await desk.action(a, x, me, active, can("sales")));
      if (
        [
          "training",
          "trainingDocuments",
          "trainingUpload",
          "trainingApproveDocument",
          "trainingDocument",
          "train",
          "approve",
        ].includes(a)
      )
        return done(await sales.train(a, x, me, active));
      if (
        a === "assign" &&
        !users
          .list()
          .some(
            (u) => u.name === x.target && u.enabled && users.can(u, "sales"),
          )
      )
        throw Error("Choose an active salesperson");
      if (["assign", "claim", "release", "simulate"].includes(a)) {
        const l = get(x.id);
        const r = sales.manage(a, l, x, me); if(a!=="simulate")control.log(me,l.id,a);
        if (r.held) {
          ops.hold(l);
          await web.action("webPause", { id: l.id });
          db.prepare(
            "update web_followups set status='cancelled',reason='Lead placed on human hold.' where lead=? and status='scheduled'",
          ).run(l.id);
        }
        return done(r);
      }
      if (a === "send" && sales.held(Number(x.id)))
        throw Error("Human handover active");
      done(await action(a, x, me));
    } catch (err) {
      const safe = publicError(err);
      if (safe.body.code === "internal_error") {
        const safePath = String(req.url || "").split("?")[0];
        console.error(
          `[scoutdesk] ${req.method} ${safePath} failed internally:`,
          err,
        );
      }
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.statusCode = safe.status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(safe.body));
    }
  })
  .listen(port, "127.0.0.1", () => {
    void web.restore();
    if (process.send) {
      process.send("ready");
      setInterval(() => {
        if (process.connected) process.send("alive");
      }, 10000).unref();
      let closing = false;
      const finish = async () => {
        if (closing) return;
        closing = true;
        server.close();
        setTimeout(() => process.exit(), 5500).unref();
        await web.shutdown().catch(() => {});
        process.exit();
      };
      process.on("disconnect", finish);
      process.on("message", (m) => {
        if (m === "shutdown") void finish();
        if (m && typeof m === "object" && m.type === "license" && m.env) {
          const before = currentLicense();
          const next = applyLicenseEnv({ ...process.env, ...m.env });
          if (before.mode !== next.mode || before.phase !== next.phase) {
            console.log(`Licence mode: ${before.mode} → ${next.mode} (${next.reason || next.phase})`);
          }
        }
        if (m && typeof m === "object" && m.type === "customer-ai") {
          const settings = m.settings;
          delete process.env.SD_CUSTOM_AI_PROVIDER;
          delete process.env.OPENROUTER_API_KEY;
          delete process.env.OPENROUTER_MODEL;
          if (settings?.provider === "OpenRouter" && /^sk-or-[A-Za-z0-9_-]{24,200}$/.test(String(settings.apiKey || ""))) {
            process.env.SD_CUSTOM_AI_PROVIDER = "OpenRouter";
            process.env.OPENROUTER_API_KEY = String(settings.apiKey);
            process.env.OPENROUTER_MODEL = String(settings.model || "openrouter/free");
            process.env.SD_VISION_MODEL = String(settings.visionModel || "");
            process.env.SD_VISUAL_AI = settings.visualEnabled === false ? "0" : "1";
          }
        }
      });
    }
    if (!process.env.SCOUT_WORKER_KEY)
      console.log("Scoutdesk ready at " + origin);
  });
