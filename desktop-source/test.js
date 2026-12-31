import test from "node:test";
import assert from "node:assert/strict";
import { launch, inspect, valid, practice } from "./browser.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync, readFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { assistant as assistantStore } from "./assistant.js";
import {
  ai as aiTask,
  chat as openRouterChat,
  chooseResearchLink,
  configured,
} from "./services.js";
import { settingsStore } from "./settings.js";
import { prepareAttachments } from "./attachments.js";
import {
  saveOpenRouterKey,
  saveOpenRouterModel,
  saveOpenRouterVision,
  validateOpenRouterKey,
  validateOpenRouterModel,
} from "./ai-config.js";
import { requiresHumanFollowup } from "./reply-policy.js";
test("URL boundaries", () => {
  for (const u of [
    "http://example.com",
    "https://127.0.0.1",
    "https://localhost",
    "https://example.com:8443",
    "file:///etc/passwd",
    "https://x@y.com",
  ])
    assert.throws(() => valid(u));
});
test(
  "Browser, database, UI and simulated providers",
  { timeout: 180000 },
  async (t) => {
    const dir = join(tmpdir(), "scout-test-" + process.pid);
    const mock = dir + ".mjs";
    writeFileSync(
      mock,
      `import mail from 'nodemailer'
 mail.createTransport=()=>({sendMail:async m=>({accepted:[m.to[0].address],messageId:'mail-test'})})
 const local=globalThis.fetch; globalThis.fetch=async (url,opts)=>{
 if(url==="http://127.0.0.1:24719/state")return local(url,opts)
 if(url.includes('search.brave.com'))return Response.json({web:{results:[{url:'https://harbour.example/'}]}})
 if(url.includes('graph.facebook.com')&&JSON.parse(opts.body).template.name==='sample')return Response.json({messages:[{id:'wa-test'}]})
 if(url.includes('openai.com')){
 const prompt=JSON.parse(opts.body).messages[0].content
 const content=prompt.includes('connected set to true')?'{"connected":true}':prompt.includes('Choose a same-site link')?'{"next":-1,"summary":"","company":""}':JSON.stringify({subject:'Test',body:'A test message',facts:'We sell cosmetics.',question:'Who buys them?'})
 return Response.json({choices:[{message:{content}}]})
 }
 throw Error('Unexpected network call')
 }`.replace(
        "from 'nodemailer'",
        "from '" + import.meta.resolve("nodemailer") + "'",
      ),
    );
    const origin = "http://127.0.0.1:24719";
    const server = spawn(
      process.execPath,
      [
        "--import",
        pathToFileURL(mock).href,
        process.argv.includes("--laravel") || process.env.TEST_LARAVEL === "1"
          ? "laravel-start.js"
          : "server.js",
      ],
      {
        env: {
          ...process.env,
          PORT: 24719,
          DB_PATH: dir + ".db",
          SHOW_BROWSER: "0",
          BRAVE_API_KEY: "test",
          OPENROUTER_API_KEY: "",
          SMTP_HOST: "fake",
          SMTP_USER: "test",
          SMTP_PASS: "test",
          FROM_EMAIL: "me@example.org",
          WA_PHONE_ID: "123",
          WA_TOKEN: "test",
          WA_TEMPLATE: "sample",
          OPENAI_API_KEY: "test",
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    t.after(async () => {
      if (server.exitCode === null) {
        server.kill();
        await once(server, "exit");
      }
      for (let f of [mock, dir + ".db"]) rmSync(f, { force: true });
    });
    await Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(() => {
        throw Error("Server failed");
      }),
    ]);
    const browser = await launch();
    t.after(() => browser.close());
    let decisions = 0;
    const result = await inspect(
      browser,
      practice,
      "find email",
      true,
      () => {},
      () => false,
      async (_, d) => {
        decisions++;
        return { next: d.links.length ? 0 : -1, summary: "Found" };
      },
    );
    assert.equal(decisions, 2);
    assert.equal(result.email, "hello@harbour.example");
    let p = await browser.newPage({ viewport: { width: 1360, height: 880 } });
    p.setDefaultTimeout(7000);
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto(origin);
    await p.getByPlaceholder("you@company.com").fill("owner@example.test");
    await p.getByPlaceholder("Password").fill("scoutdesk-test-only");
    await p.getByRole("button", { name: "Show password" }).click();
    assert.equal(
      await p.getByPlaceholder("Password").getAttribute("type"),
      "text",
    );
    await p.getByRole("button", { name: "Hide password" }).click();
    await p.getByRole("button", { name: "Create super admin" }).click();
    await p.locator("aside").waitFor();
    if (!(await p.context().cookies()).find((c) => c.name === "sd"))
      throw Error(
        "Setup did not create a session: " +
          (await p.locator(".login-error").allTextContents()).join(" "),
      );
    const Cookie =
      "sd=" + (await p.context().cookies()).find((c) => c.name === "sd").value;

    await p
      .getByText(
        process.env.TEST_LARAVEL === "1"
          ? /Laravel · Local/
          : /Node.js · Local/,
      )
      .first()
      .waitFor({ state: "attached" });
    const click = async (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    let sessionCookie = Cookie;
    const post = async (route, data = {}) => {
      const r = await fetch(origin + "/" + route, {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });
      return r.json();
    };
    await post("run", { mode: "practice" });
    let practiceState;
    for (let i = 0; i < 200; i++) {
      practiceState = await (
        await fetch(origin + "/state", {
          headers: { Cookie: sessionCookie },
        })
      ).json();
      if (!practiceState.job.running) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(
      practiceState.leads.some((l) => l.name === "Harbour Heating"),
      JSON.stringify(practiceState.job.logs),
    );
    await click("Leads");
    await click("Email Harbour Heating");
    await click("AI rewrite");
    await p.getByText("Review before saving").waitFor();
    assert.equal(await p.inputValue("#body"), "A test message");
    await click("Save draft");
    await p.locator("#list").getByText("New · draft saved").waitFor();
    await p.reload();
    await p.getByText("Harbour Heating", { exact: true }).first().waitFor();
    if (process.env.QA_IMAGE)
      await p.screenshot({ path: process.env.QA_IMAGE });
    await p.setViewportSize({ width: 390, height: 844 });
    assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
    if (p.viewportSize().width <= 900) await click("Menu");
    await click("WhatsApp");
    await p.getByText(/First-contact limit today/).waitFor();
    await p.locator("#list").getByRole("button", { name: "WhatsApp" }).click();
    await p.fill("#body", "Custom WhatsApp test");
    await click("Save draft");
    await p.getByText("Draft saved", { exact: true }).waitFor();
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      click("Export CSV"),
    ]);
    assert.equal(file.suggestedFilename(), "Scoutdesk.csv");
    let api = async (path, data) => {
      let r = await fetch(
        origin + "/" + path,
        data
          ? {
              method: "POST",
              headers: {
                Cookie,
                Origin: origin,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(data),
            }
          : { headers: { Cookie } },
      );
      return r.json();
    };
    assert.deepEqual(await api("aiTest", {}), {
      provider: "OpenAI",
      text: true,
      research: true,
    });
    assert.deepEqual(await api("aiConnect", {}), {
      provider: "OpenAI",
      connected: true,
      message: "Chat API connected.",
    });
    assert.equal(
      (await api("state")).leads[0].waDraft.body,
      "Custom WhatsApp test",
    );
    assert.equal(
      (await api("state")).leads[0].emailDraft.body,
      "A test message",
    );
    await api("draftDelete", { id: 1, channel: "email" });
    assert.equal((await api("state")).leads[0].emailDraft, undefined);
    await api("run", { mode: "search", query: "test" });
    let s;
    do {
      await new Promise((r) => setTimeout(r, 250));
      s = await api("state");
    } while (s.job.running);
    assert.ok(s.job.logs.includes("Duplicate skipped"));
    assert.equal(s.leads.length, 1);
    assert.ok((await api("preview", { id: 1, channel: "email" })).error);
    const lead = await api("lead", {
      name: "Internal Test",
      email: "test@example.org",
      phone: "447700900124",
      waOK: true,
      emailOK: true,
      notes: "QA consent fixture",
    });
    const singleOptIn = await api("lead", {
      name: "Single Consent Candidate",
      phone: "447700900126",
    });
    assert.match(
      (await api("lead", { ...singleOptIn, waOK: true })).error,
      /evidence reference/i,
    );
    const optedIn = await api("lead", {
      ...singleOptIn,
      waOK: true,
      notes: "CRM consent form reference",
    });
    assert.equal(optedIn.waOK, true);
    const bulkOne = await api("lead", {
      name: "Bulk Consent Candidate One",
      phone: "447700900127",
    });
    const bulkTwo = await api("lead", {
      name: "Bulk Consent Candidate Two",
      phone: "447700900128",
    });
    const blockedConsent = await api("lead", {
      name: "Blocked Consent Candidate",
      phone: "447700900129",
      stage: "Blocked",
    });
    const evidence = "Private CRM consent register ref 2026-06";
    assert.match(
      (
        await api("leadOptInConfirm", {
          ids: [bulkOne.id, blockedConsent.id],
          evidenceSource: evidence,
          confirm: true,
        })
      ).error,
      /cannot be confirmed/i,
    );
    assert.equal(
      (await api("state")).leads.find((lead) => lead.id === bulkOne.id).waOK,
      false,
    );
    const confirmation = await api("leadOptInConfirm", {
      ids: [bulkOne.id, bulkTwo.id],
      evidenceSource: evidence,
      confirm: true,
    });
    assert.equal(confirmation.confirmed, 2);
    const confirmedLeads = (await api("state")).leads.filter((lead) =>
      [bulkOne.id, bulkTwo.id].includes(lead.id),
    );
    assert.equal(confirmedLeads.length, 2);
    assert.ok(
      confirmedLeads.every(
        (lead) =>
          lead.waOK &&
          lead.waOptInEvidence?.source === evidence &&
          lead.waOptInEvidence?.confirmedAt &&
          lead.waOptInEvidence?.confirmedBy,
      ),
    );
    const uiConsent = await api("lead", {
      name: "UI Bulk Consent Candidate",
      phone: "447700900130",
    });
    await p.setViewportSize({ width: 1360, height: 880 });
    await click("Leads");
    await p.getByRole("textbox", { name: "Search leads" }).fill(uiConsent.name);
    await click("Select all with phone");
    await p
      .getByLabel("Consent evidence reference")
      .fill("Private consent form reference");
    await p
      .getByLabel(
        "I verified that every selected contact explicitly agreed to receive WhatsApp messages.",
      )
      .check();
    await p.getByRole("button", { name: "Confirm opt-in · 1" }).click();
    assert.equal(
      (await api("state")).leads.find((lead) => lead.id === uiConsent.id).waOK,
      true,
    );
    const trashedLead = await api("lead", {
      name: "Trash Candidate",
      email: "trash-test@example.org",
      phone: "447700900125",
    });
    await api("leadTrash", { id: trashedLead.id });
    assert.ok(!(await api("state")).leads.some((l) => l.id === trashedLead.id));
    const trashed = await api("trash", {});
    assert.ok(Array.isArray(trashed.leads), JSON.stringify(trashed));
    assert.ok(trashed.leads.some((l) => l.id === trashedLead.id));
    await api("leadRestore", { id: trashedLead.id });
    assert.ok((await api("state")).leads.some((l) => l.id === trashedLead.id));
    await api("leadTrash", { id: trashedLead.id });
    await api("leadPurge", { id: trashedLead.id });
    assert.ok(
      !(await api("trash", {})).leads.some((l) => l.id === trashedLead.id),
    );
    await click("Trash");
    await p.getByRole("heading", { name: "Trash" }).waitFor();
    if (p.viewportSize().width <= 900) await click("Menu");
    await click("WhatsApp");
    for (let channel of ["email"]) {
      let x = { id: lead.id, channel, subject: "Subject", body: "Text" };
      assert.ok((await api("send", x)).error);
      let { token } = await api("preview", x);
      let sent = await api("send", { ...x, token });
      assert.equal(sent.ref, channel === "wa" ? "wa-test" : "mail-test");
      let again = await api("preview", x);
      assert.match(
        (await api("send", { ...x, token: again.token })).error,
        /Already attempted/,
      );
    }
    if (p.viewportSize().width <= 900) await click("Menu");
    await click("WhatsApp");
    await click("Import Excel");
    await p.setInputFiles("#xlsx", "test-contact.xlsx");
    await click("Preview rows");
    await p.getByText("Store only", { exact: true }).waitFor();
    await click("Import valid rows");
    await p.getByText("Imported 1 customers").waitFor();
    await click("Close");
    await p.getByRole("button",{name:/^Recipients /}).click();
    await p.getByText("Sample Customer", { exact: true }).waitFor();
    assert.equal((await api("state")).leads[0].waOK, false);
    await click("Campaign");
    await p.getByLabel("Eligible contacts to select").fill("2");
    await click("Select 2 eligible");
    await p.getByRole("button",{name:"Recipients · 2",exact:true}).waitFor();
    await p.getByRole("button",{name:/^Recipients /}).click();
    await p.locator(".recipient:not(:disabled)").first().check();
    await click("Campaign");
    await p.getByRole("button", { name: "Select 2 eligible" }).waitFor();
    await p
      .getByRole("button", { name: "Start campaign", exact: true })
      .waitFor();
    assert.match(
      (await api("preview", { id: lead.id, channel: "wa" })).error,
      /Cloud disabled|channel/i,
    );
    await api("lead", { ...lead, stage: "Blocked" });
    assert.ok(
      (await api("draft", { id: lead.id, channel: "wa", body: "No" })).error,
    );
    await click("AI assistant");
    await p.getByRole("heading", { name: "AI business assistant" }).waitFor();
    await click("+ New chat");
    await p
      .getByRole("textbox", { name: "Message the AI assistant" })
      .fill("Help me explain our service");
    await click("Send");
    await p.getByText(/A test message/).waitFor();
    const savedChats = await api("chatList", {});
    assert.equal(savedChats.conversations.length, 1);
    const savedMessages = await api("chatHistory", {
      id: savedChats.conversations[0].id,
    });
    assert.equal(savedMessages.messages.length, 2);
    await click("Business training");
    await p.locator(".training-documents input[type=file]").setInputFiles({
      name: "guide.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Service starts at nine"),
    });
    await click("Review text");
    await p
      .locator(".jrPreview")
      .getByText(/Service starts/)
      .waitFor();
    await p
      .locator(".training-document-row button")
      .filter({ hasText: /^Approve$/ })
      .click();
    await p.getByText(/Approved AI knowledge/).waitFor();
    await click("Conversations");
    await p.getByPlaceholder("Search name or number").waitFor();
    await click("Business training");
    await p
      .getByPlaceholder(/Describe your business/)
      .fill("We sell cosmetics.");
    await click("Update draft");
    await click("Approve & publish");
    await p.getByText("Business knowledge published").waitFor();
    assert.equal((await api("training", {})).current, "We sell cosmetics.");
    let sample = await api("lead", {
      name: "Test beauty",
      email: "sales@beauty.example",
    });
    assert.equal(
      (await api("simulate", { id: sample.id, text: "Can we book a demo?" }))
        .score,
      95,
    );
    await click("Handovers");
    await p.getByText("On hold · Unassigned").first().waitFor();
    assert.equal((await api("claim", { id: sample.id })).assigned, "owner");
    assert.equal((await api("release", { id: sample.id })).held, 0);
    const member = {
      name: "observer",
      email: "observer@example.test",
      password: "testmember1234",
      enabled: true,
      grants: ["browser"],
    };
    assert.equal((await api("member", member)).length, 2);
    const other = await browser.newPage();
    await other.goto(origin);
    await other.getByPlaceholder("you@company.com").fill(member.email);
    await other.getByPlaceholder("Password").fill(member.password);
    await other.getByRole("button", { name: "Sign in" }).click();
    await other.locator("aside").waitFor();
    assert.equal(await other.getByText("Users & access").count(), 0);
    assert.equal(
      (await other.evaluate(async () => await (await fetch("/state")).json()))
        .leads.length,
      0,
    );
    assert.equal(
      await other.evaluate(
        async () =>
          (
            await fetch("/members", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: "{}",
            })
          ).status,
      ),
      400,
    );
    await api("member", { ...member, edit: true, enabled: false });
    assert.equal(
      (await other.evaluate(async () => await (await fetch("/state")).json()))
        .login,
      true,
    );
    assert.equal((await (await fetch(origin + "/state")).json()).login, true);
  },
);

