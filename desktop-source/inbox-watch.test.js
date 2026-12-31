import test from "node:test";
import assert from "node:assert/strict";
import { watcher } from "./inbox-watch.js";

test("unread chat with an existing draft stays discoverable", async () => {
  const fingerprint = "Customer|unread|Hello";
  const rows = [{ index: 0, title: "Customer", count: 1, fingerprint }];
  let selected = false;
  let storedSeen = null;
  let pendingWrites = 0;
  const page = {
    evaluate: async (fn) => {
      const source = fn.toString();
      if (source.includes("const list = document.querySelector")) return rows;
      if (source.includes("const root = document.querySelector(\"#main\")"))
        return selected
          ? { name: "Customer", phone: "923001234567", id: "message-1", incoming: true }
          : null;
      return undefined;
    },
    locator(selector) {
      if (selector === "#main footer [contenteditable=true]")
        return { evaluateAll: async () => false };
      return {
        filter: () => ({
          count: async () => 1,
          first: () => ({ click: async () => { selected = true; } }),
        }),
      };
    },
  };
  const db = {
    prepare(sql) {
      if (sql.includes("select body from inbox_state"))
        return { get: () => null };
      if (sql.includes("insert or replace into inbox_state"))
        return { run: (body) => { storedSeen = JSON.parse(body); } };
      if (sql.includes("insert or ignore into web_log"))
        return { run: () => {} };
      if (sql.includes("select k,body from web_log where phone=? and role='Attempt'"))
        return { all: () => [] };
      if (sql.includes("insert or replace into pending_inbox"))
        return { run: () => { pendingWrites++; } };
      throw new Error("Unexpected SQL in test: " + sql);
    },
  };
  const scan = watcher({
    backlog: true,
    db,
    lookupLead: () => ({ waOK: true }),
    snapshot: async () => ({
      rows: [{ id: "message-1", incoming: true, body: "Hello" }],
      draft: "Customer's unsent draft",
    }),
    findLead: () => ({ id: 1, name: "Customer", phone: "923001234567" }),
    log: () => {},
    wa: { blocked: () => false },
  });
  const state = { inbox: true, list: [] };

  await scan(page, state);

  assert.deepEqual(storedSeen, []);
  assert.equal(pendingWrites, 0);
  assert.equal(state.draftId, "message-1");
});
