import { ai, configured } from "./services.js";
import { prepareAttachments } from "./attachments.js";
import { requiresHumanFollowup } from "./reply-policy.js";
export function salesDesk(db, settings, event) {
  db.exec(
    "create table if not exists signals(id integer primary key,score integer,reason text,excerpt text,held integer,assigned text,at integer);create table if not exists lessons(id integer primary key,author text,body text);create table if not exists ai_business_documents(id integer primary key autoincrement,name text not null,mime text not null,data blob not null,extracted_text text not null,approved integer not null default 0,created_at text not null)",
  );
  const weight = (name, fallback) => Number(settings.get()[name] ?? fallback);
  const signal = (id) => db.prepare("select * from signals where id=?").get(id);
  function record(l, score, reason, text, held, assigned = "") {
    db.prepare("insert or replace into signals values(?,?,?,?,?,?,?)").run(
      l.id,
      score,
      reason,
      text.slice(-600),
      +held,
      assigned,
      Date.now(),
    );
    event(l.id, l.name + " · " + reason + " · " + score + "/100 " + assigned);
    return signal(l.id);
  }
  function incoming(l, text, force = "") {
    const old = signal(l.id);
    if (old?.held) return old;
    let reason = force,
      held = !!force,
      score =
        force === "Ready to buy"
          ? weight("hotScore", 95)
          : Math.max(weight("replyScore", 30), old?.score || 0);
    if (
      /انسان|نمائندہ|شکایت/.test(text) ||
      requiresHumanFollowup(text)
    ) {
      reason = "Staff requested or sensitive issue";
      held = true;
    } else if (/\b(not interested|no thanks|not now)\b/i.test(text)) {
      return record(l, 0, "Declined", text, true);
    } else if (
      /ڈیمو|ملاقات|خریدنا/.test(text) ||
      /\b((?:book|schedule|arrange|want|like|request|need|send|show|get)(?: me| us)?(?: a| an| your| the)? (?:demo|meeting|call|appointment|quote|quotation|proposal)|^(?:demo|quote|quotation|proposal|meeting)(?: please)?[.!?]*$|call me|ready to (?:buy|book|start|proceed)|sign up|proceed|buy now|place an order|let.s start|dikha dein|dikha den|meeting rakh|call karein)\b/i.test(
        text,
      )
    ) {
      reason = "Sales request";
      score = weight("hotScore", 95);
      held = true;
    } else if (
      /قیمت|کتنے/.test(text) ||
      /\b(demo|quote|price|pricing|cost|how much|budget|kitne|qeemat|interested|rate)\b/i.test(
        text,
      )
    )
      score = Math.max(score, weight("interestScore", 65));
    return record(
      l,
      score,
      reason ||
        (score >= weight("interestScore", 65) ? "Interested" : "Replied"),
      text,
      held,
    );
  }
  function manage(a, l, x, user) {
    let s = signal(l.id);
    if (a === "simulate") {
      if (!l.sample || !x.text?.trim())
        throw Error("Use a practice lead and a sample message");
      return incoming(l, x.text);
    }
    if (a === "assign" && user.owner && s?.held)
      return record(l, s.score, s.reason, s.excerpt, true, x.target);
    if (s?.assigned && s.assigned !== user.name && !user.owner)
      throw Error("Already assigned");
    if (a === "release" && !s?.held) throw Error("No active hold");
    return record(
      l,
      s?.score || 0,
      a === "claim" ? "Human takeover" : "Released for review",
      s?.excerpt || "",
      a === "claim",
      a === "claim" ? user.name : "",
    );
  }
  const log = (author, body) =>
    db
      .prepare("insert into lessons(author,body) values(?,?)")
      .run(author, body);
  const history = () =>
    db
      .prepare("select * from lessons order by id desc limit 40")
      .all()
      .reverse();
  async function train(a, x, u, active) {
    let profile = settings.get(),
      current = profile.businessInfo;
    if (a === "trainingDocuments")
      return {
        current,
        history: history(),
        documents: db
          .prepare(
            "select id,name,mime,approved,created_at,length(extracted_text) as textLength from ai_business_documents order by id desc",
          )
          .all(),
      };
    if (a === "trainingUpload") {
      if (!active()) throw Error("Sign in and keep the training tab active.");
      const prepared = await prepareAttachments(x.attachments);
      if (!prepared.files.length)
        throw Error("Choose a PDF or document to upload.");
      if (prepared.files.some((f) => !f.extractedText))
        throw Error(
          "No readable text. Use a searchable PDF or export a text document.",
        );
      for (const file of prepared.files) {
        db.prepare(
          "insert into ai_business_documents(name,mime,data,extracted_text,approved,created_at) values(?,?,?,?,0,?)",
        ).run(
          file.name,
          file.mime,
          file.data,
          file.extractedText,
          new Date().toISOString(),
        );
      }
      log(
        u.name,
        "Uploaded training document(s): " +
          prepared.files.map((file) => file.name).join(", "),
      );
      event(
        null,
        u.name +
          " · Uploaded " +
          prepared.files.length +
          " business training document(s)",
      );
      return await train("trainingDocuments", {}, u, active);
    }
    if (a === "trainingApproveDocument") {
      const id = Number(x.id);
      db.prepare("update ai_business_documents set approved=? where id=?").run(
        x.revoke ? 0 : 1,
        id,
      );
      event(
        null,
        u.name +
          (x.revoke
            ? " · Removed business document approval"
            : " · Approved business training document"),
      );
      return await train("trainingDocuments", {}, u, active);
    }
    if (a === "trainingDocument") {
      const file = db
        .prepare(
          "select name,mime,data,extracted_text from ai_business_documents where id=?",
        )
        .get(Number(x.id));
      if (!file) throw Error("Training document not found.");
      return {
        name: file.name,
        mime: file.mime,
        text: file.extracted_text,
        data: Buffer.from(file.data).toString("base64"),
      };
    }
    if (a === "training") return { history: history(), current };
    if (a === "approve") {
      if (!x.text?.trim() || x.text.length > 4000 || current !== x.original)
        throw Error(
          "Check length and reload if another user updated the profile.",
        );
      settings.save({ ...profile, businessInfo: x.text.trim() });
      log(u.name, "Published business profile");
      event(null, "Business profile approved by " + u.name);
      return { current: x.text.trim(), history: history() };
    }
    let text = String(x.text || "").trim();
    if (!text || text.length > 3000) throw Error("Enter 1–3000 characters");
    let draft = String(x.draft ?? current).slice(0, 4000);
    let r =
      configured().AI === "Off"
        ? {
            facts: [draft, text].filter(Boolean).join("\n"),
            question:
              "Notes added. What should customers be offered, and when should a person step in?",
          }
        : await ai(
            "Edit this business knowledge base from the owner’s message. Preserve accurate facts and apply corrections. No inventions. Return JSON with facts (complete revised plain text up to 4000 characters) and question (one useful follow-up about audience, offer, terms or handover).",
            {
              draft,
              text,
              offer: profile.offer,
              audience: profile.targetAudience,
            },
          );
    if (
      !active() ||
      typeof r.facts !== "string" ||
      !r.facts.trim() ||
      r.facts.length > 4000
    )
      throw Error(
        "Draft unavailable. Check access and keep the profile under 4000 characters.",
      );
    log(u.name, text);
    log("Scoutdesk", String(r.question || "Please review your draft."));
    return { draft: r.facts, history: history() };
  }
  const trainingDocuments = (question = "") =>
    db
      .prepare(
        "select name,extracted_text from ai_business_documents where approved=1 order by id desc",
      )
      .all()
      .flatMap((f) => {
        const words = [
          ...new Set(
            String(question)
              .toLowerCase()
              .match(/[\p{L}\p{N}]{3,}/gu) || [],
          ),
        ].slice(0, 40);
        return (f.extracted_text.match(/[\s\S]{1,1250}/g) || []).map(
          (part, index) => ({
            name: f.name,
            part: index + 1,
            extracted_text: part,
            rank: words.filter((w) => part.toLowerCase().includes(w)).length,
          }),
        );
      })
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 16);
  return {
    signal,
    incoming,
    manage,
    train,
    trainingDocuments,
    held: (id) => !!signal(id)?.held,
  };
}
