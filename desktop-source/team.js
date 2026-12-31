import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
const random = () => randomBytes(32).toString("hex");
const rules = {
  sales:
    "sdControl sdOperator webJournal webJournalDelete webJournalDeleteAll webMemory webForget growth lead leadOptInConfirm leadOptInReset leadTrash leadTrashBulk book import draft draftDelete compose webHistory webPause webStatus claim release simulate",
  outreach:
    "webDiagnostics webFindChat webReplyOnce webTypingTest webReconcile webAvailability webMode webBackground webCampaignPause send preview webOpen webClose webStart webPreview webStop webInbox webContinue webProbe webFrame webAgentActivity webCatchUp webCheckReplies webResumePreview webFollowupReview webFollowupSend webSendDocument",
  training:
    "train approve training trainingDocuments trainingUpload trainingApproveDocument trainingDocument",
  assistant: "chatLivePlan sdVoice chatCreate chatList chatHistory chatSend chatRename chatBriefing",
  trash:
    "trash leadTrash leadRestore leadPurge chatTrash chatRestore chatPurge chatTrashList",
  research: "run stop",
  browser: "desk deskRead",
  settings: "settingsSave aiTest aiKeySave aiConnect",
  admin: "sdRules sdBackup aiMemory startup members member assign sdLicense sdLocalData sdLocalIntegrity sdLocalExport sdLocalBackup sdLocalRestore",
};
export function team(db, { accountEmail = '' } = {}) {
  db.exec(
    "create table if not exists staff(name text primary key, salt text, digest blob, grants text, enabled integer, owner integer, email text)",
  );
  if (!db.prepare("pragma table_info(staff)").all().some((column) => column.name === "email"))
    db.exec("alter table staff add column email text");
  db.exec("create unique index if not exists staff_email_unique on staff(lower(email)) where email is not null and email <> ''");
  const licensedEmail = String(accountEmail || "").trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(licensedEmail)) {
    const owner = db.prepare("select name,email from staff where owner=1 order by name limit 1").get();
    if (owner && !owner.email) db.prepare("update staff set email=? where name=?").run(licensedEmail, owner.name);
  }
  const sessions = new Map(),
    list = () =>
      db
        .prepare(
          "select name,email,grants,enabled,owner from staff order by owner desc,name",
        )
        .all()
        .map((u) => ({ ...u, grants: JSON.parse(u.grants) }));
  const setup = () => !db.prepare("select 1 from staff limit 1").get();
  const key = (req) =>
    req.headers.cookie?.match(/(?:^|; *)sd=([a-f0-9]{64})(?:;|$)/)?.[1];
  function current(req) {
    let s = sessions.get(key(req));
    if (s && s.until > Date.now())
      return list().find((u) => u.name === s.name && u.enabled);
  }
  // A fully activated desktop already authenticated this customer online.
  // Reuse that verified identity for the local owner session so desktop users
  // only need the licence sign-in. The local owner remains the workspace role.
  function licensedSession(req, res, accountEmail = licensedEmail) {
    // The worker can remain alive while the desktop activation changes. Use the
    // verified identity supplied with the current license state, rather than
    // relying only on the email captured when the worker first started.
    const email = String(accountEmail || licensedEmail || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
    if (setup()) {
      save({ email, password: random() }, true);
    }
    const u = db.prepare("select name,email,enabled,owner from staff where owner=1 order by name limit 1").get();
    if (!u?.enabled) return false;
    const token = random();
    sessions.set(token, { name: u.name, until: Date.now() + 43200000 });
    res.setHeader("Set-Cookie", "sd=" + token + "; Path=/; HttpOnly; SameSite=Strict");
    return list().find((member) => member.name === u.name) || false;
  }
  const can = (u, g) => !!u && (u.owner || u.grants.includes(g));
  function check(u, a) {
    if (
      !Object.entries(rules).some(
        ([g, v]) => v.split(" ").includes(a) && can(u, g),
      )
    )
      throw Error("Access denied. Ask your administrator.");
  }
  function save(x, owner = false) {
    let email = String(x.email || "").trim().toLowerCase(),
      inferredName = email ? email.split("@")[0].replace(/[^a-z0-9._-]/g, "-").slice(0, 40) : "",
      name = String(x.name || inferredName)
        .trim()
        .toLowerCase(),
      prev = db.prepare("select * from staff where name=?").get(name);
    if (name.length < 3 && inferredName) name = `user-${inferredName}`.slice(0, 40);
    if (!prev && email && db.prepare("select 1 from staff where name=?").get(name)) {
      const suffix = randomBytes(3).toString("hex");
      name = `${name.slice(0, 32)}-${suffix}`;
    }
    prev = db.prepare("select * from staff where name=?").get(name);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw Error("Enter a valid email address.");
    if (email && db.prepare("select 1 from staff where lower(email)=? and name<>?").get(email, name))
      throw Error("That email address is already assigned to another workspace member.");
    if (!/^[a-z0-9._-]{3,40}$/.test(name) || prev?.owner || !prev !== !x.edit)
      throw Error(
        "Use a unique username of 3–40 letters, numbers, dots, underscores or hyphens.",
      );
    let grants = Object.keys(rules).filter(
      (g) => g !== "admin" && x.grants?.includes(g),
    );
    if (grants.includes("outreach") && !grants.includes("sales"))
      grants.push("sales");
    let salt = prev?.salt,
      digest = prev?.digest;
    if (x.password || !prev) {
      if (
        typeof x.password !== "string" ||
        x.password.length < 12 ||
        x.password.length > 256
      )
        throw Error("Use a password of 12–256 characters.");
      salt = random();
      digest = scryptSync(x.password, salt, 64);
    }
    db.prepare("insert or replace into staff(name,salt,digest,grants,enabled,owner,email) values(?,?,?,?,?,?,?)").run(
      name,
      salt,
      digest,
      JSON.stringify(grants),
      Number(owner || !!x.enabled),
      Number(owner),
      email || prev?.email || null,
    );
    for (let [k, s] of sessions) if (s.name === name) sessions.delete(k);
    return list();
  }
  let attempts = [];
  function auth(a, x, req, res) {
    sessions.delete(key(req));
    if (a === "logout") {
      res.setHeader(
        "Set-Cookie",
        "sd=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0",
      );
      return {};
    }
    if (a === "setup") {
      if (!setup()) throw Error("Already set up");
      const email = String(x.email || "").trim().toLowerCase();
      if (!email) throw Error("Enter your email address.");
      save({ ...x, email }, true);
    }
    attempts = attempts.filter((t) => Date.now() - t < 60000);
    if (attempts.length >= 10) throw Error("Try again in one minute");
    attempts.push(Date.now());
    const identity = String(x.email || x.name || "").trim().toLowerCase();
    let u = db
      .prepare("select * from staff where lower(email)=? or lower(name)=? order by owner desc limit 1")
      .get(identity, identity);
    if (
      !u?.enabled ||
      !timingSafeEqual(u.digest, scryptSync(String(x.password), u.salt, 64))
    )
      throw Error("Invalid login");
    attempts.pop();
    let token = random();
    sessions.set(token, { name: u.name, until: Date.now() + 43200000 });
    res.setHeader(
      "Set-Cookie",
      "sd=" + token + "; Path=/; HttpOnly; SameSite=Strict",
    );
    return {};
  }
  return { current, can, check, setup, auth, list, save, licensedSession };
}
