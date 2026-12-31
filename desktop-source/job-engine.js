// Persistent, restart-safe WhatsApp job state.
// Every customer turn must finish as CONFIRMED_VISIBLE or be explicitly handed
// to a human / failed with a recorded reason. Jobs never authorize sends; the
// web agent's eligibility and pre-send checks remain authoritative.

export const JOB_STATUSES = [
  "DISCOVERED",
  "IDENTIFIED",
  "READING",
  "CONTEXT_READY",
  "AI_PROCESSING",
  "RESPONSE_READY",
  "VERIFYING",
  "SENT",
  "CONFIRMED_VISIBLE",
  "FAILED",
  "REQUIRES_HUMAN",
];

export const TERMINAL_STATUSES = ["CONFIRMED_VISIBLE", "REQUIRES_HUMAN"];
export const RETRYABLE_STATUSES = ["FAILED"];

const ALLOWED = {
  DISCOVERED: ["DISCOVERED", "IDENTIFIED", "READING", "FAILED", "REQUIRES_HUMAN"],
  IDENTIFIED: ["IDENTIFIED", "READING", "FAILED", "REQUIRES_HUMAN"],
  READING: ["READING", "CONTEXT_READY", "FAILED", "REQUIRES_HUMAN"],
  CONTEXT_READY: ["CONTEXT_READY", "AI_PROCESSING", "FAILED", "REQUIRES_HUMAN"],
  AI_PROCESSING: ["AI_PROCESSING", "CONTEXT_READY", "RESPONSE_READY", "FAILED", "REQUIRES_HUMAN"],
  RESPONSE_READY: ["RESPONSE_READY", "VERIFYING", "AI_PROCESSING", "FAILED", "REQUIRES_HUMAN"],
  VERIFYING: ["VERIFYING", "RESPONSE_READY", "SENT", "FAILED", "REQUIRES_HUMAN"],
  SENT: ["SENT", "VERIFYING", "CONFIRMED_VISIBLE", "FAILED", "REQUIRES_HUMAN"],
  CONFIRMED_VISIBLE: ["CONFIRMED_VISIBLE"],
  FAILED: ["DISCOVERED", "IDENTIFIED", "READING", "CONTEXT_READY", "FAILED", "REQUIRES_HUMAN"],
  REQUIRES_HUMAN: ["REQUIRES_HUMAN", "DISCOVERED", "IDENTIFIED", "FAILED"],
};

export const PRIORITY = {
  urgent: 0,
  human: 1,
  reply: 2,
  inbox: 3,
  campaign: 4,
  maintenance: 5,
};

