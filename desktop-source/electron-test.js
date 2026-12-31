import test from "node:test";
import assert from "node:assert/strict";
import { embedded } from "./desktop/engine.js";
import { DatabaseSync } from "node:sqlite";
import { salesDesk } from "./sales.js";
import { webAgent } from "./web-agent.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.chdir(mkdtempSync(join(tmpdir(), "scoutdesk-electron-")));
test(
  "Independent inbox skips backlog, answers unknown customers twelve times, hands off and never grants outreach",
  { timeout: 155000 },
  async (t) => {
    const ctx = await embedded(),
      browser = { close: () => ctx.shutdown() },
      db = new DatabaseSync(":memory:");
    const original = { ...process.env };
    Object.assign(process.env, {
      OLLAMA_MODEL: "test",
      BUSINESS_INFO: "Training: shop opens at nine",
      HUMAN_CONTACT: "Owner",
    });
    const leads = [],
      sales = salesDesk(db, { get: () => ({}) }, () => {});
    let calls = 0;
    const agent = webAgent({
      db,
      sales,
      get: (id) => leads[id - 1],
      write: (l) => (leads[l.id - 1] = l),
      event: () => {},
      wa: { blocked: () => false },
      launch: async () => ctx,
      interval: 2500,
      findLead: (phone) =>
        leads.find((l) => l.phone === phone) ||
        leads[
          leads.push({
            id: leads.length + 1,
            name: phone,
            phone,
            waOK: false,
            stage: "New",
          }) - 1
        ],
      model: async (_, input) => {
        assert.match(input.facts, /shop opens/);
        assert.match(input.approvedTrainingDocuments[0].extracted_text, /nine/);
        calls++;
        return { body: "We open at nine.", handoff: false, optOut: false };
      },
    });
    const act = (a, x = {}) => agent.action(a, x);
    t.after(async () => {
      await act("webStop");
      await browser.close();
      db.close();
      for (const k in process.env) if (!(k in original)) delete process.env[k];
      Object.assign(process.env, original);
    });
    await ctx.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side"><div role="row"><span title="Older">Older</span><b aria-label="1 unread message">1</b></div></div>
 <main id="main"><header></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 function bubble(text,inbound=true){
 const el=document.createElement('div')
 el.className=inbound?'message-in':'message-out'
 el.dataset.id=(!inbound)+'_447700900800@c.us_'+document.querySelectorAll('[data-id]').length
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);document.querySelector('section').append(el)
 }
 function incoming(){const row=document.createElement('div');row.role='row';row.innerHTML='<span title="Sam">Sam</span><i aria-label="1 unread message">1</i>';document.getElementById('pane-side').append(row)
 row.onclick=()=>{row.querySelector('i').remove();document.querySelector('header').innerHTML='<span title="Sam">Sam</span>';bubble('When do you open?')}}
 document.querySelector('button').onclick=()=>{const b=document.querySelector('[contenteditable]');bubble(b.innerText,false);b.textContent=''}
 </script>`,
      }),
    );
    await act("webOpen");
    const page = ctx.pages()[0];
    await act("webInbox", { enabled: true });
    const until = async (predicate) => {
      for (let i = 0; i < 220; i++) {
        const s = await act("webStatus");
        if (predicate(s)) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.fail(JSON.stringify(await act("webStatus")));
    };
    await until((s) => s.listening);
    assert.equal((await act("webStatus")).observing, true);
    await sales.train(
      "trainingUpload",
      {
        attachments: [
          {
            name: "test.txt",
            data: Buffer.from("opens at nine").toString("base64"),
          },
        ],
      },
      { name: "Admin" },
      () => true,
    );
    await sales.train(
      "trainingApproveDocument",
      { id: 1 },
      { name: "Admin" },
      () => true,
    );
    assert.equal(leads.length, 0);
    await page.evaluate(() => incoming());
    await until((s) => s.replies === 1);
    assert.equal(leads[0].waOK, false);
    await page.evaluate(() => bubble("Are you open on Friday?"));
    await until((s) => s.replies === 2);
    for (let i = 3; i <= 12; i++) {
      await page.evaluate((n) => bubble("Question " + n), i);
      await until((s) => s.replies === i);
    }
    await page.evaluate(() => bubble("Can we schedule a demo?"));
    await until(() => sales.held(1));
    assert.equal(sales.signal(1).score, 95);
    assert.equal(calls, 12);
    assert.ok((await act("webStatus")).lastChange);
    const probe = await act("webProbe", { question: "Do you open early?" });
    assert.equal(probe.answer, "We open at nine.");
    assert.ok(ctx.docked); assert.ok(await page.locator("#main").isVisible()); assert.ok(await page.evaluate(()=>innerWidth>200 && innerHeight>200));
    assert.equal((await act("webStatus")).replies, 12);
    assert.equal((await act("webStatus")).inbox, true);
    assert.equal(agent.dailyStatus().used, 0);
    await ctx.shutdown();
    await until((s) => !s.running && s.armed);
    const next = await embedded();
    t.after(() => next.shutdown());
    await next.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<div id="pane-side">Chats</div>',
      }),
    );
    const restored = webAgent({
      db,
      findLead: () => null,
      sales,
      get: () => leads[0],
      write: () => {},
      event: () => {},
      wa: { blocked: () => false },
      launch: async () => next,
      interval: 100,
    });
    await restored.restore();
    for (
      let i = 0;
      i < 50 && !(await restored.action("webStatus", {})).listening;
      i++
    )
      await new Promise((r) => setTimeout(r, 100));
    assert.ok((await restored.action("webStatus", {})).listening);
    await restored.action("webStop", {});
    assert.equal((await restored.action("webStatus", {})).armed, false);
    await act("webInbox", { enabled: false });
    await until((s) => !s.running && !s.armed);
  },
);