import { inbox } from "./inbox.js";
import { DatabaseSync } from "node:sqlite";
import http from "node:http";
import { createHmac } from "node:crypto";
test("Signed incoming WhatsApp, opt-out, handoff, history and replay protection", async (t) => {
  const db = new DatabaseSync(":memory:");
  const original = { ...process.env };
  Object.assign(process.env, {
    WA_APP_SECRET: "test",
    WA_PHONE_ID: "123",
    WA_TOKEN: "fake",
    WA_VERIFY_TOKEN: "secret",
    HUMAN_CONTACT: "support@example.org",
    BUSINESS_INFO: "Heating",
    OLLAMA_MODEL: "fake",
  });
  let l = {
    name: "Test",
    id: 1,
    phone: "447700900888",
    waOK: true,
    stage: "New",
  };
  const sent = [];
  const wa = inbox({
    db,
    all: () => [l],
    get: () => l,
    write: (v) => (l = v),
    event: () => {},
    reply: async (p, b) => {
      sent.push([p, b]);
      return "sent" + sent.length;
    },
    model: async () => ({ body: "Welcome", handoff: false }),
  });
  const server = http.createServer(wa.webhook).listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
    db.close();
    for (const key in process.env)
      if (!(key in original)) delete process.env[key];
    Object.assign(process.env, original);
  });
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/whatsapp";
  assert.equal(
    await (
      await fetch(
        url + "?hub.mode=subscribe&hub.verify_token=secret&hub.challenge=42",
      )
    ).text(),
    "42",
  );
  const phone = l.phone;
  await wa.action("switch", { id: 1, phone, on: true });
  async function push(id, text, sign = true) {
    let body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: "123" },
                messages: [
                  {
                    id,
                    from: phone,
                    text: { body: text },
                    timestamp: Math.floor(Date.now() / 1000),
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    return (
      await fetch(url, {
        method: "POST",
        headers: {
          "x-hub-signature-256": sign
            ? "sha256=" +
              createHmac("sha256", "test").update(body).digest("hex")
            : "bad",
        },
        body,
      })
    ).status;
  }
  assert.equal(await push("1", "Hello", false), 403);
  assert.equal(await push("1", "Hello"), 200);
  await push("1", "Hello");
  assert.equal(sent.length, 1);
  assert.equal((await wa.action("thread", { id: 1 })).history.length, 2);
  await push("2", "human");
  assert.equal(wa.mode(phone), "Takeover");
  await push("3", "more");
  assert.equal(sent.length, 1);
  await wa.action("switch", { id: 1, phone, on: true });
  await push("4", "STOP");
  assert.equal(l.stage, "Blocked");
  assert.equal(wa.blocked(phone), true);
  await push("5", "new question");
  assert.equal(sent.length, 1);
});

