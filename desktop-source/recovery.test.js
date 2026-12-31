import test from "node:test";
import assert from "node:assert/strict";
import { duplicates, addContact } from "./prospect.js";
import { webAgent } from "./web-agent.js";
import { DatabaseSync } from "node:sqlite";
import { launch } from "./browser.js";
import { salesDesk } from "./sales.js";
const phone = "447700900111",
  lead = { id: 1, name: "Example", phone, waOK: true, stage: "New" };
test(
  "reconcile only matches visible outgoing openings without sending",
  { timeout: 120000 },
  async (t) => {
    process.env.SD_ENGINE = "electron";
    const b = await launch(),
      ctx = await b.newContext(),
      db = new DatabaseSync(":memory:");
    t.after(async () => {
      await b.close();
      db.close();
    });
    db.exec("CREATE TABLE optouts(phone TEXT PRIMARY KEY)");
    const sales = salesDesk(db, { get: () => ({}) }, () => {});
    const agent = webAgent({
      db,
      sales,
      get: () => lead, lookupLead:()=>lead,
      event: () => {},
      write: () => {},
      wa: { blocked: () => false },
      launch: async () => ctx,
    });
    const act = (a, x = {}) => agent.action(a, x);
    let sends = 0, history = "";
    await ctx.route("**/*", (r) => {
      if (r.request().method() !== "GET") sends++;
      return r.fulfill({
        contentType: "text/html",
        body: '<div id="pane-side">Chats</div><main id="main"><header><span title="+447700900111">+447700900111</span></header>' +history+ '<footer><div contenteditable="true" role="textbox"></div></footer></main>',
      });
    });
    await act("webOpen");
    const x = { intro: true, auto: false, ids: [1], text: "Welcome" };
    await assert.rejects(act("webPreview", x), /opt-in/i);
    await assert.rejects(act("webAvailability",{id:1}),/disabled/); lead.waOptInEvidence={source:"test"};
    assert.equal(sends, 0);
    await act("webMode", { mode: "add" });
    assert.equal((await act("webPreview", x)).method, "add");
    db.prepare("insert into web_log values(?,?,?,?,?)").run(
      "first:" + phone,
      phone,
      Date.now(),
      "Attempt",
      "Welcome",
    );
    await assert.rejects(act("webPreview", x), /opt-in/i);
    await assert.rejects(act("webAvailability",{id:1}),/disabled/);

    await act("webMode",{mode:"direct"})
    await assert.rejects(act("webReconcile",{id:1}),/No exact outgoing/)
    history='<div class="message-out" data-id="true_447700900111@c.us_A"><span class="selectable-text">Welcome</span></div>'
    assert.equal((await act("webReconcile",{id:1})).matched,true)
    assert.equal(sends,0)
    assert.equal(db.prepare('select role from web_log').get().role,'Opening')
    await act('webClose')
  })
