// Provider-independent memory. Only approved text goes into shared prompts.
export function learning(db) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS lessons64(id INTEGER PRIMARY KEY AUTOINCREMENT,phone TEXT NOT NULL,body TEXT NOT NULL,author TEXT NOT NULL,at INTEGER NOT NULL,source TEXT,UNIQUE(phone,body));
 CREATE TABLE IF NOT EXISTS review64(source TEXT PRIMARY KEY,phone TEXT NOT NULL,status TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS cursor64(id INTEGER PRIMARY KEY,pos INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS sd64_phone ON web_log(phone,at);
 CREATE INDEX IF NOT EXISTS sd64_role ON web_log(role,phone);
 `);
  const possible =
    /\b(wrong|incorrect|mistake|misunderstood|already told|not what i|actually|you said|that's not|i meant|galat|ghalat|pehle bataya)\b|غلط|پہلے بتایا/i;
  function flag(key, p, msg) {
    if (!possible.test(msg)) return;
    const prior = db
      .prepare(
        "select 1 from web_log where phone=? and role='AI' and rowid<(select rowid from web_log where k=?) limit 1",
      )
      .get(p, key);
    if (prior)
      db.prepare("insert or ignore into review64 values(?,?,'pending')").run(
        key,
        p,
      );
  }
  function scan() {
    const pos =
      db.prepare("select pos from cursor64 where id=1").get()?.pos || 0;
    const rows = db
      .prepare(
        "select rowid as n,k,phone,body,role from web_log where rowid>? order by rowid limit 1500",
      )
      .all(pos);
    if (!rows.length) return false;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const r of rows)
        if (r.role === "Customer") flag(r.k, r.phone, r.body);
      db.prepare("insert or replace into cursor64 values(1,?)").run(
        rows.at(-1).n,
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return rows.length === 1500;
  }
  function context(phone = "", query = "") {
    const terms = new Set(
      String(query)
        .toLowerCase()
        .match(/[\p{L}\p{N}]{3,}/gu) || [],
    );
    function pick(p, max) {
      return db
        .prepare("select id,body from lessons64 where phone=? order by id desc")
        .all(p)
        .map((r) => ({
          ...r,
          score: [
            ...new Set(r.body.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []),
          ].filter((t) => terms.has(t)).length,
        }))
        .sort((a, b) => b.score - a.score || b.id - a.id)
        .slice(0, max)
        .map((r) => r.body);
    }
    return {
      approvedSharedLessons: pick("", 6),
      approvedCustomerCorrections: phone ? pick(phone, 4) : [],
    };
  }
  function forget(p) {
    if (!p) return;
    db.prepare("delete from lessons64 where phone=?").run(p);
    db.prepare("update review64 set status='dismissed' where phone=?").run(p);
  }
  function action(x, me) {
    if (!me?.owner) throw Error("Super admin only");
    const op = x.op || "list";
    if (op === "publish") {
      const body = String(x.body || "").trim();
      if (
        body.length < 5 ||
        body.length > 500 ||
        /\b(password|otp|passcode|api key|access token|bank account)\b|sk-or-|\d{7,}/i.test(
          body,
        )
      )
        throw Error("Use 5–500 characters without secrets or long numbers.");
      if (!["shared", "private"].includes(x.scope))
        throw Error("Choose a scope");
      const source = x.source
        ? db.prepare("select phone,k from web_log where k=?").get(x.source)
        : null;
      if (x.source && !source) throw Error("Source no longer available");
      const p = x.scope === "private" ? source?.phone : "";
      if (
        x.scope === "private" &&
        (!p ||
          !/^\d{7,15}$/.test(p) ||
          db.prepare("select 1 from optouts where phone=?").get(p))
      )
        throw Error("Select a valid customer message with no opt-out.");
      if (
        !p &&
        (/@|https?:|\d[\d ()+.-]{6,}\d/i.test(body) || x.confirmShared !== true)
      )
        throw Error(
          "Confirm a general lesson without emails, links or phone numbers.",
        );
      db.prepare(
        "insert or ignore into lessons64(phone,body,author,at,source) values(?,?,?,?,?)",
      ).run(p, body, me.name, Date.now(), source?.k || null);
      if (source)
        db.prepare("update review64 set status='resolved' where source=?").run(
          source.k,
        );
      return { ok: true };
    }
    if (op === "dismiss") {
      db.prepare("update review64 set status='dismissed' where source=?").run(
        x.source,
      );
      return {};
    }
    if (op === "delete") {
      db.prepare("delete from lessons64 where id=?").run(Number(x.id));
      return {};
    }
    if (op === "forget") {
      db.prepare("delete from customer_memory where phone=? and kind=?").run(
        x.phone,
        x.kind,
      );
      return {};
    }
    if (op !== "list") throw Error("Unknown action");
    const more = scan();
    const q =
      "%" +
      String(x.q || "")
        .trim()
        .slice(0, 80) +
      "%";
    const tables = {
      messages:
        "select rowid n,k source,phone,role label,body,at from web_log where role in ('Customer','AI','Opening')",
      notes:
        "select rowid n,phone,kind label,quote body,at from customer_memory",
      review:
        "select w.rowid n,w.k source,w.phone,'Possible correction' label,w.body,w.at,(select a.body from web_log a where a.phone=w.phone and a.role='AI' and a.rowid<w.rowid order by a.rowid desc limit 1) previous from review64 r join web_log w on w.k=r.source where r.status='pending'",
      approved:
        "select id n,phone,case when phone='' then 'Shared' else 'Private' end label,body,author,at from lessons64",
      training: "select id n,'' phone,author label,body,0 at from lessons",
      documents:
        "select id n,'' phone,name label,substr(extracted_text,1,1000) body,approved,0 at from ai_business_documents",
    };
    const key = Object.hasOwn(tables, x.tab) ? x.tab : "review";
    const stats = Object.fromEntries(
      Object.entries(tables).map(([k, s]) => [
        k,
        db.prepare("select count(*) c from (" + s + ")").get().c,
      ]),
    );
    const offset = Math.max(0, Math.trunc(Number(x.offset) || 0));
    const rows = db
      .prepare(
        "select * from (" +
          tables[key] +
          ") where body like ? or phone like ? or label like ? order by n desc limit 31 offset ?",
      )
      .all(q, q, q, offset);
    return {
      stats,
      rows: rows.slice(0, 30),
      next: rows.length > 30,
      more,
      profile: key === "training" ? process.env.BUSINESS_INFO || "" : "",
    };
  }
  return { action, flag, context, forget };
}
