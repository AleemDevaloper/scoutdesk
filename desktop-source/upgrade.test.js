import test from "node:test";
import assert from "node:assert/strict";
import { duplicates, addContact } from "./prospect.js";
import { webAgent } from "./web-agent.js";
import { DatabaseSync } from "node:sqlite";
import { launch } from "./browser.js";
import { salesDesk } from "./sales.js";
const phone = "447700900111",
  lead = { id: 1, name: "Example", phone, waOK: true, stage: "New" };
test("duplicate review preserves active history and conflicting records", () => {
  const data = [
    lead,
    { ...lead, phone: "0044 7700 900111", id: 2, waOK: false },
    { ...lead, id: 3, waOK: false, notes: "different" },
    { ...lead, id: 4, stage: "Contacted" },
  ];
  const matches = duplicates(data);
  assert.deepEqual(
    matches.filter((x) => x.safe).map((x) => x.id),
    [2],
  );
  assert.equal(
    duplicates([lead, { ...lead, id: 2, phone: "44111111111" }]).length,
    0,
  );
});
test(
  "desktop verification does not send, campaign requires consent evidence and skips prior attempts",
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
    let sends = 0;
    await ctx.route("**/*", (r) => {
      if (r.request().method() !== "GET") sends++;
      return r.fulfill({
        contentType: "text/html",
        body: '<div id="pane-side">Chats</div><main id="main"><header><span title="+447700900111">+447700900111</span></header><footer><div contenteditable="true" role="textbox"></div></footer></main>',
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
    await act("webClose");
  },
);
test(
  "Unverifiable contact form fails closed",
  { timeout: 60000 },
  async (t) => {
    const browser = await launch();
    t.after(() => browser.close());
    const p = await browser.newPage();
    await p.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<button aria-label="New chat">+</button><button>New contact</button><input aria-label="First name"><input aria-label="Phone"><button onclick="this.textContent=\'Saved\'">Save</button><div id=main><footer><div contenteditable=true></div></footer></div>',
      }),
    );
    await p.goto("https://web.whatsapp.com/");
    await assert.rejects(addContact(p,lead),/Calling code not visible/);
    assert.equal(await p.getByLabel("Phone").inputValue(), "");
    assert.equal(await p.getByLabel("First name").inputValue(), lead.name);
    assert.equal(await p.getByText("Saved").count(),0);
  },
);