import { salesDesk } from "./sales.js";
import { webAgent, snapshot } from "./web-agent.js";
test(
  "Simulated WhatsApp Web control in an isolated Playwright context with offline AI",
  { timeout: 45000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext();
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE optouts(phone TEXT PRIMARY KEY)");
    const previous = { ...process.env };
    Object.assign(process.env, {
      BUSINESS_INFO: "We open at nine.",
      HUMAN_CONTACT: "help@example.org",
      OLLAMA_MODEL: "test",
    });
    t.after(async () => {
      await browser.close();
      db.close();
      for (const k in process.env) if (!(k in previous)) delete process.env[k];
      Object.assign(process.env, previous);
    });
    const phone = "447700900555";
    let l = { name: "Alice", phone, id: 1, stage: "New", waOK: true };
    const secondPhone = "447700900556";
    let secondLead = {
      name: "Bob",
      phone: secondPhone,
      id: 2,
      stage: "New",
      waOK: true,
    };
    const blocked = (p) =>
      db.prepare("select phone from optouts where phone=?").get(p);
    let calls = 0;
    const sales = salesDesk(db, { get: () => ({}) }, () => {});
    const agent = webAgent({
      sales,
      db,
      get: (id) => (id === 2 ? secondLead : l),
      findLead: (number) => [l, secondLead].find((lead) => lead.phone === number),
      lookupLead: (number) => [l, secondLead].find((lead) => lead.phone === number),
      write: (v) => {
        if (v.id === 2) secondLead = v;
        else l = v;
      },
      event: () => {},
      wa: { blocked, set: () => {} },
      model: async () => {
        calls++;
        return { body: "We open at nine.", handoff: false };
      },
      launch: async () => ctx,
      interval: 150,
      dailyLimit: () => 1,
      followupSettings: () => ({
        whatsappFollowupEnabled: true,
        whatsappFollowupDelayHours: 24,
        whatsappFollowupSource: "template",
        whatsappFollowupMessage: "Checking in from Zylvoo.",
      }),
    });
    await ctx.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${phone}">+${phone}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 function bubble(text,inbound){
 const el=document.createElement('div')
 el.className=inbound?'message-in':'message-out'
 el.dataset.id=(!inbound)+'_${phone}@c.us_'+document.querySelectorAll('[data-id]').length
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);document.querySelector('section').append(el)
 }
 document.querySelector('button').onclick=()=>{const b=document.querySelector('[contenteditable]');bubble(b.innerText,false);b.textContent=''}
 </script>`,
      }),
    );
    const act = (a, x = {}) => agent.action(a, x);
    await act("webOpen");
    const page = ctx.pages()[0];
    assert.equal((await act("webStatus")).ready, true);
    await assert.rejects(snapshot(page, "447700900777"), /recipient number mismatch/);
    db.prepare("insert into web_log values(?,?,?,?,?)").run(
      "first:447700900777",
      "447700900777",
      Date.now(),
      "Attempt",
      "Opening",
    );
    assert.equal(agent.firstContacted("447700900777"), true);
    assert.ok(agent.firstContactedPhones().includes("447700900777"));
    await assert.rejects(
      act("webPreview", {
        ids: [1],
        text: "Hello from Zylvoo.",
        intro: true,
        auto: true,
      }),
      /Daily limit/,
    );
    db.prepare("delete from web_log where k=?").run("first:447700900777");
    assert.equal(agent.firstContacted("447700900777"), false);
    db.prepare("insert into web_log values(?,?,?,?,?)").run(
      "first:" + phone,
      phone,
      Date.now(),
      "Opening",
      "Previous message",
    );
    assert.equal(agent.firstContacted(phone), true);
    await assert.rejects(
      act("webPreview", {
        ids: [1],
        text: "Hello from Zylvoo.",
        intro: true,
        auto: false,
      }),
      /All selected contacts already have a first-contact attempt/,
    );
    db.prepare("update web_log set at=? where k=?").run(
      Date.now() - 86400000,
      "first:" + phone,
    );
    const mixed = await act("webPreview", {
      ids: [1, 2],
      text: "Hello from Zylvoo.",
      intro: true,
      auto: false,
    });
    assert.deepEqual(
      mixed.list.map((contact) => contact.id),
      [2],
    );
    assert.deepEqual(mixed.skipped, ["Alice"]);
    db.prepare("delete from web_log where k=?").run("first:" + phone);
    const plan = await act("webPreview", {
      ids: [1],
      text: "Hello from Zylvoo.",
      intro: true,
      auto: true,
    });
    assert.equal(plan.list[0].body, "Hello from Zylvoo.");
    await assert.rejects(act("webStart", { token: "wrong" }));
    await act("webStart", { token: plan.token });
    await page
      .locator(".message-out")
      .getByText("Hello from Zylvoo.", { exact: true })
      .waitFor({ timeout: 6000 });
    // The DOM can render before the worker verifies the outgoing bubble.
    for (let i = 0; i < 100 && !(await act("webStatus")).progress.visible; i++)
      await new Promise((r) => setTimeout(r, 50));
    const progress = await act("webStatus");
    assert.equal(progress.progress.visible, 1);
    assert.equal(progress.contacts[0].firstContactSent, true);
    assert.equal(progress.followups.length, 1);
    assert.equal(progress.followups[0].name, "Alice");
    await page.evaluate(() => bubble("When do you open?", true));
    await page
      .locator(".message-out")
      .getByText(/team ·/)
      .waitFor({ timeout: 6000 });
    await page.evaluate(() => bubble("What is your pricing?", true));
    for (let i = 0; i < 80 && (await act("webStatus")).replies < 2; i++)
      await new Promise((r) => setTimeout(r, 100));
    assert.equal(sales.held(1), false);
    assert.equal((await act("webStatus")).followups.length, 0);
    assert.equal(await page.locator(".message-out").count(), 3);
    assert.equal(calls, 2);
    await page.evaluate(() => bubble("Can I get a demo tomorrow?", true));
    for (let i = 0; i < 80 && (await act("webStatus")).running; i++)
      await new Promise((r) => setTimeout(r, 100));
    assert.equal(sales.held(1), true);
    assert.equal(sales.signal(1).score, 95);
    assert.equal(l.stage, "Demo Requested");
    assert.equal(await page.locator(".message-out").count(), 3);
    assert.equal(calls, 2);
    await assert.rejects(
      act("webPreview", { ids: [1], intro: false, auto: true }),
    );
    sales.manage("release", l, {}, { name: "owner", owner: 1 });
    const next = await act("webPreview", {
      ids: [1],
      intro: false,
      auto: true,
    });
    await act("webStart", { token: next.token });
    for (
      let i = 0;
      i < 100 &&
      !(await act("webStatus")).logs.some((m) =>
        m.includes("Watching for new"),
      );
      i++
    )
      await new Promise((r) => setTimeout(r, 100));
    await page.evaluate(() => bubble("STOP", true));
    for (let i = 0; i < 50 && (await act("webStatus")).running; i++)
      await new Promise((r) => setTimeout(r, 100));
    assert.equal(l.stage, "Blocked");
    assert.equal(calls, 2);
    assert.equal(
      (await act("webHistory", { id: 1 })).filter((m) =>
        ["Opening", "AI"].includes(m.role),
      ).length,
      3,
    );
    assert.equal(await page.locator(".message-out").count(), 0);
    assert.ok(blocked(phone));
    await assert.rejects(
      act("webPreview", { ids: [1], text: "Again", intro: true }),
    );
    l = {
      id: 2,
      name: "Bob",
      phone: "447700900556",
      stage: "New",
      waOK: true,
    };
    const stopPlan = await act("webPreview", {
      ids: [2],
      intro: false,
      auto: true,
    });
    await act("webStart", { token: stopPlan.token });
    for (
      let i = 0;
      i < 100 &&
      !(await act("webStatus")).logs.some((m) =>
        m.includes("Watching for new"),
      );
      i++
    )
      await new Promise((r) => setTimeout(r, 100));
    await act("webStop");
    for (let i = 0; i < 50 && (await act("webStatus")).running; i++)
      await new Promise((r) => setTimeout(r, 100));
    const stopped = await act("webStatus");
    assert.equal(stopped.running, false);
    assert.equal(stopped.contacts[0].status, "Paused");
    assert.equal(page.isClosed(), true);
  },
);

test(
  "Unavailable numbers are skipped and transient chat startup is awaited",
  { timeout: 90000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
      db = new DatabaseSync(":memory:"),
      unavailablePhone = "447700900561",
      nativeAlertPhone = "447700900562",
      validPhone = "447700900563",
      startingChatPhone = "447700900564",
      delayedMessagePhone = "447700900565",
      leads = [
        {
          id: 1,
          name: "Unavailable",
          phone: unavailablePhone,
          stage: "New",
          waOK: true,
        },
        {
          id: 2,
          name: "Not registered",
          phone: nativeAlertPhone,
          stage: "New",
          waOK: true,
        },
        {
          id: 3,
          name: "Available",
          phone: validPhone,
          stage: "New",
          waOK: true,
        },
        {
          id: 4,
          name: "Starting chat",
          phone: startingChatPhone,
          stage: "New",
          waOK: true,
        },
        {
          id: 5,
          name: "Delayed confirmation",
          phone: delayedMessagePhone,
          stage: "New",
          waOK: true,
        },
      ];
    db.exec("CREATE TABLE optouts(phone TEXT PRIMARY KEY)");
    const previous = { ...process.env };
    Object.assign(process.env, {
      BUSINESS_INFO: "We open at nine.",
      HUMAN_CONTACT: "help@example.org",
      OLLAMA_MODEL: "test",
    });
    t.after(async () => {
      await browser.close();
      db.close();
      for (const key in process.env)
        if (!(key in previous)) delete process.env[key];
      Object.assign(process.env, previous);
    });
    const get = (id) => leads.find((lead) => lead.id === id);
    const blocked = (phone) =>
      db.prepare("select phone from optouts where phone=?").get(phone);
    const agent = webAgent({
      db,
      get,
      write: (lead) => Object.assign(get(lead.id), lead),
      event: () => {},
      wa: { blocked, set: () => {} },
      sales: salesDesk(db, { get }, () => {}),
      launch: async () => ctx,
      interval: 100,
      dailyLimit: () => 5,
    });
    await ctx.route("**/*", (route) => {
      const target = new URL(route.request().url()),
        recipient = target.searchParams.get("phone") || validPhone;
      if (recipient === unavailablePhone)
        return route.fulfill({
          contentType: "text/html",
          body: `<div id="pane-side">Chats</div><div role="dialog"><p>Number is not available on WhatsApp.</p><button>OK</button></div><script>document.querySelector("button").onclick=()=>document.querySelector('[role="dialog"]').remove()</script>`,
        });
      if (recipient === nativeAlertPhone)
        return route.fulfill({
          contentType: "text/html",
          body: `<div id="pane-side">Chats</div><script>alert("The number +92 42 35781584 isn't on WhatsApp.")</script>`,
        });
      if (recipient === startingChatPhone)
        return route.fulfill({
          contentType: "text/html",
          body: `<div id="pane-side">Chats</div><div role="dialog"><p>Starting chat</p><button>Cancel</button></div><main id="main"><header><span title="+${recipient}">+${recipient}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 setTimeout(()=>document.querySelector('[role="dialog"]').remove(),500)
 function bubble(text){
 const el=document.createElement('div')
 el.className='message-out'
 el.dataset.id='out_${recipient}@c.us_'+document.querySelectorAll('[data-id]').length
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);document.querySelector('section').append(el)
 }
 document.querySelector('#main footer button').onclick=()=>{const b=document.querySelector('[contenteditable]');bubble(b.innerText);b.textContent=''}
 </script>`,
        });
      if (recipient === delayedMessagePhone)
        return route.fulfill({
          contentType: "text/html",
          body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${recipient}">+${recipient}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 document.querySelector('button').onclick=()=>{
   const box=document.querySelector('[contenteditable]')
   const text=box.innerText
   box.textContent=''
   setTimeout(()=>{
     const el=document.createElement('div')
     el.className='message-out'
     el.dataset.id='out_${recipient}@c.us_'+document.querySelectorAll('[data-id]').length
     el.innerHTML='<span data-testid="selectable-text"></span><span class="time">2:04 PM</span>'
     el.querySelector('[data-testid="selectable-text"]').textContent=text
     document.querySelector('section').append(el)
   },10500)
 }
 </script>`,
        });
      return route.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${recipient}">+${recipient}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 function bubble(text,inbound){
 const el=document.createElement('div')
 el.className=inbound?'message-in':'message-out'
 el.dataset.id=(!inbound)+'_${recipient}@c.us_'+document.querySelectorAll('[data-id]').length
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);document.querySelector('section').append(el)
 }
 document.querySelector('button').onclick=()=>{const b=document.querySelector('[contenteditable]');bubble(b.innerText,false);b.textContent=''}
 </script>`,
      });
    });
    await agent.action("webOpen", {});
    const plan = await agent.action("webPreview", {
      ids: [1, 2, 3, 4, 5],
      text: "Hello from Zylvoo.",
      intro: true,
      auto: false,
    });
    await agent.action("webStart", { token: plan.token });
    for (
      let i = 0;
      i < 600 && (await agent.action("webStatus", {})).running;
      i++
    )
      await new Promise((resolve) => setTimeout(resolve, 100));
    const status = await agent.action("webStatus", {});
    assert.equal(status.running, false);
    assert.deepEqual(
      status.contacts.map((contact) => contact.status),
      [
        "Skipped · Not on WhatsApp",
        "Skipped · Not on WhatsApp",
        "Message visible · campaign task complete",
        "Message visible · campaign task complete",
        "Pending send verification",
      ],
    );
    assert.equal(status.progress.skipped, 2);
    assert.equal(status.contacts[2].firstContactSent, true);
    assert.equal(status.contacts[3].firstContactSent, true);
    assert.equal(status.contacts[4].firstContactSent, false);
  },
);

test(
  "Campaign follow-ups require a fresh review and explicit send approval",
  { timeout: 45000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
      db = new DatabaseSync(":memory:"),
      phone = "447700900588";
    db.exec("CREATE TABLE optouts(phone TEXT PRIMARY KEY)");
    let lead = {
      id: 1,
      name: "Riley",
      phone,
      city: "Leicester",
      stage: "New",
      waOK: true,
    };
    const config = {
        whatsappFollowupEnabled: true,
        whatsappFollowupDelayHours: 1,
        whatsappFollowupSource: "template",
        whatsappFollowupMessage: "Checking in from Zylvoo.",
      },
      agent = webAgent({
        db,
        get: () => lead,
        write: (value) => (lead = value),
        event: () => {},
        wa: { blocked: () => false, set: () => {} },
        sales: { held: () => false },
        launch: async () => ctx,
        interval: 100,
        dailyLimit: () => 5,
        followupSettings: () => config,
      });
    t.after(async () => {
      await browser.close();
      db.close();
    });
    await ctx.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${phone}">+${phone}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
<script>
const section=document.querySelector('section'), storageKey='${phone}', messages=JSON.parse(localStorage.getItem(storageKey)||'[]');
function bubble(text,incoming,id){
 const el=document.createElement('div');el.className=incoming?'message-in':'message-out';el.dataset.id=id||((!incoming)+'_${phone}@c.us_'+(messages.length+1));
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);section.append(el);
}
for(const m of messages)bubble(m.text,m.incoming,m.id);
document.querySelector('button').onclick=()=>{
 const box=document.querySelector('[contenteditable]'), text=box.innerText, id='true_${phone}@c.us_'+(messages.length+1);
 messages.push({text,incoming:false,id});localStorage.setItem(storageKey,JSON.stringify(messages));bubble(text,false,id);box.textContent='';
}
</script>`,
      }),
    );
    await agent.action("webOpen", {});
    const plan = await agent.action("webPreview", {
      ids: [1],
      text: "Hello from Zylvoo.",
      intro: true,
      auto: false,
    });
    await agent.action("webStart", { token: plan.token });
    for (let i = 0; i < 100; i++) {
      const state = await agent.action("webStatus", {});
      if (!state.running && state.followups.length) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const queued = db
      .prepare(
        "select id,opening_message_id from web_followups where status='scheduled'",
      )
      .get();
    assert.ok(queued?.opening_message_id);
    db.prepare("update web_followups set due_at=? where id=?").run(
      Date.now() - 1,
      queued.id,
    );
    const review = await agent.action("webFollowupReview", { id: queued.id });
    assert.equal(review.body, "Checking in from Zylvoo.");
    assert.equal(
      db.prepare("select status from web_followups where id=?").get(queued.id)
        .status,
      "scheduled",
    );
    await agent.action("webFollowupSend", { token: review.token });
    assert.equal(
      db.prepare("select status from web_followups where id=?").get(queued.id)
        .status,
      "sent",
    );
    assert.equal(
      db
        .prepare("select role,body from web_log where k=?")
        .get("followup:first:" + phone).role,
      "Follow-up",
    );
    await assert.rejects(
      agent.action("webFollowupSend", { token: review.token }),
      /Review the follow-up again/,
    );
    await agent.action("webStop", {});
  },
);