export function createJobEngine(db, { now = () => Date.now(), maxAttempts = 5, baseDelay = 1000 } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sd_jobs(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT NOT NULL,
      lead_id INTEGER,
      chat_id TEXT,
      latest_message_id TEXT,
      latest_message_at INTEGER,
      status TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 2,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      next_attempt_at INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      claimed_at INTEGER,
      completed_at INTEGER,
      worker TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS sd_jobs_phone ON sd_jobs(phone,status);
    CREATE INDEX IF NOT EXISTS sd_jobs_queue ON sd_jobs(status,priority,next_attempt_at);
    CREATE TABLE IF NOT EXISTS sd_job_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL,
      at INTEGER NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS sd_worker_state(k TEXT PRIMARY KEY, v TEXT);
  `);
  const getRow = (id) => db.prepare("select * from sd_jobs where id=?").get(Number(id)) || null;
  const event = (id, from, to, detail = "") =>
    db
      .prepare("insert into sd_job_events(job_id,at,from_status,to_status,detail) values(?,?,?,?,?)")
      .run(Number(id), now(), from || null, to, String(detail || "").slice(0, 500));

  function discover({
    phone,
    leadId = null,
    chatId = null,
    latestMessageId = null,
    latestMessageAt = null,
    priority = PRIORITY.reply,
    key = null,
  }) {
    const p = String(phone || "");
    if (!p) throw Error("Job requires a phone number");
    const stamp = now();
    const idem = key || `inbound:${p}:${latestMessageId || "unknown"}`;
    const existing = db
      .prepare("select * from sd_jobs where idempotency_key=?")
      .get(idem);
    if (existing) {
      if (
        latestMessageId &&
        existing.latest_message_id !== latestMessageId &&
        existing.status !== "CONFIRMED_VISIBLE"
      ) {
        db.prepare(
          "update sd_jobs set latest_message_id=?,latest_message_at=?,updated_at=?,priority=min(priority,?) where id=?",
        ).run(String(latestMessageId), Number(latestMessageAt) || stamp, stamp, priority, existing.id);
        return { job: getRow(existing.id), created: false, updated: true };
      }
      return { job: existing, created: false, updated: false };
    }
    const active = db
      .prepare(
        "select * from sd_jobs where phone=? and status not in ('CONFIRMED_VISIBLE') and status!='FAILED' order by id desc limit 1",
      )
      .get(p);
    if (
      active &&
      active.status !== "REQUIRES_HUMAN" &&
      (!latestMessageId || active.latest_message_id === latestMessageId)
    )
      return { job: active, created: false, updated: false };
    if (active && active.status === "REQUIRES_HUMAN") {
      // A human-owned hold is durable: record the new message but keep the job
      // with the human instead of starting a competing automatic reply.
      db.prepare(
        "update sd_jobs set latest_message_id=coalesce(?,latest_message_id),latest_message_at=coalesce(?,latest_message_at),updated_at=?,detail=? where id=?",
      ).run(
        latestMessageId,
        latestMessageAt || stamp,
        stamp,
        "New message while awaiting human review",
        active.id,
      );
      return { job: getRow(active.id), created: false, updated: true, needsHuman: true };
    }
    const result = db
      .prepare(
        `insert into sd_jobs(phone,lead_id,chat_id,latest_message_id,latest_message_at,status,priority,attempts,max_attempts,next_attempt_at,idempotency_key,created_at,updated_at)
         values(?,?,?,?,?,'DISCOVERED',?,0,?,0,?,?,?)`,
      )
      .run(
        p,
        leadId,
        chatId ? String(chatId) : null,
        latestMessageId ? String(latestMessageId) : null,
        latestMessageAt ? Number(latestMessageAt) : stamp,
        Number.isFinite(Number(priority)) ? Number(priority) : PRIORITY.reply,
        Math.max(1, Number(maxAttempts) || 5),
        idem,
        stamp,
        stamp,
      );
    const id = Number(result.lastInsertRowid);
    event(id, null, "DISCOVERED", `Discovered message ${latestMessageId || ""}`.trim());
    return { job: getRow(id), created: true, updated: false };
  }

  function canTransition(from, to) {
    return !!ALLOWED[from]?.includes(to);
  }

  function transition(id, to, { detail = "", force = false } = {}) {
    if (!JOB_STATUSES.includes(to)) throw Error("Unknown job status: " + to);
    const job = getRow(id);
    if (!job) throw Error("Job not found");
    if (job.status === to) {
      if (detail && detail !== job.detail)
        db.prepare("update sd_jobs set detail=?,updated_at=? where id=?").run(
          String(detail).slice(0, 500),
          now(),
          job.id,
        );
      return getRow(id);
    }
    if (!force && !canTransition(job.status, to))
      throw Error(`Invalid job transition ${job.status} -> ${to}`);
    const stamp = now();
    const terminal = to === "CONFIRMED_VISIBLE";
    db.prepare(
      "update sd_jobs set status=?,detail=?,updated_at=?,completed_at=?,last_error=case when ? in ('FAILED','REQUIRES_HUMAN') then ? else last_error end where id=?",
    ).run(
      to,
      String(detail || "").slice(0, 500),
      stamp,
      terminal ? stamp : null,
      to,
      String(detail || "").slice(0, 500),
      job.id,
    );
    event(job.id, job.status, to, detail);
    return getRow(id);
  }

  function fail(id, error, { retryable = true, nowAt = now(), forceHuman = false } = {}) {
    const job = getRow(id);
    if (!job) return null;
    const attempts = Number(job.attempts || 0) + 1;
    const message = String(error?.message || error || "Unknown error").slice(0, 400);
    if (forceHuman || !retryable || attempts >= Number(job.max_attempts || maxAttempts)) {
      const stamp = nowAt;
      db.prepare(
        "update sd_jobs set status='REQUIRES_HUMAN',attempts=?,last_error=?,detail=?,updated_at=?,next_attempt_at=0 where id=?",
      ).run(attempts, message, message, stamp, job.id);
      event(job.id, job.status, "REQUIRES_HUMAN", message);
      return getRow(id);
    }
    const delay = Math.min(60000, Number(baseDelay || 1000) * 2 ** Math.min(6, attempts - 1));
    const stamp = nowAt;
    db.prepare(
      "update sd_jobs set status='FAILED',attempts=?,last_error=?,detail=?,updated_at=?,next_attempt_at=? where id=?",
    ).run(attempts, message, message, stamp, stamp + delay, job.id);
    event(job.id, job.status, "FAILED", `${message} (retry in ${delay}ms)`);
    return getRow(id);
  }

  function requireHuman(id, reason) {
    const job = getRow(id);
    if (!job) return null;
    if (job.status === "REQUIRES_HUMAN") {
      if (reason)
        db.prepare("update sd_jobs set detail=?,last_error=?,updated_at=? where id=?").run(
          String(reason).slice(0, 500),
          String(reason).slice(0, 500),
          now(),
          job.id,
        );
      return getRow(id);
    }
    const stamp = now();
    db.prepare(
      "update sd_jobs set status='REQUIRES_HUMAN',detail=?,last_error=?,updated_at=?,next_attempt_at=0 where id=?",
    ).run(String(reason || "").slice(0, 500), String(reason || "").slice(0, 500), stamp, job.id);
    event(job.id, job.status, "REQUIRES_HUMAN", reason);
    return getRow(id);
  }

  function confirmVisible(id, detail = "") {
    const job = getRow(id);
    if (!job) return null;
    if (job.status === "CONFIRMED_VISIBLE") return job;
    const stamp = now();
    db.prepare(
      "update sd_jobs set status='CONFIRMED_VISIBLE',detail=?,updated_at=?,completed_at=?,next_attempt_at=0 where id=?",
    ).run(String(detail || "Outgoing bubble verified in chat").slice(0, 500), stamp, stamp, job.id);
    event(job.id, job.status, "CONFIRMED_VISIBLE", detail);
    return getRow(id);
  }

  function resumeInterrupted({ worker = "resume" } = {}) {
    const rows = db
      .prepare(
        "select * from sd_jobs where status not in ('CONFIRMED_VISIBLE','REQUIRES_HUMAN') order by priority,id",
      )
      .all();
    const resumed = [];
    for (const job of rows) {
      let target = job.status;
      let detail = job.detail;
      if (["SENT", "VERIFYING"].includes(job.status)) {
        // A send may already have reached WhatsApp. Never resend blindly; keep
        // the job in verification so the worker reconciles the actual chat.
        target = "SENT";
        detail = "Interrupted after send attempt; verify the chat before any resend.";
      } else if (["AI_PROCESSING", "RESPONSE_READY", "CONTEXT_READY"].includes(job.status)) {
        target = "CONTEXT_READY";
        detail = "Interrupted before sending; regenerate from verified context.";
      } else if (["READING", "IDENTIFIED", "DISCOVERED"].includes(job.status)) {
        target = "DISCOVERED";
        detail = "Interrupted while reading; resume from verified chat.";
      } else if (job.status === "FAILED") {
        target = "DISCOVERED";
        detail = job.last_error || "Retrying failed job after restart.";
      }
      if (target !== job.status) {
        db.prepare("update sd_jobs set status=?,detail=?,updated_at=?,worker=?,next_attempt_at=0 where id=?").run(
          target,
          detail,
          now(),
          worker,
          job.id,
        );
        event(job.id, job.status, target, detail);
      } else {
        db.prepare("update sd_jobs set worker=?,updated_at=? where id=?").run(worker, now(), job.id);
      }
      resumed.push(getRow(job.id));
    }
    return resumed;
  }

  function claimNext({ worker = "worker", nowAt = now(), statuses = null } = {}) {
    const allowed = statuses || [
      "DISCOVERED",
      "IDENTIFIED",
      "READING",
      "CONTEXT_READY",
      "AI_PROCESSING",
      "RESPONSE_READY",
      "VERIFYING",
      "SENT",
      "FAILED",
    ];
    const placeholders = allowed.map(() => "?").join(",");
    const job = db
      .prepare(
        `select * from sd_jobs where status in (${placeholders}) and next_attempt_at<=? order by priority asc, created_at asc, id asc limit 1`,
      )
      .get(...allowed, nowAt);
    if (!job) return null;
    db.prepare("update sd_jobs set claimed_at=?,updated_at=?,worker=? where id=?").run(nowAt, nowAt, worker, job.id);
    return getRow(job.id);
  }

  function activeForPhone(phone) {
    return (
      db
        .prepare(
          "select * from sd_jobs where phone=? and status not in ('CONFIRMED_VISIBLE') order by id desc limit 1",
        )
        .get(phone) || null
    );
  }

  function listForPhone(phone, limit = 20) {
    return db
      .prepare("select * from sd_jobs where phone=? order by id desc limit ?")
      .all(phone, limit);
  }

  function events(id, limit = 50) {
    return db
      .prepare("select * from sd_job_events where job_id=? order by id desc limit ?")
      .all(Number(id), limit);
  }

  function stats() {
    const counts = Object.fromEntries(JOB_STATUSES.map((s) => [s, 0]));
    for (const row of db.prepare("select status,count(*) n from sd_jobs group by status").all())
      counts[row.status] = row.n;
    const active = db
      .prepare(
        "select id,phone,lead_id,latest_message_id,status,priority,attempts,next_attempt_at,last_error,detail,updated_at from sd_jobs where status not in ('CONFIRMED_VISIBLE') order by priority,updated_at desc limit 25",
      )
      .all();
    const recent = db
      .prepare(
        "select id,phone,lead_id,latest_message_id,status,priority,attempts,last_error,detail,updated_at,completed_at from sd_jobs order by updated_at desc limit 25",
      )
      .all();
    return { counts, total: db.prepare("select count(*) n from sd_jobs").get().n, active, recent };
  }

  return {
    discover,
    transition,
    canTransition,
    fail,
    requireHuman,
    confirmVisible,
    resumeInterrupted,
    claimNext,
    activeForPhone,
    listForPhone,
    events,
    get: getRow,
    stats,
  };
}
