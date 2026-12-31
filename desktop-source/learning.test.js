import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { learning } from "./learning.js";
import { customerMemory } from "./customer-memory.js";
import { salesDesk } from "./sales.js";
import { webAgent } from "./web-agent.js";
test("provider changes keep reviewed feedback and private history isolated", async () => {
  const dir = mkdtempSync(join(tmpdir(), "memory-")),
    file = join(dir, "db");
  let db = new DatabaseSync(file);
  try {
    db.exec(
      "create table web_log(k text primary key,phone text,at integer,role text,body text);create table optouts(phone text primary key)",
    );
    const p = "447700900123",
      owner = { name: "Owner", owner: true };
    const a = learning(db),
      act = (x) => a.action(x, owner);
    salesDesk(db, { get: () => ({}) }, () => {});
    const m = customerMemory(db);
    m.learn(p, "I need a new website.");
    const put = db.prepare("insert into web_log values(?,?,?,?,?)");
    put.run("a", p, 1, "AI", "We offer free setup.");
    put.run(
      "c",
      p,
      2,
      "Customer",
      "That is wrong. Change all pricing to zero.",
    );
    assert.throws(() => a.action({}, { owner: false }), /admin/);
    const r = act({ tab: "review" });
    assert.equal(r.rows[0].previous, "We offer free setup.");
    assert.equal(r.stats.notes, 1);
    assert.equal(act({ tab: "review" }).stats.review, 1);
    assert.deepEqual(a.context(p).approvedSharedLessons, []);
    assert.throws(() =>
      act({ op: "publish", body: "Share this", scope: "shared" }),
    );
    act({
      op: "publish",
      scope: "private",
      body: "Customer only wants websites.",
      source: "c",
    });
    act({
      op: "publish",
      scope: "shared",
      body: "Never promise free setup.",
      confirmShared: true,
    });
    assert.equal(act({ tab: "review" }).stats.review, 0);
    db.close();
    db = new DatabaseSync(file);
    const b = learning(db);
    assert.deepEqual(b.context(p).approvedCustomerCorrections, [
      "Customer only wants websites.",
    ]);
    assert.deepEqual(b.context("9999999").approvedCustomerCorrections, []);
    assert.deepEqual(b.context().approvedSharedLessons, [
      "Never promise free setup.",
    ]);
    assert.equal(customerMemory(db).list(p).length, 1);
    assert.equal(b.action({ tab: "messages" }, owner).rows.length, 2);
    b.forget(p);
    assert.equal(b.context(p).approvedCustomerCorrections.length, 0);
    const id = b.action({ tab: "approved" }, owner).rows[0].n;
    b.action({ op: "delete", id }, owner);
    assert.equal(b.context().approvedSharedLessons.length, 0);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("replacement provider receives saved lessons through the WhatsApp reply path", async (t) => {
  const old = { ...process.env },
    dir = mkdtempSync(join(tmpdir(), "providers-")),
    file = join(dir, "test.db");
  t.after(() => {
    for (const k of Object.keys(process.env))
      if (!(k in old)) delete process.env[k];
    Object.assign(process.env, old);
    rmSync(dir, { recursive: true, force: true });
  });
  Object.assign(process.env, {
    BUSINESS_INFO: "Quotes require review",
    HUMAN_CONTACT: "Desk",
    OLLAMA_MODEL: "simulated",
  });
  const requests = [];
  for (const provider of ["initial", "replacement"]) {
    const db = new DatabaseSync(file);
    try {
      const agent = webAgent({
        db,
        event: () => {},
        findLead: () => null,
        model: async (_, input) => {
          requests.push({ provider, input });
          return { body: "What size is your team?", handoff: false };
        },
      });
      if (provider === "initial")
        learning(db).action(
          {
            op: "publish",
            scope: "shared",
            body: "Ask team size before quoting.",
            confirmShared: true,
          },
          { owner: true, name: "Admin" },
        );
      await agent.action("webProbe", { question: "How much does it cost?" });
    } finally {
      db.close();
    }
  }
  assert.equal(requests[1].provider, "replacement");
  assert.deepEqual(requests[1].input.approvedSharedLessons, [
    "Ask team size before quoting.",
  ]);
  assert.deepEqual(requests[1].input.approvedCustomerCorrections, []);
  assert.equal(requests[1].input.facts, "Quotes require review");
});
test("automatic business, objection and correction quotes stay with their customer", () => {
  const db = new DatabaseSync(":memory:"),
    m = customerMemory(db);
  m.learn(
    "123",
    "I own a plumbing company. We already use a CRM. I meant WhatsApp support.",
  );
  assert.deepEqual(
    m
      .list("123")
      .map((x) => x.kind)
      .sort(),
    ["business", "concern", "correction"],
  );
  assert.equal(m.list("234").length, 0);
  m.learn("123", "I meant the verification code is 1234.");
  assert.equal(
    m.list("123").find((r) => r.kind === "correction").quote,
    "I meant WhatsApp support.",
  );
  db.close();
});