test(
  "Unexpected WhatsApp dialogs pause for review before the queue continues",
  { timeout: 45000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
      db = new DatabaseSync(":memory:"),
      unexpectedPhone = "447700900571",
      availablePhone = "447700900572",
      leads = [
        {
          id: 1,
          name: "Needs review",
          phone: unexpectedPhone,
          stage: "New",
          waOK: true,
        },
        {
          id: 2,
          name: "Next contact",
          phone: availablePhone,
          stage: "New",
          waOK: true,
        },
      ];
    db.exec("CREATE TABLE optouts(phone TEXT PRIMARY KEY)");
    const previous = { ...process.env };
    Object.assign(process.env, {
      BUSINESS_INFO: "We open at nine.",
      HUMAN_CONTACT: "help@example.org",
      OLLAMA_MODEL: "test",
    });
    t.after(async () => {
      await browser.close();
      db.close();
      for (const key in process.env)
        if (!(key in previous)) delete process.env[key];
      Object.assign(process.env, previous);
    });
    const page = await ctx.newPage(),
      get = (id) => leads.find((lead) => lead.id === id),
      blocked = (phone) =>
        db.prepare("select phone from optouts where phone=?").get(phone),
      agent = webAgent({
        db,
        get,
        write: (lead) => Object.assign(get(lead.id), lead),
        event: () => {},
        wa: { blocked, set: () => {} },
        sales: salesDesk(db, { get }, () => {}),
        launch: async () => ctx,
        interval: 100,
        dailyLimit: () => 5,
      });
    await ctx.route("**/*", (route) => {
      const target = new URL(route.request().url()),
        phone = target.searchParams.get("phone") || availablePhone;
      if (phone === unexpectedPhone)
        return route.fulfill({
          contentType: "text/html",
          body: `<div id="pane-side">Chats</div><div role="dialog"><p>Unexpected account notice. Review before continuing.</p><button>OK</button></div><script>document.querySelector("button").onclick=()=>document.querySelector('[role="dialog"]').remove()</script>`,
        });
      if (target.pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<div id="pane-side">Chats</div>',
        });
      return route.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${phone}">+${phone}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 function bubble(text){
 const el=document.createElement('div')
 el.className='message-out'
 el.dataset.id='out_${phone}@c.us_'+document.querySelectorAll('[data-id]').length
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);document.querySelector('section').append(el)
 }
 document.querySelector('button').onclick=()=>{const b=document.querySelector('[contenteditable]');bubble(b.innerText);b.textContent=''}
 </script>`,
      });
    });
    await agent.action("webOpen", {});
    const plan = await agent.action("webPreview", {
      ids: [1, 2],
      text: "Hello from Zylvoo.",
      intro: true,
      auto: false,
    });
    await agent.action("webStart", { token: plan.token });
    let status;
    for (let i = 0; i < 100; i++) {
      status = await agent.action("webStatus", {});
      if (status.reviewRequired) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(status.running, true);
    assert.equal(status.reviewRequired?.name, "Needs review", JSON.stringify(status));
    assert.equal(status.reviewRequired.canAcknowledge, true);
    assert.deepEqual(
      status.contacts.map((contact) => contact.status),
      ["Paused", "Queued"],
    );
    assert.equal(await page.locator('[role="dialog"]').isVisible(), true);
    await agent.action("webContinue");
    assert.equal(await page.locator('[role="dialog"]').count(), 0);
    for (let i = 0; i < 200; i++) {
      status = await agent.action("webStatus", {});
      if (!status.running) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(status.running, false);
    assert.equal(status.contacts[0].status, "Paused");
    assert.equal(
      status.contacts[1].status,
      "Message visible · campaign task complete",
    );
    assert.equal(status.contacts[1].firstContactSent, true);
  },
);

test(
  "Run-wide acknowledgement skips later unavailable-number prompts",
  { timeout: 45000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
      db = new DatabaseSync(":memory:"),
      firstPhone = "447700900581",
      secondPhone = "447700900582",
      availablePhone = "447700900583",
      leads = [
        {
          id: 1,
          name: "First unavailable",
          phone: firstPhone,
          stage: "New",
          waOK: true,
        },
        {
          id: 2,
          name: "Second unavailable",
          phone: secondPhone,
          stage: "New",
          waOK: true,
        },
        {
          id: 3,
          name: "Available contact",
          phone: availablePhone,
          stage: "New",
          waOK: true,
        },
      ];
    db.exec("CREATE TABLE optouts(phone TEXT PRIMARY KEY)");
    const previous = { ...process.env };
    Object.assign(process.env, {
      BUSINESS_INFO: "We open at nine.",
      HUMAN_CONTACT: "help@example.org",
      OLLAMA_MODEL: "test",
    });
    t.after(async () => {
      await browser.close();
      db.close();
      for (const key in process.env)
        if (!(key in previous)) delete process.env[key];
      Object.assign(process.env, previous);
    });
    const get = (id) => leads.find((lead) => lead.id === id),
      blocked = (phone) =>
        db.prepare("select phone from optouts where phone=?").get(phone),
      agent = webAgent({
        db,
        get,
        write: (lead) => Object.assign(get(lead.id), lead),
        event: () => {},
        wa: { blocked, set: () => {} },
        sales: salesDesk(db, { get }, () => {}),
        launch: async () => ctx,
        interval: 100,
        dailyLimit: () => 5,
      });
    await ctx.route("**/*", (route) => {
      const target = new URL(route.request().url()),
        phone = target.searchParams.get("phone");
      if (phone === firstPhone || phone === secondPhone)
        return route.fulfill({
          contentType: "text/html",
          body: `<div id="pane-side">Chats</div><div role="dialog"><p>The phone number isn't currently supported on WhatsApp.</p><button>OK</button></div><script>document.querySelector("button").onclick=()=>document.querySelector('[role="dialog"]').remove()</script>`,
        });
      if (!phone)
        return route.fulfill({
          contentType: "text/html",
          body: '<div id="pane-side">Chats</div>',
        });
      return route.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${phone}">+${phone}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 document.querySelector('button').onclick=()=>{
   const box=document.querySelector('[contenteditable]')
   const el=document.createElement('div')
   el.className='message-out'
   el.dataset.id='out_${phone}@c.us_1'
   const span=document.createElement('span')
   span.className='selectable-text'
   span.textContent=box.innerText
   el.append(span)
   document.querySelector('section').append(el)
   box.textContent=''
 }
 </script>`,
      });
    });
    await agent.action("webOpen", {});
    const plan = await agent.action("webPreview", {
      ids: [1, 2, 3],
      text: "Hello from Zylvoo.",
      intro: true,
      auto: false,
    });
    await agent.action("webStart", { token: plan.token });
    let status;
    for (let i = 0; i < 100; i++) {
      status = await agent.action("webStatus", {});
      if (status.reviewRequired) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(status.reviewRequired?.unavailableCandidate, true, JSON.stringify(status));
    await agent.action("webContinue", { applyToUnavailable: true });
    for (let i = 0; i < 200; i++) {
      status = await agent.action("webStatus", {});
      if (!status.running) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(status.running, false);
    assert.deepEqual(
      status.contacts.map((contact) => contact.status),
      [
        "Skipped",
        "Skipped · Not on WhatsApp",
        "Message visible · campaign task complete",
      ],
    );
    assert.equal(status.contacts[2].firstContactSent, true);
    assert.equal(status.reviewRequired, null);
  },
);

test("OpenRouter key storage preserves settings and never returns the key", () => {
  const dir = mkdtempSync(join(tmpdir(), "scout-openrouter-config-")),
    file = join(dir, ".env"),
    key = "sk-or-" + "x".repeat(32),
    previousKey = process.env.OPENROUTER_API_KEY,
    previousModel = process.env.OPENROUTER_MODEL;
  writeFileSync(
    file,
    "BUSINESS_INFO=Local business\nOPENAI_API_KEY=existing\nOPENROUTER_API_KEY=old\nOPENROUTER_MODEL=old-model\n",
  );
  try {
    assert.deepEqual(saveOpenRouterKey(key, file), { provider: "OpenRouter" });
    const saved = readFileSync(file, "utf8");
    assert.match(saved, /BUSINESS_INFO=Local business/);
    assert.match(saved, /OPENAI_API_KEY=existing/);
    assert.equal(saved.match(/^OPENROUTER_API_KEY=/gm).length, 1);
    assert.match(saved, new RegExp("OPENROUTER_API_KEY=" + key));
    assert.match(saved, /OPENROUTER_MODEL=old-model/);
    assert.throws(
      () => validateOpenRouterKey("short"),
      /format not recognised/,
    );
  } finally {
    if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = previousModel;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("OpenRouter configured model uses the server-side key", async () => {
  const keys = [
      "OPENROUTER_API_KEY",
      "OPENROUTER_MODEL",
      "OPENAI_API_KEY",
      "OLLAMA_MODEL",
    ],
    previous = Object.fromEntries(keys.map((key) => [key, process.env[key]])),
    previousFetch = globalThis.fetch;
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.OPENROUTER_MODEL = "ignored-paid-model";
  process.env.OPENAI_API_KEY = "test-openai-key";
  process.env.OLLAMA_MODEL = "must-not-be-selected";
  let requestBody;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer test-openrouter-key");
    requestBody = JSON.parse(options.body);
    return Response.json({
      choices: [
        {
          message: {
            content: requestBody.response_format
              ? '{"subject":"Follow-up","body":"A test draft"}'
              : "A useful response.",
          },
        },
      ],
    });
  };
  try {
    assert.equal(configured().AI, "OpenRouter");
    assert.equal(
      await openRouterChat(
        [{ role: "user", content: "Help refine my offer." }],
        { offer: "Fast enquiry replies", info: "Local service business" },
      ),
      "A useful response.",
    );
    assert.equal(requestBody.model, "ignored-paid-model");
    assert.match(requestBody.messages[0].content, /Fast enquiry replies/);
    assert.match(requestBody.messages[1].content, /Help refine my offer/);
    assert.deepEqual(await aiTask("Write a draft", {}), {
      subject: "Follow-up",
      body: "A test draft",
    });
    assert.deepEqual(requestBody.response_format, { type: "json_object" });
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("Perplexity Decisions API chooses only one of the supplied research links", async () => {
  const keys = ["OPENROUTER_API_KEY", "OPENROUTER_MODEL"],
    previous = Object.fromEntries(keys.map((key) => [key, process.env[key]])),
    previousFetch = globalThis.fetch;
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.OPENROUTER_MODEL = "ignored-paid-model";
  let requestBody;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/decisions");
    assert.equal(options.headers.Authorization, "Bearer test-openrouter-key");
    requestBody = JSON.parse(options.body);
    return Response.json({
      answers: { next: { type: "choice", choice: "link_1" } },
    });
  };
  try {
    assert.deepEqual(
      await chooseResearchLink({
        goal: "Find the company's contact page",
        current: "https://example.com/",
        text: "Business information",
        links: [
          { label: "Home", url: "https://example.com/" },
          { label: "Contact", url: "https://example.com/contact" },
        ],
      }),
      { next: 1 },
    );
    assert.equal(requestBody.model, "perplexity/pplx-decider-v1.3:free");
    assert.equal(requestBody.questions.next.type, "choice");
    assert.deepEqual(Object.keys(requestBody.questions.next.criteria), [
      "link_0",
      "link_1",
      "finish",
    ]);

    globalThis.fetch = async () =>
      Response.json({
        answers: { next: { type: "choice", choice: "link_9" } },
      });
    await assert.rejects(
      chooseResearchLink({
        links: [{ label: "Contact", url: "https://example.com/contact" }],
      }),
      /invalid research link choice/i,
    );
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("OpenRouter multimodal chat formats image and audio input", async () => {
  const keys = ["OPENROUTER_API_KEY", "OPENROUTER_MODEL"],
    previous = Object.fromEntries(keys.map((key) => [key, process.env[key]])),
    previousFetch = globalThis.fetch;
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.OPENROUTER_MODEL = "ignored-paid-model";
  let requestBody;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer test-openrouter-key");
    requestBody = JSON.parse(options.body);
    return Response.json({
      output: [
        {
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: "Image and audio reviewed." }],
        },
      ],
    });
  };
  try {
    const answer = await openRouterChat(
      [{ role: "user", content: "Describe these files." }],
      {},
      [
        {
          name: "photo.png",
          mime: "image/png",
          data: "aGVsbG8=",
        },
        {
          name: "voice.wav",
          mime: "audio/wav",
          data: "d29ybGQ=",
        },
      ],
    );
    assert.equal(answer, "Image and audio reviewed.");
    assert.equal(requestBody.model, "ignored-paid-model");
    assert.equal(requestBody.input.at(-1).content[1].type, "input_image");
    assert.match(
      requestBody.input.at(-1).content[1].image_url,
      /^data:image\/png;base64,aGVsbG8=$/,
    );
    assert.deepEqual(requestBody.input.at(-1).content[2], {
      type: "input_audio",
      input_audio: { data: "d29ybGQ=", format: "wav" },
    });
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("OpenRouter model selection is stored and ordinary business questions do not force handover", () => {
  const dir = mkdtempSync(join(tmpdir(), "scout-openrouter-model-")),
    file = join(dir, ".env"),
    previous = process.env.OPENROUTER_MODEL;
  writeFileSync(file, "BUSINESS_INFO=Verified facts\nOPENROUTER_API_KEY=test-key\n");
  try {
    assert.deepEqual(saveOpenRouterModel("openai/gpt-4o-mini", file), {
      provider: "OpenRouter",
      model: "openai/gpt-4o-mini",
    });
    assert.match(readFileSync(file, "utf8"), /OPENROUTER_MODEL=openai\/gpt-4o-mini/);
    assert.throws(() => validateOpenRouterModel("bad model id"), /valid OpenRouter model ID/);
    assert.equal(requiresHumanFollowup("What payment methods do you accept?"), false);
    assert.equal(requiresHumanFollowup("What is your cancellation policy?"), false);
    assert.equal(requiresHumanFollowup("We need human resources software."), false);
    assert.equal(requiresHumanFollowup("I want to speak to a human please"), true);
    assert.equal(requiresHumanFollowup("Please refund my order"), true);
  } finally {
    if (previous === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WhatsApp screenshot consent and vision model are saved separately from the API key", () => {
  const dir = mkdtempSync(join(tmpdir(), "scout-openrouter-vision-")),
    file = join(dir, ".env"),
    previousKey = process.env.OPENROUTER_API_KEY,
    previousEnabled = process.env.SD_VISUAL_AI,
    previousModel = process.env.SD_VISION_MODEL;
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  writeFileSync(file, "OPENROUTER_API_KEY=test-openrouter-key\n");
  try {
    assert.deepEqual(saveOpenRouterVision("vision/provider-model", true, file), {
      enabled: true,
      model: "vision/provider-model",
    });
    let saved = readFileSync(file, "utf8");
    assert.match(saved, /SD_VISUAL_AI=1/);
    assert.match(saved, /SD_VISION_MODEL=vision\/provider-model/);
    assert.deepEqual(saveOpenRouterVision("vision/provider-model", false, file), {
      enabled: false,
      model: "vision/provider-model",
    });
    saved = readFileSync(file, "utf8");
    assert.match(saved, /SD_VISUAL_AI=0/);
    assert.match(saved, /OPENROUTER_API_KEY=test-openrouter-key/);
  } finally {
    if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = previousKey;
    if (previousEnabled === undefined) delete process.env.SD_VISUAL_AI;
    else process.env.SD_VISUAL_AI = previousEnabled;
    if (previousModel === undefined) delete process.env.SD_VISION_MODEL;
    else process.env.SD_VISION_MODEL = previousModel;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WhatsApp reply AI can receive an opted-in conversation screenshot on its vision model", async () => {
  const keys = ["OPENROUTER_API_KEY", "OPENROUTER_MODEL", "SD_VISION_MODEL"],
    previous = Object.fromEntries(keys.map((key) => [key, process.env[key]])),
    previousFetch = globalThis.fetch;
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.OPENROUTER_MODEL = "openrouter/free";
  process.env.SD_VISION_MODEL = "vision/provider-model";
  let requestBody;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return Response.json({ choices: [{ message: { content: '{"body":"We accept card payments.","handoff":false,"readyToBuy":false,"optOut":false}' } }] });
  };
  try {
    const result = await aiTask("Answer the customer using verified context.", { conversation: [{ role: "Customer", body: "Do you take card?" }] }, {
      model: process.env.SD_VISION_MODEL,
      image: { mime: "image/jpeg", data: "dGVzdA==" },
    });
    assert.equal(result.handoff, false);
    assert.equal(requestBody.model, "vision/provider-model");
    assert.match(requestBody.messages.at(-1).content[0].text, /Do you take card/);
    assert.equal(requestBody.messages.at(-1).content[1].image_url.url, "data:image/jpeg;base64,dGVzdA==");
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("Assistant parses, stores and replays document and image attachments", async () => {
  const db = new DatabaseSync(":memory:");
  let received;
  const store = assistantStore({
    db,
    model: async (messages) => {
      received = messages.at(-1);
      return "The document says hello.";
    },
  });
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  try {
    const conversation = await store.action("chatCreate");
    const result = await store.action("chatSend", {
      id: conversation.id,
      message: "Summarize my notes.",
      attachments: [
        {
          name: "notes.txt",
          data: Buffer.from("A helpful product note.").toString("base64"),
        },
        { name: "photo.png", data: png.toString("base64") },
      ],
    });
    assert.match(received.content, /A helpful product note/);
    assert.equal(received.attachments[0].mime, "image/png");
    const saved = await store.action("chatHistory", { id: conversation.id });
    assert.equal(saved.messages[0].attachments.length, 2);
    assert.equal(saved.messages[0].attachments[1].name, "photo.png");
    assert.equal(saved.messages[0].attachments[1].data, png.toString("base64"));
    assert.equal(saved.messages[1].content, result.assistant.content);
    await assert.rejects(
      store.action("chatSend", {
        id: conversation.id,
        attachments: [{ name: "photo.png", data: "not-base64" }],
      }),
      /valid and no larger than 4 MB/,
    );
    await store.action("chatTrash", { id: conversation.id });
    await store.action("chatPurge", { id: conversation.id });
    assert.equal(
      db.prepare("select count(*) as count from ai_attachments").get().count,
      0,
    );
  } finally {
    db.close();
  }
});

test("AI assistant conversations and replies persist in SQLite", async () => {
  const db = new DatabaseSync(":memory:");
  let fail = false;
  const store = assistantStore({
    db,
    model: async (messages) => {
      if (fail) throw Error("Provider unavailable");
      assert.equal(messages.at(-1).role, "user");
      return "Let's clarify the value your offer provides.";
    },
    context: () => ({ offer: "Faster enquiry replies" }),
  });
  try {
    const conversation = await store.action("chatCreate");
    const first = await store.action("chatSend", {
      id: conversation.id,
      message: "Help me explain our offer",
    });
    assert.equal(first.conversation.title, "Help me explain our offer");
    assert.equal(first.user.role, "user");
    assert.equal(first.assistant.role, "assistant");
    await store.action("chatSend", {
      id: conversation.id,
      message: "Ask me what you need to know",
    });
    assert.equal(
      (await store.action("chatHistory", { id: conversation.id })).messages
        .length,
      4,
    );
    const renamed = await store.action("chatRename", {
      id: conversation.id,
      title: "Offer planning",
    });
    assert.equal(renamed.title, "Offer planning");
    assert.equal((await store.action("chatList")).conversations.length, 1);
    await assert.rejects(
      store.action("chatSend", { id: conversation.id, message: "   " }),
      /Write a message or attach a file/,
    );
    fail = true;
    await assert.rejects(
      store.action("chatSend", { id: conversation.id, message: "Retry later" }),
      /Provider unavailable/,
    );
    assert.equal(
      (await store.action("chatHistory", { id: conversation.id })).messages
        .length,
      4,
    );
    await store.action("chatTrash", { id: conversation.id });
    assert.equal((await store.action("chatList")).conversations.length, 0);
    assert.equal(
      (await store.action("chatTrashList")).conversations[0].title,
      "Offer planning",
    );
    await assert.rejects(
      store.action("chatHistory", { id: conversation.id }),
      /Conversation not found/,
    );
    await store.action("chatRestore", { id: conversation.id });
    assert.equal((await store.action("chatList")).conversations.length, 1);
    await store.action("chatTrash", { id: conversation.id });
    await store.action("chatPurge", { id: conversation.id });
    assert.equal((await store.action("chatTrashList")).conversations.length, 0);
    assert.equal(
      db.prepare("select count(*) as count from ai_messages").get().count,
      0,
    );
  } finally {
    db.close();
  }
});

test("Settings persist with a hard WhatsApp cap of 30 per local day", async () => {
  const db = new DatabaseSync(":memory:"),
    keys = [
      "ADMIN_NAME",
      "SENDER",
      "BUSINESS_NAME",
      "BUSINESS_TYPE",
      "BUSINESS_WEBSITE",
      "BUSINESS_EMAIL",
      "BUSINESS_PHONE",
      "TARGET_AUDIENCE",
      "OFFER",
      "BUSINESS_INFO",
      "HUMAN_CONTACT",
      "WA_DAILY_LIMIT",
    ],
    previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.BUSINESS_INFO = "Legacy environment fact";
    process.env.HUMAN_CONTACT = "legacy@example.org";
    const settings = settingsStore(db),
      profile = {
        ...settings.get(),
        adminName: "Local admin",
        senderName: "Example sender",
        businessName: "Example business",
        businessWebsite: "https://example.test",
        businessInfo: "Verified services and service area.",
        humanContact: "+923224752036",
        whatsappOpeningMessage: "Hello from Zylvoo.",
        whatsappDailyLimit: 30,
      };
    assert.match(settings.get().businessInfo, /Zylvoo/);
    assert.equal(settings.get().humanContact, "contact@zylvoo.com");
    assert.equal(settings.get().whatsappFollowupEnabled, false);
    assert.equal(settings.get().whatsappFollowupDelayHours, 24);
    assert.equal(settings.save(profile).whatsappDailyLimit, 30);
    assert.equal(settings.get().businessName, "Example business");
    assert.equal(
      settings.get().businessInfo,
      "Verified services and service area.",
    );
    assert.equal(settings.get().humanContact, "+923224752036");
    assert.equal(settings.get().whatsappOpeningMessage, "Hello from Zylvoo.");
    assert.throws(
      () =>
        settings.save({
          ...profile,
          whatsappFollowupEnabled: true,
          whatsappFollowupMessage: "",
        }),
      /Write and save a follow-up message template/,
    );
    const followup = settings.save({
      ...profile,
      whatsappFollowupEnabled: true,
      whatsappFollowupDelayHours: 48,
      whatsappFollowupSource: "template",
      whatsappFollowupMessage: "Checking in from Zylvoo.",
    });
    assert.equal(followup.whatsappFollowupEnabled, true);
    assert.equal(followup.whatsappFollowupDelayHours, 48);
    assert.equal(
      settings.get().whatsappFollowupMessage,
      "Checking in from Zylvoo.",
    );
    assert.throws(
      () =>
        settings.save({
          ...followup,
          whatsappFollowupMessage: "Checking in, {name}.",
        }),
      /company-wide follow-up copy/,
    );
    assert.throws(
      () =>
        settings.save({
          ...followup,
          whatsappOpeningMessage: "Hi {name}, this is Zylvoo.",
        }),
      /company-wide opening message/,
    );
    assert.throws(
      () =>
        settings.save({
          ...followup,
          whatsappFollowupDelayHours: 721,
        }),
      /1 to 720 hours/,
    );
    assert.equal(process.env.SENDER, "Example sender");
    assert.equal(
      process.env.BUSINESS_INFO,
      "Verified services and service area.",
    );
    assert.equal(process.env.HUMAN_CONTACT, "+923224752036");
    assert.throws(
      () => settings.save({ ...profile, whatsappDailyLimit: 31 }),
      /from 1 to 30/,
    );
    assert.throws(
      () =>
        settings.save({
          ...profile,
          whatsappOpeningMessage: "x".repeat(1501),
        }),
      /1500 characters or less/,
    );
    assert.throws(
      () => settings.save({ ...profile, businessWebsite: "file:///private" }),
      /HTTP or HTTPS/,
    );
  } finally {
    db.close();
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("Daily WhatsApp status counts first contacts, not replies or old sends", () => {
  const db = new DatabaseSync(":memory:");
  let limit = 30;
  const agent = webAgent({
    db,
    get: () => ({}),
    write: () => {},
    event: () => {},
    wa: { blocked: () => false, set: () => {} },
    dailyLimit: () => limit,
  });
  try {
    const now = Date.now(),
      start = new Date().setHours(0, 0, 0, 0);
    const insert = db.prepare("insert into web_log values(?,?,?,?,?)");
    insert.run("first:today", "447700900111", now, "Opening", "Hello");
    insert.run("reply:today", "447700900111", now, "AI", "Reply");
    insert.run(
      "first:yesterday",
      "447700900112",
      start - 1000,
      "Opening",
      "Hello",
    );
    assert.deepEqual(agent.dailyStatus(), {
      used: 1,
      limit: 30,
      remaining: 29,
    });
    limit = 1;
    assert.equal(agent.dailyStatus().remaining, 0);
  } finally {
    db.close();
  }
});

test("Scoring, assignment, human priority and durable hold", () => {
  const db = new DatabaseSync(":memory:"),
    settings = {
      get: () => ({ replyScore: 22, interestScore: 77, hotScore: 99 }),
    };
  const sales = salesDesk(db, settings, () => {}),
    l = { id: 9, name: "Buyer" };
  assert.equal(sales.incoming(l, "Hello").score, 22);
  assert.equal(sales.incoming(l, "How does your AI agent work?").held, 0);
  assert.equal(sales.incoming(l, "How long is the demo?").held, 0);
  const pricing = sales.incoming(l, "Price?");
  assert.equal(pricing.score, 77);
  assert.equal(pricing.held, 0);
  assert.equal(sales.incoming(l, "I am interested").held, 0);
  assert.equal(sales.incoming(l, "Can I speak to a human?").held, 1);
  assert.equal(
    sales.manage("assign", l, { target: "sam" }, { owner: true }).assigned,
    "sam",
  );
  assert.throws(() => sales.manage("release", l, {}, { name: "alex" }));
  assert.ok(salesDesk(db, settings, () => {}).held(9));
  sales.manage("release", l, {}, { name: "sam" });
  const demo = sales.incoming(l, "ڈیمو");
  assert.equal(demo.score, 99);
  assert.equal(demo.held, 1);
  db.close();
});

import { studio } from "./desk.js";
test(
  "Browser agent observes the next page and saves once without opt-in",
  { timeout: 45000 },
  async (t) => {
    const leads = [],
      visits = [];
    const agent = studio(
      (l) => leads.push(l),
      async (_, view) => {
        visits.push(view.url);
        if (view.text.includes("hello@harbour.example"))
          return { type: "done", answer: "Email found" };
        return {
          type: "click",
          id: view.controls.find((c) => c.label.includes("Contact")).id,
        };
      },
    );
    const user = { name: "practice" };
    t.after(() => agent.close(user.name));
    await assert.rejects(
      agent.action(
        "desk",
        { cmd: "open", url: "https://web.whatsapp.com/" },
        user,
        () => true,
        true,
      ),
      /dedicated WhatsApp workspace, not Live browser/,
    );
    await agent.action(
      "desk",
      { cmd: "open", url: practice, goal: "Find an email", autosave: true },
      user,
      () => true,
      true,
    );
    let view;
    for (let i = 0; i < 120; i++) {
      view = await agent.action("deskRead", {}, user, () => true, true);
      if (["Complete", "Needs attention"].includes(view.status)) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(view.status, "Complete", JSON.stringify(view.log));
    assert.equal(visits.length, 2);
    assert.equal(leads.length, 1);
    assert.equal(leads[0].email, "hello@harbour.example");
    assert.ok(!leads[0].waOK);
  },
);

test(
  "Two active Web chats, transient model failure and repeated replies without duplicate sends",
  { timeout: 60000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
      db = new DatabaseSync(":memory:");
    const original = { ...process.env };
    Object.assign(process.env, {
      OLLAMA_MODEL: "test",
      BUSINESS_INFO: "We open at nine",
      HUMAN_CONTACT: "Help desk",
    });
    const leads = [1, 2].map((id) => ({
      id,
      phone: "44770090000" + id,
      name: "Test " + id,
      waOK: true,
      stage: "New",
    }));
    let fail = true;
    const agent = webAgent({
      db,
      get: (id) => leads[id - 1],
      write: (l) => (leads[l.id - 1] = l),
      event: () => {},
      wa: { blocked: () => false },
      findLead: (phone) => leads.find((l) => l.phone === phone),
      lookupLead: (phone) => leads.find((l) => l.phone === phone),
      listContacts: () => leads,
      launch: async () => ctx,
      interval: 120,
      model: async (_, input) => {
        const text = input.conversation.at(-1).body;
        if (text === "Hours?" && fail) {
          fail = false;
          throw Error("HTTP 429");
        }
        return { body: "Answer for " + text, handoff: false, optOut: false };
      },
    });
    const act = (name, x = {}) => agent.action(name, x);
    t.after(async () => {
      await act("webStop");
      await browser.close();
      db.close();
      for (const k in process.env) if (!(k in original)) delete process.env[k];
      Object.assign(process.env, original);
    });
    await ctx.route("**/*", async (r) => {
      let phone =
        new URL(r.request().url()).searchParams.get("phone") || leads[0].phone;
      await r.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${phone}">+${phone}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 const phone='${phone}',rows=JSON.parse(localStorage.getItem(phone)||'[]')
 function draw(){document.querySelector('section').replaceChildren();rows.forEach(([text,inbound],i)=>{
 const el=document.createElement('div');el.dataset.id=(!inbound)+'_'+phone+'@c.us_'+i;el.className=inbound?'message-in':'message-out';const span=document.createElement('span');span.className='selectable-text';span.innerText=text;el.append(span);document.querySelector('section').append(el)})}
 draw()
 document.querySelector('button').onclick=()=>{const b=document.querySelector('[contenteditable]');rows.push([b.innerText,false]);b.textContent='';draw()
 if(rows.length===1)rows.push([phone.endsWith('1')?'Hours?':'Where?',true])
 if(rows.length===3)rows.push(['Which days?',true])
 localStorage.setItem(phone,JSON.stringify(rows));draw()}
 </script>`,
      });
    });
    await act("webOpen");
    const plan = await act("webPreview", {
      ids: [1, 2],
      intro: true,
      auto: true,
      text: "Hello from Zylvoo.",
    });
    await act("webStart", { token: plan.token, inbox: true });
    assert.equal((await act("webStatus")).inbox, true);
    let status;
    for (let i = 0; i < 600; i++) {
      await new Promise((r) => setTimeout(r, 100));
      status = await act("webStatus");
      if (!status.running || (status.replies >= 4 && status.progress.watching === 2)) break;
    }
    assert.equal(status.replies, 4, JSON.stringify(status.logs));
    assert.equal(status.progress.watching, 2);
    assert.equal(fail, false);
    for (let id of [1, 2]) {
      const history = await act("webHistory", { id });
      assert.deepEqual(
        history.map((m) => m.role),
        ["Opening", "Customer", "AI", "Customer", "AI"],
      );
      assert.ok(history[2].body.includes(id === 1 ? "Hours?" : "Where?"));
      assert.ok(history[4].body.includes("Which days?"));
    }
    assert.equal(status.campaign, false);
    leads.push({
      id: 3,
      name: "Fresh",
      phone: "447700900003",
      waOK: true,
      stage: "New",
    });
    const repeat = await act("webPreview", {
      ids: [1, 2, 3],
      intro: true,
      auto: true,
      text: "Our next approved opening",
    });
    assert.deepEqual(repeat.skipped, ["Test 1", "Test 2"]);
    assert.deepEqual(
      repeat.list.map((t) => t.id),
      [3],
    );
    await act("webStart", { token: repeat.token, inbox: true });
    for (let i = 0; i < 100 && !agent.firstContacted(leads[2].phone); i++)
      await new Promise((r) => setTimeout(r, 100));
    assert.equal(agent.firstContacted(leads[2].phone), true);
    assert.equal(
      (await act("webHistory", { id: 1 })).filter((m) => m.role === "Opening")
        .length,
      1,
    );
    assert.equal((await act("webStatus")).listening, true);
  },
);

test(
  "Independent inbox skips backlog, answers unknown customers twelve times, hands off and never grants outreach",
  // Each simulated reply includes a complete read/generate/visible-send cycle.
  { timeout: 120000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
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
      interval: 120,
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
      for (let i = 0; i < 100; i++) {
        const s = await act("webStatus");
        if (predicate(s)) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.fail(JSON.stringify(await act("webStatus")));
    };
    await until((s) => s.listening);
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
    const probe = await act("webProbe", { question: "Do you open early?" });
    assert.equal(probe.answer, "We open at nine.");
    assert.match((await act("webFrame")).image, /^data:image\/jpeg/);
    assert.equal((await act("webStatus")).replies, 12);
    assert.equal((await act("webStatus")).inbox, true);
    assert.equal(agent.dailyStatus().used, 0, JSON.stringify(db.prepare("select k,role,phone,body from web_log").all()));
    await ctx.close();
    await until((s) => !s.running && s.armed);
    const next = await browser.newContext();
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

import { growth } from "./growth.js";
test("Sales desk · bookings, reminders, briefs, approval, revenue and recovery review", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("create table web_log(phone text,at integer,role text,body text)");
  const leads = [
    { id: 1, phone: "1234567890", name: "Lead", stage: "New" },
    { id: 2, stage: "New" },
    { id: 3, sample: true },
  ];
  let profile = { businessInfo: "Shop" },
    signal;
  const g = growth({
    db,
    get: (id) => leads[id - 1],
    all: () => leads,
    write: (l) => (leads[l.id - 1] = l),
    event: () => {},
    sales: { signal: (id) => (id === 1 ? signal : null), held: () => false },
    appSettings: { get: () => profile, save: (p) => (profile = p) },
    model: async () => ({ summary: "Needs help" }),
  });
  const act = (op, x = {}, train = false) =>
    g.action({ op, id: 1, ...x }, { name: "owner" }, train);
  const at = Date.now() + 3600000;
  assert.equal((await act("remind", { at })).tasks.length, 1);
  await act("slot", { at });
  await assert.rejects(act("slot", { at: at + 30000 }));
  assert.match(g.booking(leads[0], "slots", "m0"), /BOOK 1/);
  assert.match(g.booking(leads[0], "BOOK 1", "m1"), /Confirmed/);
  assert.match(g.booking(leads[0], "BOOK 1", "m1"), /Confirmed/);
  assert.match(g.booking(leads[1], "BOOK 1", "m2"), /unavailable/);
  assert.equal((await act("read")).tasks.length, 0);
  assert.equal(leads[0].stage, "Booked");
  leads[0].stage = "Converted";
  const r = await act("deal", { campaign: "Trial", value: 12.34 });
  assert.equal(r.groups[0].revenue, 1234);
  assert.equal(
    r.groups.reduce((n, x) => n + x.total, 0),
    2,
  );
  signal = {
    at: 123,
    held: true,
    reason: "AI requested a human",
    excerpt: "Open Sunday?",
  };
  g.hold(leads[0]);
  await act("brief");
  assert.equal((await act("read")).holds[0].text, "Needs help");
  await assert.rejects(act("answer", { answer: "Closed Sundays" }));
  await act("answer", { answer: "Closed Sundays" }, true);
  assert.match(profile.businessInfo, /Closed Sundays/);
  g.issue("Check draft");
  assert.equal((await act("read")).issues.length, 1);
  assert.equal((await act("dismiss")).issues.length, 0);
  db.close();
});
test(
  "Inbox recovery restores an interrupted reply, books a slot, continues and suppresses an uncertain send",
  { timeout: 65000 },
  async (t) => {
    const db = new DatabaseSync(":memory:"),
      browser = await launch(),
      ctx = await browser.newContext();
    const old = { ...process.env };
    Object.assign(process.env, {
      OLLAMA_MODEL: "test",
      BUSINESS_INFO: "Shop",
      HUMAN_CONTACT: "Owner",
    });
    const phone = "447700900899",
      id = "false_" + phone + "@c.us_0";
    let l = { id: 1, name: "Sam", phone, stage: "Replied" };
    const sales = salesDesk(db, { get: () => ({}) }, () => {});
    const config = {
      autoReconnect: false,
      db,
      get: () => l,
      write: (x) => (l = x),
      all: () => [l],
      sales,
      event: () => {},
      findLead: () => l,
      wa: { blocked: () => false },
      launch: async () => ctx,
      interval: 120,
      model: async () => ({ body: "We open at nine", handoff: false }),
    };
    webAgent(config);
    const ops = growth(config),
      agent = webAgent({ ...config, ops });
    t.after(async () => {
      await agent.action("webStop");
      await browser.close();
      db.close();
      for (const k in process.env) if (!(k in old)) delete process.env[k];
      Object.assign(process.env, old);
    });
    await ops.action(
      { op: "slot", at: Date.now() + 3600000 },
      { name: "Owner" },
    );
    db.prepare("insert into inbox_preference values(1,1)").run();
    db.prepare("insert into pending_inbox values(?,?,?,?,?)").run(
      phone,
      1,
      id,
      null,
      Date.now(),
    );
    db.prepare("insert into web_log values(?,?,?,?,?)").run(
      "in:" + id,
      phone,
      Date.now(),
      "Customer",
      "SLOTS",
    );
    await ctx.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: `<div id="pane-side">Chats</div><main id="main"><header><span title="Sam">Sam</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
<script>
function bubble(text,inbound=true){
 const el=document.createElement('div')
 el.className=inbound?'message-in':'message-out'
 el.dataset.id=(!inbound)+'_${phone}@c.us_'+document.querySelectorAll('[data-id]').length
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);document.querySelector('section').append(el)
}
bubble("SLOTS")
document.querySelector("button").onclick=()=>{const b=document.querySelector('[contenteditable]');bubble(b.innerText,false);b.textContent=''}
</script>`,
      }),
    );
    await agent.restore();
    const p = ctx.pages()[0];
    await p
      .locator(".message-out")
      .filter({ hasText: "BOOK 1" })
      .first()
      .waitFor({ timeout: 18000 });
    await p.evaluate(() => bubble("BOOK 1"));
    await p
      .locator(".message-out")
      .filter({ hasText: "Confirmed for" })
      .first()
      .waitFor({ timeout: 14000 });
    assert.equal(l.stage, "Booked");
    await p.evaluate(() => bubble("What time do you open?"));
    await p
      .locator(".message-out")
      .filter({ hasText: "open at nine" })
      .first()
      .waitFor({ timeout: 14000 });
    await p.waitForTimeout(650);
    assert.equal(l.stage, "Booked");
    assert.equal(db.prepare("select count(*) n from pending_inbox").get().n, 0);
    await ctx.close();
    db.prepare("insert into pending_inbox values(?,?,?,?,?)").run(
      phone,
      1,
      id,
      null,
      Date.now(),
    );
    const next = await browser.newContext();
    await next.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<div id="pane-side">Chats</div>',
      }),
    );
    const restarted = webAgent({ ...config, ops, launch: async () => next });
    await restarted.restore();
    assert.equal(db.prepare("select count(*) n from pending_inbox").get().n, 0);
    assert.match(
      db.prepare("select reason from issues order by at desc").get().reason,
      /uncertain/,
    );
    await restarted.action("webStop");
  },
);

import { outcomes } from "./outcomes.js";
test("WhatsApp results distinguish missing, unverified, rejected, responses and buying interest", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "create table web_log(phone text,role text,at integer);create table whatsapp_status(phone text,status text);insert into whatsapp_status values('447700900601','Not on WhatsApp');insert into web_log values('447700900602','Opening',1),('447700900602','Customer',2),('447700900602','Customer',3),('447700900602','AI',4)",
  );
  const result = outcomes(db);
  assert.equal(result({ phone: "" }).noPhone, true);
  assert.equal(result({ phone: "447700900601" }).unavailable, true);
  assert.equal(result({ phone: "447700900600" }).waOutcome, "Unverified");
  const r = result({ phone: "447700900602", stage: "Replied" }, { score: 65 });
  assert.ok(
    r.responded && r.interested && r.openingVisible && r.aiAnswers === 1,
  );
  assert.ok(
    !result({ phone: "447700900602", stage: "Lost" }, { score: 95 }).interested,
  );
  db.close();
});
test("Free model without JSON mode retries once and accepts a fenced JSON object", async (t) => {
  const prev = process.env.OPENROUTER_API_KEY,
    original = globalThis.fetch;
  process.env.OPENROUTER_API_KEY = "mock";
  t.after(() => {
    globalThis.fetch = original;
    if (prev === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prev;
  });
  let count = 0;
  globalThis.fetch = async (url, o) => {
    count++;
    if (JSON.parse(o.body).response_format)
      return new Response("", { status: 400 });
    return Response.json({
      choices: [
        {
          message: {
            content: '```json\n{"body":"Hello","handoff":false}\n```',
          },
        },
      ],
    });
  };
  assert.equal((await aiTask("test", {})).body, "Hello");
  assert.equal(count, 2);
});
test(
  "Recent review only answers after matching the logged outgoing message",
  { timeout: 45000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
      db = new DatabaseSync(":memory:");
    const old = { ...process.env };
    Object.assign(process.env, {
      OLLAMA_MODEL: "test",
      HUMAN_CONTACT: "Owner",
      BUSINESS_INFO: "Support desk",
    });
    const leads = [1, 2].map((id) => ({
      id,
      phone: "44770099000" + id,
      name: "Sample" + id,
      stage: "Contacted",
    }));
    const agent = webAgent({
      db,
      get: (id) => leads[id - 1],
      findLead: (p) => leads.find((l) => l.phone === p),
      event: () => {},
      write: () => {},
      wa: { blocked: () => false },
      launch: async () => ctx,
      model: async () => ({ body: "Yes, we are open", handoff: "false" }),
      interval: 100,
    });
    t.after(async () => {
      await agent.action("webStop");
      await browser.close();
      db.close();
      for (const k in process.env) if (!(k in old)) delete process.env[k];
      Object.assign(process.env, old);
    });
    for (const l of leads)
      db.prepare("insert into web_log values(?,?,?,?,?)").run(
        "first:" + l.phone,
        l.phone,
        Date.now(),
        "Opening",
        "Our introduction",
      );
    await ctx.route("**/*", (r) => {
      const phone = new URL(r.request().url()).searchParams.get("phone");
      return r.fulfill({
        contentType: "text/html",
        body:
          '<div id="pane-side">Chats</div>' +
          (phone
            ? `<main id="main"><header><span title="Customer">Customer</span></header><section><div class="message-out" data-id="true_${phone}@s.whatsapp.net_1"><span class="selectable-text">${phone.endsWith("1") ? "Our introduction" : "Staff already answered"}</span></div><div class="message-in" data-id="false_${phone}@s.whatsapp.net_2"><span class="selectable-text">Are you open?</span></div></section><footer><div contenteditable="true" data-tab="10"></div><button aria-label="Send">Send</button></footer></main><script>document.querySelector("button").onclick=()=>{const b=document.querySelector('[contenteditable]'),el=document.createElement('div');el.className='message-out';el.dataset.id='true_${phone}@s.whatsapp.net_3';el.textContent=b.innerText;b.textContent='';document.querySelector('section').append(el)}</script>`
            : ""),
      });
    });
    await agent.action("webOpen");
    await agent.action("webInbox", { enabled: true });
    for (let i = 0; i < 50 && !(await agent.action("webStatus")).listening; i++)
      await new Promise((r) => setTimeout(r, 100));
    assert.equal((await agent.action("webCatchUp", { ids: [1, 2] })).queued, 2);
    for (let i = 0; i < 150; i++) {
      const s = await agent.action("webStatus");
      if (
        s.replies === 1 &&
        s.contacts.some((c) => c.status.startsWith("Checked"))
      )
        break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal((await agent.action("webStatus")).replies, 1);
    // Keep the captured conversation even when a reply is disallowed.
    const saved = await agent.action("webHistory", { id: 2 });
    assert.deepEqual(saved.map(m=>m.body).sort(),["Our introduction","Staff already answered","Are you open?"].sort());
    assert.equal(saved.some(m=>m.role==="AI" || m.role==="Attempt"),false);
    assert.ok(
      (await agent.action("webStatus")).contacts.some((c) =>
        c.status.startsWith("Checked"),
      ),
    );
  },
);

import { customerMemory } from "./customer-memory.js";
test("Customer notes survive restart, stay isolated and reject invented values", () => {
  const db = new DatabaseSync(":memory:");
  const mem = customerMemory(db);
  mem.learn("111", "I prefer Urdu. My budget is 500.", {
    need: "Invented need",
  });
  mem.learn("222", "We need online booking.");
  const reloaded = customerMemory(db);
  assert.deepEqual(
    reloaded
      .list("111")
      .map((m) => m.kind)
      .sort(),
    ["budget", "preference"],
  );
  assert.equal(reloaded.list("222").length, 1);
  reloaded.learn("111", "Please reply in English.");
  assert.match(
    reloaded.list("111").find((x) => x.kind === "preference").quote,
    /English/,
  );
  reloaded.learn("111", "My password is secret", { need: "secret" });
  assert.equal(reloaded.list("111").length, 2);
  reloaded.clear("111", "preference");
  assert.equal(reloaded.list("111").length, 1);
  db.close();
});

test(
  "Pause campaign after first send, restart inbox and resume saved order without repeating",
  { timeout: 65000 },
  async (t) => {
    const browser = await launch(),
      db = new DatabaseSync(":memory:"),
      old = { ...process.env };
    Object.assign(process.env, {
      OLLAMA_MODEL: "test",
      BUSINESS_INFO: "Approved admin training",
      HUMAN_CONTACT: "Desk",
    });
    const leads = [1, 2, 3].map((id) => ({
      id,
      name: "Customer " + id,
      phone: "44770090100" + id,
      stage: "New",
      waOK: true,
    }));
    let agent,
      ctx,
      paused = false,
      cap = 3;
    const act = (a, x = {}) => agent.action(a, x);
    t.after(async () => {
      await act("webStop");
      await browser.close();
      db.close();
      for (const k in process.env) if (!(k in old)) delete process.env[k];
      Object.assign(process.env, old);
    });
    const wait = async (fn) => {
      for (let i = 0; i < 160; i++) {
        const s = await act("webStatus");
        if (fn(s)) return s;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw Error(JSON.stringify(await act("webStatus")));
    };
    async function boot() {
      ctx = await browser.newContext();
      await ctx.route("**/*", (r) => {
        const p = new URL(r.request().url()).searchParams.get("phone");
        return r.fulfill({
          contentType: "text/html",
          body:
            '<div id="pane-side">Chats</div>' +
            (p
              ? `<main id="main"><header><span title="+${p}">+${p}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main><script>
 document.querySelector('button').onclick=()=>{const b=document.querySelector('[contenteditable]'),el=document.createElement('div');el.className='message-out';el.dataset.id='true_${p}@c.us_1';el.textContent=b.innerText;b.textContent='';document.querySelector('section').append(el)}
 </script>`
              : ""),
        });
      });
      agent = webAgent({
        db,
        get: (id) => leads[id - 1],
        write: (l) => (leads[l.id - 1] = l),
        findLead: (p) => leads.find((l) => l.phone === p),
        wa: { blocked: () => false },
        launch: async () => ctx,
        dailyLimit: () => cap,
        interval: 100,
        autoReconnect: false,
        event: (id, msg) => {
          if (id === 1 && !paused && msg.includes("Outgoing")) {
            paused = true;
            void act("webCampaignPause");
          }
        },
      });
    }
    await boot();
    await act("webBackground", { enabled: true });
    await wait((s) => s.listening);
    const plan = await act("webPreview", {
      ids: [1, 2, 3],
      text: "Saved approved opening",
      intro: true,
      auto: true,
    });
    await act("webStart", { token: plan.token });
    const stopped = await wait((s) => s.resumeAvailable && s.listening);
    const run = stopped.stoppedRuns[0];
    assert.equal(run.next, 2);
    assert.equal(run.left, 2);
    assert.equal(stopped.armed, true);
    await ctx.close();
    await wait((s) => !s.running);
    await boot();
    await agent.restore();
    await wait((s) => s.listening);
    cap = 2;
    const first = await act("webResumePreview", { runId: run.id });
    assert.deepEqual(
      first.list.map((t) => t.id),
      [2],
    );
    assert.equal(first.deferred, 1);
    assert.equal(first.list[0].body, "Saved approved opening");
    await act("webStart", { token: first.token });
    await wait(
      (s) =>
        !s.campaign && s.replies === 0 && agent.firstContacted(leads[1].phone) && s.stoppedRuns.length,
    );
    assert.equal((await act("webStatus")).stoppedRuns[0].next, 3);
    cap = 3;
    const last = await act("webResumePreview", { runId: run.id });
    assert.equal(last.checkpoint.next, 3);
    assert.deepEqual(
      last.list.map((t) => t.id),
      [3],
    );
    await act("webStart", { token: last.token });
    await wait((s) => !s.campaign && agent.firstContacted(leads[2].phone));
    assert.deepEqual(
      db
        .prepare(
          "select phone from web_log where role='Opening' order by rowid",
        )
        .all()
        .map((r) => r.phone),
      leads.map((l) => l.phone),
    );
    assert.equal(
      JSON.parse(
        db
          .prepare("select contacts from web_campaign_runs where id=?")
          .get(run.id).contacts,
      ).length,
      3,
    );
    await act("webBackground", { enabled: false });
    assert.equal((await act("webStatus")).armed, false);
  },
);
import { journal } from "./journal.js";
test("Conversation pages retain older replies and separate customers", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("create table web_log(phone,at,role,body)");
  for (let i = 0; i < 140; i++)
    db.prepare("insert into web_log values(?,?,?,?)").run(
      "111",
      i,
      "AI",
      "Reply " + i,
    );
  const leads = [
    { id: 1, phone: "111" },
    { id: 2, phone: "222" },
  ];
  assert.equal(journal(db, leads, {})[0].ai, 140);
  const first = journal(db, leads, { id: 1 });
  assert.equal(first.items.length, 100);
  assert.equal(
    journal(db, leads, { id: 1, before: first.items[0].seq }).items.length,
    40,
  );
  assert.equal(journal(db, leads, { id: 2 }).items.length, 0);
  db.close();
});
test("Document preview sends only once in isolated WhatsApp Web", async (t) => {
  const b = await launch(),
    ctx = await b.newContext(),
    db = new DatabaseSync(":memory:"),
    phone = "447700900555";
  t.after(async () => {
    await b.close();
    db.close();
  });
  const lead = { id: 1, phone, name: "Test", waOK: true, stage: "Qualified" };
  await ctx.route("**/*", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<div id="pane-side">Chats</div><main id="main"><header><span title="+${phone}">+${phone}</span></header><section></section><footer><div contenteditable="true" role="textbox"></div><button title="Attach">+</button></footer><button onclick="document.querySelector('input').click()">Document</button><input type=file hidden onchange="document.querySelector('aside').hidden=false;document.querySelector('b').innerText=this.files[0].name"><aside hidden><b></b><button aria-label="Send" onclick="document.querySelector('section').innerHTML='<div class=message-out data-id=doc>offer.pdf</div>';this.parentNode.hidden=true">Send</button></aside></main>`,
    }),
  );
  const agent = webAgent({
    db,
    get: () => lead,
    write: () => {},
    event: () => {},
    wa: { blocked: () => false },
    launch: async () => ctx,
  });
  await agent.action("webOpen");
  const send = () =>
    agent.action("webSendDocument", {
      id: 1,
      name: "offer.pdf",
      mime: "application/pdf",
      data: Buffer.from("%PDF-fixture").toString("base64"),
    });
  assert.equal((await send()).sent, true);
  await assert.rejects(send, /already attempted/);
  assert.equal(
    db.prepare("select count(*) n from web_log where role='Document'").get().n,
    1,
  );
});
test("Automatic chat update is local, sales restricted and changes with replies", async () => {
  const db = new DatabaseSync(":memory:");
  const operations = {
    received: 0,
    replies: 0,
    held: 0,
    total: 1,
    listening: true,
  };
  const a = assistantStore({ db, context: () => ({ operations }) }),
    c = await a.action("chatCreate");
  assert.equal((await a.action("chatBriefing", c, false)).briefing, null);
  assert.match(
    (await a.action("chatBriefing", c)).briefing.content,
    /Inbox listening/,
  );
  assert.equal((await a.action("chatBriefing", c)).briefing, null);
  operations.replies++;
  assert.match(
    (await a.action("chatBriefing", c)).briefing.content,
    /1 AI replies/,
  );
  db.close();
});

test(
  "One-time review verifies attempts, replies once, finishes and stays disarmed",
  { timeout: 45000 },
  async (t) => {
    const browser = await launch(),
      ctx = await browser.newContext(),
      db = new DatabaseSync(":memory:");
    const old = { ...process.env };
    Object.assign(process.env, {
      OLLAMA_MODEL: "test",
      HUMAN_CONTACT: "Owner",
      BUSINESS_INFO: "Support desk",
    });
    const leads = [1, 2].map((id) => ({
      id,
      phone: "44770099000" + id,
      name: "Sample" + id,
      stage: "Contacted",
    }));
    const agent = webAgent({
      db,
      get: (id) => leads[id - 1],
      findLead: (p) => leads.find((l) => l.phone === p),
      event: () => {},
      write: () => {},
      wa: { blocked: () => false },
      launch: async () => ctx,
      model: async () => ({ body: "Yes, we are open", handoff: "false" }),
      interval: 100,
    });
    t.after(async () => {
      await agent.action("webStop");
      await browser.close();
      db.close();
      for (const k in process.env) if (!(k in old)) delete process.env[k];
      Object.assign(process.env, old);
    });
    for (const l of leads)
      db.prepare("insert into web_log values(?,?,?,?,?)").run(
        "first:" + l.phone,
        l.phone,
        Date.now(),
        "Attempt",
        "Our introduction",
      );
    await ctx.route("**/*", (r) => {
      const phone = new URL(r.request().url()).searchParams.get("phone");
      return r.fulfill({
        contentType: "text/html",
        body:
          '<div id="pane-side">Chats</div>' +
          (phone
            ? `<main id="main"><header><span title="Customer">Customer</span></header><section><div class="message-out" data-id="true_${phone}@s.whatsapp.net_1"><span class="selectable-text">${phone.endsWith("1") ? "Our introduction" : "Staff already answered"}</span></div><div class="message-in" data-id="false_${phone}@s.whatsapp.net_2"><span class="selectable-text">Are you open?</span></div></section><footer><div contenteditable="true" data-tab="10"></div><button aria-label="Send">Send</button></footer></main><script>document.querySelector("button").onclick=()=>{const b=document.querySelector('[contenteditable]'),el=document.createElement('div');el.className='message-out';el.dataset.id='true_${phone}@s.whatsapp.net_3';el.textContent=b.innerText;b.textContent='';document.querySelector('section').append(el)}</script>`
            : ""),
      });
    });
    await agent.action("webOpen");
    assert.equal((await agent.action("webCheckReplies")).queued, 2);
    for (let i = 0; i < 240 && (await agent.action("webStatus")).running; i++)
      await new Promise((r) => setTimeout(r, 100));
    const status = await agent.action("webStatus");
    assert.equal(status.running, false);
    assert.equal(status.armed, false);
    assert.equal(
      (await agent.action("webHistory", { id: 1 }))[0].role,
      "Opening",
    );
    assert.equal(
      (await agent.action("webHistory", { id: 2 }))[0].role,
      "Attempt",
    );
    assert.equal(
      db.prepare("select count(*) n from web_log where role='AI'").get().n,
      1,
    );
  },
);
