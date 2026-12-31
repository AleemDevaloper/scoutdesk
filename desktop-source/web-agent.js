import {visualPlan,compareVisionWithDom,cursor,recoveryDelay} from './visual-planner.js';
import { salesTrainingPrompt } from "./sales-training.js";
import { classifyIntentText, detectedLanguageLabel } from "./conversation-engine.js";
import {thread} from './journal.js'
import {inspectChat} from './chat-reader.js'
import {policy,enforce,prompt as ownerPrompt,transcribe} from './rules71.js'
import {learning} from "./learning.js";
import {ledger,pendingTail,readThread,contextForReply,reconcileAttempts} from "./reconciliation.js";
import { addContact, contactViaUI, contactEngine, readProfileNumber, closeContactProfile, contactProfile, finishContactDrawer } from "./prospect.js";
import { customerMemory } from "./customer-memory.js";
import { embedded } from "./desktop/engine.js";
import { observe } from "./observe.js";
import { watcher,identity } from "./inbox-watch.js";
import { chromium } from "playwright";
import { randomUUID, createHash } from "node:crypto";
import { resolve } from "node:path";
import { ai, configured } from "./services.js";
import { requiresHumanFollowup } from "./reply-policy.js";
const base = "https://web.whatsapp.com";
const clean = (s) =>
  String(s)
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const hash = (s) => createHash("sha256").update(s).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const composer =
  '#main footer [contenteditable="true"]:not([aria-hidden="true"]), #main [contenteditable="true"][role="textbox"]:is([aria-label="Type a message" i],[aria-label="Type a message here" i],[data-placeholder="Type a message" i]):not([aria-hidden="true"])';
const unavailableNumberMessage =
  /(?:phone|mobile)?\s*number[^\n.]{0,120}(?:invalid|not\s+available(?:\s+on\s+whatsapp)?|not\s+registered(?:\s+on\s+whatsapp)?|(?:isn't|is\s+not)\s+(?:registered\s+)?on\s+whatsapp)|\bnot\s+on\s+whatsapp\b/i;
const unavailableNumberCandidate =
  /\b(?:phone|mobile)?\s*number\b[^\n.]{0,160}\b(?:isn't|is\s+not|not|cannot|can't|doesn't|does\s+not)\b[^\n.]{0,120}\bwhatsapp\b/i;
const optOut =
  /\b(stop|unsubscribe|opt[ -]?out|remove me|do not (contact|message|text)|don.t (contact|message|text)|no more messages|not interested)\b/i;

function webError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

async function handleWhatsAppNotice(page, acknowledgeUnavailable = false) {
  const dialogs = page.locator('[role="dialog"],[role="alertdialog"]');
  for (let i = 0; i < (await dialogs.count()); i++) {
    const dialog = dialogs.nth(i);
    if (!(await dialog.isVisible().catch(() => false))) continue;
    const message = (await dialog.innerText().catch(() => "")).trim();
    if (/^starting chat\b/i.test(clean(message))) return "starting";
    const unavailable = unavailableNumberMessage.test(message),
      candidate = unavailableNumberCandidate.test(message);
    if (!unavailable && !(acknowledgeUnavailable && candidate)) {
      const ok = dialog.getByRole("button", { name: /^(ok|okay)$/i });
      const error = webError(
        "WA_UNEXPECTED_DIALOG",
        `WhatsApp showed an unexpected dialog: ${clean(message).slice(0, 150) || "message unavailable"}. Review it before continuing.`,
      );
      error.canAcknowledge =
        (await ok.count()) === 1 && (await ok.isVisible().catch(() => false));
      error.unavailableCandidate = candidate;
      throw error;
    }
    const ok = dialog.getByRole("button", { name: /^(ok|okay)$/i });
    if ((await ok.count()) !== 1 || !(await ok.isVisible().catch(() => false)))
      throw webError(
        "WA_UNEXPECTED_DIALOG",
        "WhatsApp reported an unavailable number, but its OK button was not found.",
      );
    await ok.click({ timeout: 2500 });
    return true;
  }
  return false;
}

async function directChat(page, phone, acknowledgeUnavailable = false) {
  let browserDialog = null,
    dialogAction = Promise.resolve();
  const handleDialog = (dialog) => {
    const message = dialog.message().slice(0, 180);
    const type = dialog.type();
    const unavailable = unavailableNumberMessage.test(message);
    const candidate = unavailableNumberCandidate.test(message),
      skipContact = unavailable || (acknowledgeUnavailable && candidate),
      acknowledgeAlert = !skipContact && type === "alert";
    browserDialog = {
      message,
      type,
      unavailable,
      candidate,
      skipContact,
      acknowledgeAlert,
    };
    dialogAction = (
      skipContact || acknowledgeAlert ? dialog.accept() : dialog.dismiss()
    ).catch((error) => {
      browserDialog.error = error.message;
    });
  };
  const checkBrowserDialog = async () => {
    if (!browserDialog) return;
    await dialogAction;
    if (browserDialog.error)
      throw webError(
        "WA_UNEXPECTED_DIALOG",
        "WhatsApp browser dialog could not be closed. Review the browser.",
      );
    if (browserDialog.skipContact)
      throw webError(
        "WA_NUMBER_UNAVAILABLE",
        "Number is not available on WhatsApp; skipped automatically.",
      );
    const error = webError(
      "WA_UNEXPECTED_DIALOG",
      `Unexpected browser ${browserDialog.type} dialog${browserDialog.acknowledgeAlert ? " acknowledged" : " dismissed"}: ${clean(browserDialog.message) || "message unavailable"}. Review it before continuing.`,
    );
    error.unavailableCandidate = browserDialog.candidate;
    throw error;
  };
  page.on("dialog", handleDialog);
  try {
    await page.goto(base + "/send?phone=" + phone, {
      waitUntil: "domcontentloaded",
      timeout: 45000,
    });
    const input = page.locator(composer).first();
    const deadline = Date.now() + 35000;
    while (Date.now() < deadline) {
      await checkBrowserDialog();
      const notice = await handleWhatsAppNotice(page, acknowledgeUnavailable);
      if (notice === true)
        throw webError(
          "WA_NUMBER_UNAVAILABLE",
          "Number is not available on WhatsApp; skipped automatically.",
        );
      if (notice === "starting") {
        await sleep(200);
        continue;
      }
      if (await input.isVisible().catch(() => false)) {
        await checkBrowserDialog();
        return;
      }
      await sleep(200);
    }
    throw Error("WhatsApp chat did not open within 35 seconds.");
  } finally {
    page.off("dialog", handleDialog);
  }
}

// Inspect rendered elements only. Never read session tokens or internal WhatsApp stores.
async function verifyNamedChat(page,phone){
  const header=page.locator('#main header').filter({visible:true})
  const explicit=header.locator('[data-testid="conversation-info-header-chat-title"]').filter({visible:true});
  const title=await explicit.count()===1?explicit:header.locator('span[title],span[dir=auto],div[dir=auto][title]').filter({visible:true}).first()
  await title.waitFor({state:"visible",timeout:8000})
  const name=await title.evaluate(e=>e.title||e.innerText)
  if(!name||/^\+?[0-9 ()-]+$/.test(name))throw Error('No named contact to verify')
  await readProfileNumber(page,title,name,phone)
  if(await (await contactProfile(page)).count())throw Error("Contact profile still open")
  await title.evaluate((e,{phone,name,composer})=>{
    if((e.title||e.innerText)!==name)throw Error('Contact changed during verification')
    const header=e.closest('header'),boxes=[...document.querySelectorAll(composer)].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility==='visible'),box=boxes.length===1?boxes[0]:null
    if(!box)throw Error('No composer')
    const proof={header,box,name,phone}
    window.__scoutProof=proof
    const observer=new MutationObserver(clear)
    function clear(){observer.disconnect();if(window.__scoutProof===proof)delete window.__scoutProof}
    observer.observe(e,{attributes:true,childList:true,subtree:true,characterData:true})
    document.addEventListener('pointerdown',ev=>{if(ev.target.closest('#pane-side,[data-scout-drawer],[aria-label="New chat" i]'))clear()},{capture:true})
  },{phone,name,composer})
}
export async function snapshot(page, phone, resolveName=false) {
  if (new URL(page.url()).origin !== base) throw Error("Wrong browser origin");
  const state = await page.evaluate(
    ({ phone, composer }) => {
      const root = document.querySelector("#main");
      if (!root) return {issue:"Right panel: #main not found"};
      if ([...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].some(e=>e.getClientRects().length)) return {issue:"Right panel: dialog is open"};
      const header = root.querySelector("header");
      const boxes = [...document.querySelectorAll(composer)].filter(
        (el) => el.getClientRects().length && getComputedStyle(el).visibility === "visible",
      );
      if(!header)return {issue:"Waiting for chat header"}
      if(boxes.length!==1)return {issue:"Expected one message box in chat footer, found "+boxes.length}
      const seen=new Set()
      const rows = Array.from(root.querySelectorAll('.message-in,.message-out,[data-id^="true_"],[data-id^="false_"]'))
        .filter(m=>m.getClientRects().length&&!m.closest('footer,header,[data-testid="quoted-message"]')&&!m.parentElement.closest('.message-in,.message-out,[data-id^="true_"],[data-id^="false_"]'))
        .map((m) => {
          const id = (
            m.closest("[data-id]") || m.querySelector("[data-id]")
          )?.getAttribute("data-id");
          if(id&&seen.has(id))return null
          if(id)seen.add(id)
          const inside=m.matches('.message-in,.message-out')?m:m.querySelector('.message-in,.message-out')
          const direction=inside?inside.classList.contains('message-in'):id?.startsWith('false_')
          if(inside&&/^(true|false)_/.test(id)&&direction!==id.startsWith('false_'))throw Error("Chat direction mismatch")
          const parts=[...m.querySelectorAll(".selectable-text,[data-testid=selectable-text],[data-testid=msg-text]")]
            .filter(el=>!el.closest('[data-testid="quoted-message"],[data-testid="quoted-msg"],[aria-hidden=true]'))
          const text=parts.filter(el=>!parts.some(parent=>parent!==el&&parent.contains(el)))
            .map(el=>el.innerText).join(" ").trim()
          const quoted=m.querySelector('[data-testid="quoted-message"],[data-testid="quoted-msg"]')
          return {
            id,
            incoming: direction,
            voice: !!m.querySelector("audio"),
            failed: !!m.querySelector('[data-icon="msg-error"],[data-icon="alert-error"],[aria-label="Failed to send"]'),
            body: text || (quoted ? "" : m.innerText?.trim()) || "",
          };
        }).filter(Boolean)
      // Only the contact title and explicit telephone links are identity evidence.
      // Other header spans can contain dates, status text or unrelated numbers.
      const titleNodes = [...header.querySelectorAll('[data-testid="conversation-info-header-chat-title"]')].filter(e=>e.getClientRects().length);
      const titleNode = titleNodes.length===1 ? titleNodes[0] : titleNodes.length===0 ? header.querySelector('span[title],span[dir="auto"],div[dir=auto][title]') : null;
      const titleText = titleNode?.getAttribute('title') || titleNode?.innerText || '';
      const titles = [titleText].filter(Boolean);
      const numbers = [titleText,...Array.from(header.querySelectorAll('a[href^="tel:"]'),e=>e.getAttribute('href').slice(4))]
        .map(t=>t.normalize('NFKC').replace(/[\p{Cf}]/gu,'').trim())
        .filter(t=>/^\+?[1-9][0-9 ().-]{6,24}$/.test(t))
        .map(t=>t.replace(/\D/g,''))
        .filter(t=>t.length>=7&&t.length<=15);
      const peers = rows
        .map(
          (m) =>
            m.id?.match(
              /^(?:true|false)_(\d+)@(?:c\.us|s\.whatsapp\.net)_/,
            )?.[1],
        )
        .filter(Boolean);
      const proof=window.__scoutProof
      if(!numbers.length&&!peers.length&&proof&&proof.header===header&&proof.box===boxes[0]&&titles.some(t=>t.normalize("NFKC").replace(/[\p{Cf}]/gu,"").replace(/\s+/g," ").trim().toLowerCase()===String(proof.name).normalize("NFKC").replace(/[\p{Cf}]/gu,"").replace(/\s+/g," ").trim().toLowerCase()))numbers.push(proof.phone)
      if(!numbers.length&&!peers.length&&titles[0]&&!rows.some(m=>!m.id||/@(?:g\.us|newsletter|broadcast)/.test(m.id)))return {named:true}
      if (
        rows.some(
          (m) => !m.id || /@(?:g\.us|newsletter|broadcast)/.test(m.id),
        ) ||
        [...numbers, ...peers].some((p) => p !== phone) ||
        ![...numbers, ...peers].includes(phone)
      )
        return {issue: rows.some(m=>!m.id)?"Right panel: message row lacks stable ID":rows.some(m=>/@(?:g\.us|newsletter|broadcast)/.test(m.id))?"Right panel: unsupported conversation type": [...numbers,...peers].some(p=>p!==phone)?"Right panel: recipient number mismatch":"Right panel: no verified recipient evidence"};
      return { rows, draft: boxes[0].innerText.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim(), title: titles[0] || "" };
    },
    { phone, composer },
  );
  if(state?.issue)throw Error(state.issue)
  if(state?.named&&resolveName){
    await verifyNamedChat(page,phone)
    return snapshot(page,phone)
  }
  if (!state||state.named)
    throw Error(
      "Cannot verify the chat number, message IDs or composer. Review manually.",
    );
  return state;
}
export function openingDecision(rows,body){
 const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{Cf}\s]+/gu,' ').trim()
 const wanted=norm(body)
 if(rows.at(-1)?.incoming)return 'reply'
 if(!wanted||rows.some(m=>!m.incoming))return 'skip'
 return 'open'
}
export function matchesBubble(row,text){
 return !!row.id&&!row.failed&&!row.incoming&&!!clean(text)&&clean(row.body)===clean(text)
}
async function prepareDraft(page, phone, prior, text, guard, progress, presence=null) {
  const box = page.locator(composer).filter({visible:true});
  const check = async (draft) => {
    const now = await snapshot(page, phone, true);
    if (
      clean(now.draft) !== draft ||
      now.rows.at(-1)?.body !== prior.rows.at(-1)?.body ||
      now.rows.at(-1)?.id !== prior.rows.at(-1)?.id ||
      now.title !== prior.title
    )
      throw Error("Chat or draft changed. Check manually.");
    guard();
  };
  progress("Verifying recipient and message box")
  await check("");
  const boxPoint = await box.boundingBox().catch(() => null);
  if (boxPoint) {
    const point = { x: boxPoint.x + Math.min(60, Math.max(12, boxPoint.width / 2)), y: boxPoint.y + boxPoint.height / 2 };
    try {
      if (presence) await presence(point, "Moving to message box", { click: true, state: "typing" });
      else await cursor(page, point, "Moving to message box", { click: true, state: "typing" }).catch(() => {});
    } catch {}
  }
  await box.click({timeout:6000}).catch(async()=>{
    await check("")
    await box.focus({timeout:5000})
  })
  await check("")
  progress("Entering message")
  // Re-read controlled editors after rendering. Retry only an empty box.
  for(let i=0;i<2;i++){
    if(i===0){
      try{
        if(!await box.evaluate(e=>e===document.activeElement||e.contains(document.activeElement)))throw Error("Message box lost focus")
        await page.keyboard.insertText(text)
      }
      catch(err){
        const current=await snapshot(page,phone,true)
        if(clean(current.draft)!==clean(text))await check("")
      }
    }
    else {
      progress("Message box stayed empty · retrying text entry")
      await box.focus({timeout:5000})
      await check("")
      if(!await box.evaluate(e=>e===document.activeElement||e.contains(document.activeElement)))throw Error("Message box lost focus")
      await box.fill(text,{timeout:5000})
    }
    await sleep(240)
    const current=await snapshot(page,phone,true)
    if(clean(current.draft)===clean(text))break
    if(clean(current.draft))throw Error("Message box text differs from the prepared message. Review the draft.")
    await check("")
    if(i===1)throw Error("WhatsApp rejected text entry twice. No send attempted.")
  }
  await check(clean(text));
  await sleep(450)
  await check(clean(text))
  progress("Verified message text in WhatsApp box")
  return {box,check}
}
export async function sendVisible(page, phone, prior, text, guard, reserve, progress=()=>{}, presence=null) {
  const {box,check}=await prepareDraft(page,phone,prior,text,guard,progress,presence)
  progress("Waiting for WhatsApp Send button")
  const button = page.locator('#main footer :is(button,[role="button"]):is([aria-label="Send" i],[aria-label="Send message" i],[title="Send" i],[title="Send message" i],[data-testid="send"],:has([data-icon="send"],[data-icon="send-filled"],[data-icon="send-outline"],[data-icon="wds-ic-send-outline"],[data-icon="wds-ic-send"],[data-icon="wds-ic-send-filled"],[data-testid="send"]))').filter({visible:true})
  const deadline=Date.now()+2500
  let ready=null
  // A hidden Electron view may not produce the frames required for trial clicks.
  do {
    guard()
    // Resolve all visible candidates together, without another independent
    // one-second wait between counting controls and binding to the button.
    const candidates=await button.elementHandles()
    if(candidates.length===1&&await candidates[0].evaluate(e=>
      e.isConnected && e.getClientRects().length>0 && !e.matches(':disabled') &&
      !e.closest('[aria-disabled=true],[inert]')).catch(()=>false)){
      ready=candidates[0]
      break
    }
    await Promise.all(candidates.map(handle=>handle.dispose()))
    await sleep(180)
  }while(Date.now()<deadline)
  if(!ready){
    if(await button.count()!==0)throw Error("Send control disabled or ambiguous. Review the draft.")
    progress("Send icon missing · verifying keyboard send")
    await box.focus({timeout:5000})
    await check(clean(text))
    if(!await box.evaluate(e=>(e===document.activeElement||e.contains(document.activeElement))&&!document.querySelector('#main [role=listbox],#main [role=menu]')))throw Error("Cannot confirm composer focus. Review draft.")
  }
  await check(clean(text));
  progress("Sending once and checking the outgoing message")
  if(ready){
    try{
      const point=await ready.evaluate((e,expected)=>{
        const footer=e.closest('#main footer')
        const fields=footer?[...document.querySelectorAll('#main footer [contenteditable=true]:not([aria-hidden=true]), #main [contenteditable=true][role=textbox]:is([aria-label="Type a message" i],[aria-label="Type a message here" i],[data-placeholder="Type a message" i]):not([aria-hidden=true])')].filter(x=>x.getClientRects().length&&getComputedStyle(x).visibility==='visible'):[]
        const normalized=v=>v.replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim()
        if(!e.isConnected||!e.getClientRects().length||e.disabled||e.closest('[aria-disabled=true],[inert]')||
           fields.length!==1||normalized(fields[0].innerText)!==expected||[...document.querySelectorAll('[role=dialog]')].some(d=>d.getClientRects().length))
          throw Error('Send control or draft changed. Review manually.')
        const rect=e.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2
        if(!e.contains(document.elementFromPoint(x,y)))throw Error("Send button is covered. Review the draft.")
        return {x,y}
      },clean(text))

      try {
        if (presence) await presence(point, "Sending verified reply", { click: true, state: "sending" });
        else await cursor(page, point, "Sending verified reply", { click: true, state: "sending" }).catch(() => {});
      } catch {}
      await page.mouse.move(point.x,point.y).catch(()=>{});
      await check(clean(text))
      // Re-resolve after hover. Never click stale screen coordinates.
      if(await button.count()!==1)throw Error("Send button changed. Review draft.")
      guard()
      reserve()
      await button.click({timeout:1800}).catch(()=>progress("Checking whether the click reached WhatsApp"))
    }finally{await ready.dispose()}
  }else { reserve(); await box.press("Enter",{timeout:3000}); }
  const expected = clean(text);
  const waitForOutgoing = async (timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      guard();
      await sleep(Math.min(250, Math.max(0, deadline - Date.now())));
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      let timer;
      const now = await Promise.race([
        snapshot(page, phone).catch(() => null),
        new Promise((resolve) => { timer = setTimeout(() => resolve(null), remaining); }),
      ]).finally(() => clearTimeout(timer));
      if (!now) continue;
      const out = now.rows.find((row) =>
        !row.incoming && !prior.rows.some((old) => old.id === row.id) && expected && matchesBubble(row, expected),
      );
      if (out && !now.draft) return out.id;
    }
    return null;
  };
  const visible = await waitForOutgoing(8000);
  if (visible) return visible;
  // A timed-out Playwright click can leave the exact message in the composer.
  // Recheck recipient, conversation tail and draft, then make one bounded retry
  // while WhatsApp still exposes an enabled Send control. Never retry an
  // ambiguous send or a composer that has cleared.
  const pending = await snapshot(page, phone, true).catch(() => null);
  if (pending && clean(pending.draft) === expected && pending.title === prior.title) {
    await check(expected);
    const stillVisible = await button.count() === 1 && await button.isEnabled().catch(() => false);
    if (stillVisible) {
      progress("Message is still in WhatsApp · retrying the verified Send control once");
      guard();
      await button.click({ timeout: 2500 }).catch(() => {});
      const retried = await waitForOutgoing(8000);
      if (retried) return retried;
    }
  }
  throw Object.assign(Error("Unconfirmed send after 8 seconds; queued for reconciliation."), {code:"WA_SEND_PENDING"});
}
export function webAgent({
  db,
  get,
  write,
  event,
  wa,
  sales = null,
  ops = null,
  findLead = null,
  listContacts = null,
  lookupLead = null,
  model = ai,
  dailyLimit = () => 25,
  followupSettings = () => ({}),
  launch = () =>
    process.env.SD_ENGINE === "electron"
      ? embedded()
      : chromium.launchPersistentContext(resolve("data", "web-session"), {
          channel: "chrome",
          headless: false,
          acceptDownloads: false,
          viewport: null,
        }),
  interval = 2500,
  autoReconnect = true,
  notifyHold = () => {},
}) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS web_log(k TEXT PRIMARY KEY,phone TEXT,at INTEGER,role TEXT,body TEXT)",
  );
  db.exec(
    "create table if not exists inbox_preference(id integer primary key, enabled integer)",
  );
  db.exec(
    "create table if not exists inbox_state(id integer primary key, body text);create table if not exists pending_inbox(phone text primary key, lead integer,msg text,cursor text,at integer)",
  );
  const forget = (p) =>
    db.prepare("delete from pending_inbox where phone=?").run(p);
  db.exec(
    "create table if not exists web_followups(id integer primary key autoincrement,lead integer not null,phone text not null,opening_key text not null unique,opening_message_id text not null,due_at integer not null,status text not null,reason text not null default '')",
  );
  db.exec(
    "create table if not exists web_campaign_runs(id integer primary key autoincrement,created_at integer not null,updated_at integer not null,status text not null,intro integer not null,auto integer not null,message text not null,contacts text not null)",
  );
  db.exec(
    "create table if not exists whatsapp_status(phone text primary key,status text not null,reason text not null default '',at integer not null)",
  );
  db.prepare(
    "insert or ignore into whatsapp_status(phone,status,reason,at) select phone,'Attempt needs review','Opening send attempt recorded. Inspect the chat before repeating.',at from web_log where k like 'first:%' and role='Attempt'",
  ).run();
  db.prepare(
    "insert or ignore into whatsapp_status(phone,status,reason,at) select phone,'Message visible','Opening message rendered in the chat.',at from web_log where k like 'first:%' and role='Opening'",
  ).run();
  db.prepare(
    "update web_campaign_runs set status='stopped',updated_at=? where status='running'",
  ).run(Date.now());
  const memory = customerMemory(db);
  let backgroundError = "";
  const armed = () =>
    !!db.prepare("select enabled from inbox_preference where id=1").get()
      ?.enabled;
  const persist = (b) =>
    db.prepare("insert or replace into inbox_preference values(1,?)").run(+b);
  const checkSetup = () => {
    if (
      !findLead ||
      configured().AI === "Off" ||
      !process.env.BUSINESS_INFO?.trim() ||
      !process.env.HUMAN_CONTACT?.trim()
    )
      throw Error(
        "Configure AI, business details and a human contact in Settings first.",
      );
  };
  const finishedBatch = (s) =>
    !!(
      s?.inbox &&
      s.runId &&
      !s.reviewRequired &&
      s.campaignContacts?.every(
        (t) => t.paused || (s.intro ? t.firstContactSent : t.started),
      )
    );
  const campaign = () =>
    !finishedBatch(session) &&
    session?.list.some((t) => !t.inbound && !t.paused);
  function enable(s) {
    checkSetup();
    if (!s.inbox) {
      s.scan = watcher({ backlog:ownerRules.read().backlog, lookupLead, ops, snapshot, findLead, log, db, wa, sales, cursor: (point, label, options) => showCursor(tab, point, label, options) });
      s.inbox = true;
      for (const j of db.prepare("select * from pending_inbox").all()) {
        try {
          const l = eligible(j.lead, j.phone, true);
          if (
            Date.now() - j.at > 86400000 ||
            db
              .prepare("select 1 from web_log where k=?")
              .get("reply:" + hash(j.phone + ":" + j.msg))
          )
            throw Error("Verify old or uncertain reply");
          s.list.push({
            id: l.id,
            name: l.name,
            phone: l.phone,
            inbound: true,
            started: true,
            dirty: true,
            cursor: j.cursor,
            recover: j.msg,
            status: "Recovering",
          });
        } catch (e) {
          ops?.issue(j.phone + " · " + e.message);
          if(db.prepare("select 1 from web_log where k=?").get("reply:"+hash(j.phone+":"+j.msg)))forget(j.phone)
        }
      }
      s.listening = false;
    }
    persist(true);
    s.wake?.();
  }
  function beginInbox() {
    if (session) {
      if (session.reviewOnly)
        throw Error("Wait for the reply check to finish.");
      if (session.cancel) throw Error("Wait for the current run to stop");
      enable(session);
      return;
    }
    const s = { list: [], intro: false, auto: false };
    enable(s);
    session = lastRun = s;
    run(s).catch((e) => log("Inbox stopped · " + e.message));
  }
  let ctx,
    tab,
    session,
    lastRun,
    preview,
    opening = false;
  const followupApprovals = new Map();
  const ownerRules=policy(db), archive=ledger(db), lessons=learning(db);
  const logs = [];
  let lastSendIssue=null;
  // Live AI presence: cursor position, step timeline and key-moment screenshots.
  const agent = { events: [], shots: [], seq: 0, shotSeq: 0, step: "", stepAt: null, cursor: null };
  const AGENT_EVENT_LIMIT = 40, AGENT_SHOT_LIMIT = 4;
  function agentEvent(kind, label, extra = {}) {
    const item = { id: ++agent.seq, at: Date.now(), kind, label: String(label || "").slice(0, 240), ...extra };
    const last = agent.events.at(-1);
    if (last && last.kind === kind && last.label === item.label && kind === "step" && item.at - last.at < 1200) {
      last.at = item.at;
      return last;
    }
    agent.events.push(item);
    if (agent.events.length > AGENT_EVENT_LIMIT) agent.events.splice(0, agent.events.length - AGENT_EVENT_LIMIT);
    return item;
  }
  function setAgentStep(label) {
    const text = String(label || "").trim();
    if (!text) return;
    agent.step = text.slice(0, 240);
    agent.stepAt = Date.now();
  }
  function storeAgentShot(image, label, at = Date.now(), phone = "") {
    if (!image) return null;
    const bytes = Buffer.from(image);
    if (phone) {
      try { archive.captureShot(phone, bytes, label); }
      catch (error) { agentEvent("error", "Screenshot could not be saved locally · " + error.message, { level: "error" }); }
    }
    const shot = { id: ++agent.shotSeq, at, label: String(label || "AI screenshot").slice(0, 160), image: "data:image/jpeg;base64," + bytes.toString("base64") };
    agent.shots.push(shot);
    if (agent.shots.length > AGENT_SHOT_LIMIT) agent.shots.shift();
    return shot;
  }
  async function captureAgentShot(page, label, phone = "") {
    try {
      if (!page || page.isClosed?.() || new URL(page.url()).origin !== base) return null;
      const image = await page.locator("#main").screenshot({ type: "jpeg", quality: 58, timeout: 7000 });
      const shot = storeAgentShot(image, label, Date.now(), phone);
      if (shot) agentEvent("screenshot", "Screenshot · " + shot.label, { shot: shot.id });
      return shot;
    } catch { return null; }
  }
  async function captureReplyEvidence(page, label, phone = "") {
    if (
      process.env.SD_VISUAL_AI !== "1" ||
      (!process.env.SD_AI_GATEWAY_URL && (!process.env.OPENROUTER_API_KEY || !process.env.SD_VISION_MODEL))
    ) return null;
    const image = await page.locator("#main").screenshot({
      type: "jpeg",
      quality: 58,
      timeout: 8000,
    });
    const shot = storeAgentShot(image, label, Date.now(), phone);
    if (shot) agentEvent("screenshot", "Conversation screenshot sent for AI context", { shot: shot.id });
    return { mime: "image/jpeg", data: image.toString("base64") };
  }
  async function waitForStableChat(page, phone, guard, label) {
    let previous = "", stable = 0;
    for (let attempt = 0; attempt < 18; attempt++) {
      guard();
      const snap = await snapshot(page, phone, false).catch(() => null);
      const ui = await page.evaluate(() => {
        const main = document.querySelector("#main");
        const header = main?.querySelector("header");
        const composerVisible = [...document.querySelectorAll("#main footer [contenteditable=true],#main [contenteditable=true][role=textbox]")].some((el) => el.getClientRects().length && getComputedStyle(el).visibility === "visible");
        const loading = [...(main?.querySelectorAll('[role=progressbar],[aria-busy=true]') || [])].some((el) => el.getClientRects().length);
        return { ready: !!main && !!header?.getClientRects().length && composerVisible, loading };
      }).catch(() => ({ ready: false, loading: true }));
      if (snap && ui.ready && !ui.loading) {
        const signature = JSON.stringify([snap.title, snap.rows.at(-1)?.id || "", snap.rows.at(-1)?.body || "", snap.draft]);
        if (signature === previous) stable++;
        else { previous = signature; stable = 0; }
        if (stable >= 2) return snap;
      } else {
        stable = 0;
        previous = "";
      }
      await sleep(450);
    }
    throw Error((label || "WhatsApp chat") + " did not finish loading. No screenshot decision or message was sent.");
  }
  async function verifyScreenshot(page, phone, snap, guard, label) {
    if (process.env.SD_VISUAL_AI !== "1") return snap;
    const visionReady = !!process.env.SD_AI_GATEWAY_URL || (!!process.env.OPENROUTER_API_KEY && !!process.env.SD_VISION_MODEL);
    if (!visionReady) throw Error("Screenshot context is enabled, but this provider has no vision model configured. No message was sent.");
    let current = snap;
    for (let attempt = 0; attempt < 3; attempt++) {
      guard();
      const plan = await visualPlan(page, {
        planner: (task, input, options) => model(task, input, options),
        context: {
          verifiedRecipient: current.title,
          recentTranscript: current.rows.slice(-12).map((row) => ({ direction: row.incoming ? "customer" : "business", body: String(row.body || "[Attachment]").slice(0, 500) })),
          composerExpectedEmpty: !current.draft,
        },
        onScreenshot: (image) => {
          const shot = storeAgentShot(image, label + " · AI visual check", Date.now(), phone);
          if (shot) agentEvent("screenshot", "Screenshot sent for AI visual reading · " + label, { shot: shot.id });
        },
      });
      if (!plan) throw Error("AI could not read a complete WhatsApp screenshot. No message was sent; review this chat.");
      const comparison = compareVisionWithDom(plan, current, { draft: current.draft, expectedIdentity: current.title });
      agentEvent("observe", "Screenshot analysis · " + (comparison.agree && comparison.action === "READ" ? "chat ready" : comparison.action === "WAIT" ? "waiting for chat" : "review required"), { conflicts: comparison.conflicts });
      if (comparison.agree && comparison.action === "READ") return current;
      if (!comparison.agree || comparison.action !== "WAIT")
        throw Error("AI screenshot reading and verified WhatsApp evidence disagree. No message was sent; review this chat.");
      await sleep(1100);
      guard();
      const refreshed = await waitForStableChat(page, phone, guard, label);
      if (refreshed.title !== current.title || refreshed.rows.at(-1)?.id !== current.rows.at(-1)?.id || refreshed.rows.at(-1)?.body !== current.rows.at(-1)?.body)
        throw Error("The conversation changed during screenshot review. No message was sent; it will be checked again.");
      current = refreshed;
    }
    throw Error("WhatsApp did not settle after screenshot review. No message was sent.");
  }
  async function showCursor(page, point, label, opts = {}) {
    const p = { x: Math.round(Number(point?.x) || 0), y: Math.round(Number(point?.y) || 0) };
    agent.cursor = { ...p, label: String(label || "").slice(0, 120), at: Date.now() };
    agentEvent(opts.click ? "click" : "cursor", String(label || "Inspecting"), p);
    setAgentStep(String(label || ""));
    // Keep the physical browser pointer and visible in-page indicator in sync.
    try { await page.mouse.move(p.x, p.y, { steps: 8 }); } catch {}
    try { await cursor(page, p, label, opts); } catch {}
    return p;
  }
  async function showMessageCursor(page, id, label, state = "reading") {
    if (!id) return null;
    const point = await page.evaluate((messageId) => {
      const node = [...document.querySelectorAll("#main .message-in, #main .message-out, #main [data-id]")]
        .find((el) => el.getAttribute("data-id") === messageId || el.closest("[data-id]")?.getAttribute("data-id") === messageId);
      if (!node || !node.getClientRects().length) return null;
      const rect = node.getBoundingClientRect();
      return { x: rect.left + Math.min(rect.width / 2, 80), y: rect.top + rect.height / 2,
        highlight: { x: rect.left, y: rect.top, width: rect.width, height: rect.height } };
    }, String(id)).catch(() => null);
    if (!point) return null;
    return showCursor(page, point, label, { state, highlight: point.highlight });
  }
  function agentSnapshot() {
    const latest = agent.shots.at(-1) || null;
    const running = !!session && !session.cancel;
    return {
      working: running,
      mode: running ? (session.campaign ? "campaign" : session.inbox ? "inbox" : "campaign") : "idle",
      step: agent.step || (running ? session?.list?.find((t) => !t.paused)?.status || "" : "Agent idle"),
      stepAt: agent.stepAt,
      cursor: agent.cursor,
      events: agent.events.slice(-24).reverse(),
      shotsTaken: agent.shotSeq,
      shotId: latest?.id || 0,
      shotAt: latest?.at || null,
      shotLabel: latest?.label || "",
      vision: process.env.SD_VISUAL_AI === "1" && (!!process.env.SD_AI_GATEWAY_URL || (!!process.env.OPENROUTER_API_KEY && !!process.env.SD_VISION_MODEL)),
    };
  }
  function log(t) {
    logs.unshift(t);
    logs.length = Math.min(30, logs.length);
    setAgentStep(t);
    agentEvent("step", t);
  }
  function record(key, p, role, body) {
    return db
      .prepare("insert or ignore into web_log values(?,?,?,?,?)")
      .run(key, p, Date.now(), role, body).changes;
  }
  const history = (p) =>
    db
      .prepare(
        "select at,role,body from web_log where phone=? order by rowid desc limit 30",
      )
      .all(p)
      .reverse();
  const setWhatsAppStatus = (phone, status, reason = "") =>
    db
      .prepare(
        "insert into whatsapp_status(phone,status,reason,at) values(?,?,?,?) on conflict(phone) do update set status=excluded.status,reason=excluded.reason,at=excluded.at",
      )
      .run(phone, status, reason, Date.now());
  const getWhatsAppStatus = (phone) =>
    db
      .prepare(
        "select phone,status,reason,at from whatsapp_status where phone=?",
      )
      .get(phone) || null;
  const firstContacted = (p) =>
    !!db.prepare("select 1 from web_log where k=?").get("first:" + p);
  const firstContactedPhones = () =>
    db
      .prepare("select distinct phone from web_log where k like 'first:%'")
      .all()
      .map((row) => row.phone);
  const campaignContacts = (run) =>
    (
      run.campaignContacts || run.list.filter((contact) => !contact.inbound)
    ).map((contact) => ({
      id: contact.id,
      name: contact.name,
      phone: contact.phone,
      body: contact.body || "",
      status: contact.status || "Queued",
      reason: contact.reason || "",
      firstContactSent: !!contact.firstContactSent,
      started: !!contact.started,
      paused: !!contact.paused,
    }));
  const saveCampaign = (run, status = "running") => {
    if (!run?.runId) return;
    const changes = campaignContacts(run);
    const prior = db
      .prepare("select contacts from web_campaign_runs where id=?")
      .get(run.runId);
    const updated = new Map(changes.map((c) => [c.phone, c]));
    const queue = prior
      ? JSON.parse(prior.contacts).map((c) => updated.get(c.phone) || c)
      : changes;
    if (finishedBatch(run) && status === "running") status = "completed";
    if (status === "completed" && run.intro && queue.some(unattempted))
      status = "stopped";
    db.prepare(
      "update web_campaign_runs set updated_at=?,status=?,intro=?,auto=?,message=?,contacts=? where id=?",
    ).run(
      Date.now(),
      status,
      Number(!!run.intro),
      Number(!!run.auto),
      run.text || "",
      JSON.stringify(queue),
      run.runId,
    );
    run.campaignStatus = status;
  };
  const createCampaign = (run) => {
    const now = Date.now(),
      result = db
        .prepare(
          "insert into web_campaign_runs(created_at,updated_at,status,intro,auto,message,contacts) values(?,?, 'running',?,?,?,?)",
        )
        .run(
          now,
          now,
          Number(!!run.intro),
          Number(!!run.auto),
          run.text || "",
          JSON.stringify(campaignContacts(run)),
        );
    run.runId = Number(result.lastInsertRowid);
    run.campaignStatus = "running";
  };
  const unattempted = (c) =>
    (!requireCheck || verified(c.phone)) &&
    c.status !== "Skipped" &&
    !c.firstContactSent &&
    !firstContacted(c.phone) &&
    !["Not on WhatsApp"].includes(
      getWhatsAppStatus(c.phone)?.status,
    );
  function stoppedRuns() {
    const runs = db
      .prepare(
        "select * from web_campaign_runs where status='stopped' and intro=1 order by updated_at desc,id desc",
      )
      .all();
    const result = [];
    for (const run of runs) {
      const contacts = JSON.parse(run.contacts);
      const remaining = contacts.filter((c) => {
        if (!unattempted(c)) return false;
        try {
          const l = eligible(c.id, c.phone);
          return (
            ["New", "Drafted"].includes(l.stage) &&
            !db
              .prepare(
                "select 1 from web_log where phone=? and role in ('AI','Customer','Opening')",
              )
              .get(c.phone)
          );
        } catch {
          return false;
        }
      });
      if (remaining.length) result.push({ ...run, contacts, remaining });
    }
    return result;
  }
  function resumeDetails(r) {
    return {
      id: r.id,
      total: r.contacts.length,
      left: r.remaining.length,
      next: r.contacts.indexOf(r.remaining[0]) + 1,
      name: r.remaining[0].name,
      at: r.updated_at,
    };
  }
  function parkCampaign(s) {
    saveCampaign(s, "stopped");
    const id = s.runId;
    for (const t of s.campaignContacts) {
      if (s.inbox && t.firstContactSent && !t.paused) {
        t.inbound = true;
        continue;
      }
      if (!t.paused) {
        t.paused = true;
        t.status = "Stopped";
        t.reason = "Saved for later";
      }
    }
    s.list = s.list.filter((t) => t.inbound);
    s.runId = null;
    s.campaignContacts = [];
    s.pauseRequested = false;
    s.auto = false;
    s.intro = false;
    preview = null;
    log("Campaign #" + id + " paused · progress saved");
    event(null, "Campaign #" + id + " paused");
  }
  const hydrateLastRun = () => {
    const run = db
      .prepare(
        "select id,created_at,updated_at,status,intro,auto,message,contacts from web_campaign_runs order by id desc limit 1",
      )
      .get();
    if (!run) return null;
    const list = JSON.parse(run.contacts).map((contact) => {
      const attempt = db
        .prepare("select role from web_log where k=?")
        .get("first:" + contact.phone);
      const waStatus = getWhatsAppStatus(contact.phone);
      if (attempt?.role === "Opening")
        return {
          ...contact,
          status: "Message visible in chat · awaiting delivery",
          firstContactSent: true,
          started: true,
          paused: true,
        };
      if (attempt)
        return {
          ...contact,
          status:
            waStatus?.status === "Not on WhatsApp"
              ? "Skipped · Not on WhatsApp"
              : "Attempt needs review",
          reason:
            waStatus?.reason ||
            "Send attempt recorded. Inspect the chat; it will not be retried.",
          firstContactSent: false,
          started: false,
          paused: true,
        };
      return {
        ...contact,
        status:
          contact.status === "Skipped"
            ? "Skipped"
            : run.status === "stopped"
              ? "Stopped"
              : contact.status || "Queued",
        firstContactSent: false,
        paused: true,
      };
    });
    return {
      runId: run.id,
      createdAt: run.created_at,
      updatedAt: run.updated_at,
      campaignStatus: run.status,
      intro: !!run.intro,
      auto: !!run.auto,
      text: run.message,
      list,
      campaignContacts: list,
    };
  };
  lastRun = hydrateLastRun();
  const cancelFollowup = (phone, reason) =>
    db
      .prepare(
        "update web_followups set status='cancelled',reason=? where phone=? and status='scheduled'",
      )
      .run(reason, phone);
  const scheduleFollowup = (lead, openingKey, openingMessageId) => {
    const config = followupSettings();
    if (!config.whatsappFollowupEnabled) return;
    const delay = Number(config.whatsappFollowupDelayHours);
    if (!Number.isInteger(delay) || delay < 1 || delay > 720)
      throw Error("Follow-up delay must be 1–720 hours.");
    db.prepare(
      "insert or ignore into web_followups(lead,phone,opening_key,opening_message_id,due_at,status) values(?,?,?,?,?,'scheduled')",
    ).run(
      lead.id,
      lead.phone,
      openingKey,
      openingMessageId,
      Date.now() + delay * 60 * 60 * 1000,
    );
  };
  const scheduledFollowups = () => {
    if (!followupSettings().whatsappFollowupEnabled) return [];
    return db
      .prepare(
        "select id,lead,phone,due_at,status from web_followups where status='scheduled' order by due_at limit 100",
      )
      .all()
      .map((row) => {
        let lead;
        try {
          lead = eligibleFollowup(row);
          if (lead.deletedAt) throw Error("Lead is no longer available.");
        } catch (error) {
          cancelFollowup(row.phone, error.message);
          log("Follow-up canceled · " + error.message);
          event(
            row.lead,
            (lead?.name || "Contact") +
              " · Follow-up canceled · " +
              error.message,
          );
          return null;
        }
        return {
          id: row.id,
          lead: row.lead,
          name: lead.name,
          phone: row.phone,
          dueAt: row.due_at,
          due: row.due_at <= Date.now(),
        };
      })
      .filter(Boolean);
  };
  const findScheduledFollowup = (id) =>
    db
      .prepare(
        "select id,lead,phone,opening_key,opening_message_id,due_at,status from web_followups where id=? and status='scheduled'",
      )
      .get(Number(id));
  const verifyNoReply = async (item) => {
    const snap = await waitForStableChat(tab, item.phone, () => {
      if (session || opening || !tab || tab.isClosed()) throw Error("WhatsApp changed during follow-up review.");
    }, item.name);
    const openingIndex = snap.rows.findIndex(
      (message) => message.id === item.opening_message_id,
    );
    if (openingIndex < 0) {
      cancelFollowup(item.phone, "Opening message is no longer visible.");
      throw Error("Opening message is no longer visible. Follow-up canceled.");
    }
    if (snap.rows.slice(openingIndex + 1).length) {
      const replied = snap.rows
        .slice(openingIndex + 1)
        .some((message) => message.incoming);
      cancelFollowup(
        item.phone,
        replied ? "Customer replied." : "New chat activity detected.",
      );
      throw Error(
        replied
          ? "Customer replied. Follow-up canceled."
          : "New chat activity detected. Follow-up canceled.",
      );
    }
    archive.capture(item.phone,snap.rows)
    if (snap.draft) throw Error("Existing draft. No text overwritten.");
    return snap;
  };
  const reviewFollowup = async (id) => {
    if (session || opening)
      throw Error("Stop the active WhatsApp run before reviewing a follow-up.");
    const config = followupSettings();
    if (!config.whatsappFollowupEnabled)
      throw Error("Campaign follow-ups are disabled in Settings.");
    const item = findScheduledFollowup(id);
    if (!item) throw Error("This follow-up is no longer scheduled.");
    if (item.due_at > Date.now()) throw Error("This follow-up is not due yet.");
    const lead = eligibleFollowup(item);
    if (!(await ready())) await open();
    if (!(await ready()))
      throw Error("Connect WhatsApp Web and finish QR login first.");
    await openContact(tab, item.phone);
    let prior = await verifyNoReply(item);
    prior = await verifyScreenshot(tab, item.phone, prior, () => {
      if (session || opening) throw Error("WhatsApp run became active.");
      eligible(lead.id, item.phone);
    }, lead.name);
    const image = await captureReplyEvidence(tab, lead.name + " · follow-up review context", item.phone);
    let body;
    if (config.whatsappFollowupSource === "template") {
      body = String(config.whatsappFollowupMessage || "");
      if (/\{(?:name|city)\}/i.test(body))
        throw Error(
          "Follow-up copy must use a consistent company voice without name or city placeholders.",
        );
    } else {
      const draft = await model(
        "Write one brief, polite WhatsApp follow-up in a consistent company team voice. Use the customer's language and the approved business facts. Do not address the customer by name or city, invent prices, claim a response, pressure the customer, or include opt-out or human-handoff boilerplate. Return JSON with one body string, maximum 1500 characters.",
        {
          business: process.env.BUSINESS_NAME,
          facts: process.env.BUSINESS_INFO,
        ...lessons.context(item.phone,""),
          approvedTrainingDocuments: sales?.trainingDocuments?.() || [],
          privateCustomerNotes: memory.list(item.phone),
          offer: process.env.OFFER,
          openingMessage:
            history(item.phone).find((message) => message.role === "Opening")
              ?.body || "",
        },
        image ? { image, model: process.env.SD_VISION_MODEL, requireImage: true } : undefined,
      );
      body = typeof draft.body === "string" ? draft.body : "";
    }
    body = clean(body);
    if (!body || body.length > 1500)
      throw Error("Follow-up text must contain 1–1500 characters.");
    const token = randomUUID();
    followupApprovals.set(token, {
      id: item.id,
      phone: item.phone,
      body,
      expires: Date.now() + 90000,
    });
    return {
      token,
      id: item.id,
      name: lead.name,
      phone: item.phone,
      body,
      expires: Date.now() + 90000,
    };
  };
  const sendFollowup = async (token) => {
    if (session || opening)
      throw Error("Stop the active WhatsApp run before sending a follow-up.");
    const approval = followupApprovals.get(token);
    followupApprovals.delete(token);
    if (!approval || approval.expires < Date.now())
      throw Error("Review the follow-up again before sending.");
    const item = findScheduledFollowup(approval.id);
    if (!item || item.phone !== approval.phone)
      throw Error("This follow-up is no longer scheduled.");
    if (!followupSettings().whatsappFollowupEnabled || item.due_at > Date.now())
      throw Error("Follow-up settings or eligibility changed. Review again.");
    const lead = eligibleFollowup(item);
    if (!(await ready())) await open();
    if (!(await ready()))
      throw Error("Connect WhatsApp Web and finish QR login first.");
    await openContact(tab, item.phone);
    let prior = await verifyNoReply(item);
    prior = await verifyScreenshot(tab, item.phone, prior, () => {
      if (session || opening) throw Error("WhatsApp run became active.");
      eligible(item.lead, item.phone);
    }, lead.name);
    const key = "followup:" + item.opening_key;
    if (db.prepare("select k from web_log where k=?").get(key))
      throw Error("Previously attempted. No repeat sent.");
    try {
      const messageId = await sendVisible(
        tab,
        item.phone,
        prior,
        approval.body,
        () => {
          if (session) throw Error("WhatsApp run became active.");
          return eligible(item.lead, item.phone);
        },
        () => {
          if (!record(key, item.phone, "Attempt", approval.body))
            throw Error("Duplicate prevented");
        },
      );
      db.prepare("update web_log set role='Follow-up' where k=?").run(key);
      db.prepare(
        "update web_followups set status='sent',reason='' where id=? and status='scheduled'",
      ).run(item.id);
      event(item.lead, lead.name + " · Reviewed follow-up sent");
      log(lead.name + " · Reviewed follow-up visible in chat");
      return { sent: true };
    } catch (error) {
      if (db.prepare("select k from web_log where k=?").get(key))
        db.prepare(
          "update web_followups set status='uncertain',reason='Send attempted; verify the chat before any manual action.' where id=? and status='scheduled'",
        ).run(item.id);
      throw error;
    }
  };
  const sendReviewedDocument = async (leadId, name, mime, data) => {
    const run = session;
    const lead = eligible(leadId, get(leadId).phone);
    if (
      ![
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ].includes(mime)
    )
      throw Error("Only PDF or DOCX documents can be sent.");
    const safeName = String(name || "")
      .replace(/[^\w.-]+/g, "_")
      .slice(0, 180);
    if (!safeName) throw Error("Choose a document.");
    const buffer = Buffer.from(String(data || ""), "base64");
    if (!buffer.length || buffer.length > 4 * 1024 * 1024)
      throw Error("Document must contain 1–4 MB.");
    if (!(await ready())) await open();
    if (!(await ready()))
      throw Error("Connect WhatsApp Web and finish QR login first.");
    await openContact(tab, lead.phone);
    const prior = await snapshot(tab, lead.phone);
    if (prior.draft)
      throw Error("Clear the existing draft before attaching a document");
    if (
      db
        .prepare("select 1 from web_log where k=?")
        .get(
          "document:" +
            lead.phone +
            ":" +
            hash(safeName + ":" + buffer.toString("base64")),
        )
    )
      throw Error("Document already attempted. Check the chat.");
    const attach = tab
      .locator(
        '[title="Attach"],[aria-label*="Attach"],[data-icon="plus"],[data-icon="clip"]',
      )
      .first();
    if ((await attach.count()) !== 1)
      throw Error("WhatsApp document attachment control unavailable.");
    await attach.click({ timeout: 4000 });
    const item = tab
      .getByText(/^Document$/i)
      .filter({ visible: true })
      .first();
    await item.waitFor({ timeout: 4500 });
    const [chooser] = await Promise.all([
      tab.waitForEvent("filechooser", { timeout: 5000 }),
      item.click({ timeout: 4000 }),
    ]);
    await chooser.setFiles({ name: safeName, mimeType: mime, buffer });
    const filename = tab
      .getByText(safeName, { exact: true })
      .filter({ visible: true })
      .last();
    await filename.waitFor({ timeout: 10000 });
    const preview = filename.locator(
      'xpath=ancestor::*[.//*[@aria-label="Send" or @data-icon="send" or @data-icon="wds-ic-send-filled"]][1]',
    );
    const sendButton = preview
      .locator(
        '[aria-label="Send"],[data-icon="send"],[data-icon="wds-ic-send-filled"]',
      )
      .filter({ visible: true })
      .first();
    if (
      !(await filename.evaluate(
        (el) => !el.closest(".message-in,.message-out"),
      )) ||
      (await sendButton.evaluate((el) => !!el.closest("footer"), undefined, {
        timeout: 4000,
      }))
    )
      throw Error("Cannot verify file preview");
    await sendButton.click({ trial: true, timeout: 4000 });
    if (run?.cancel || get(leadId).phone !== lead.phone)
      throw Error("Send cancelled");
    eligible(leadId, lead.phone);
    const key =
      "document:" +
      lead.phone +
      ":" +
      hash(safeName + ":" + buffer.toString("base64"));
    if (!record(key, lead.phone, "Attempt", "Document: " + safeName))
      throw Error("Duplicate document prevented.");
    await sendButton.click({ timeout: 4000 });
    for (let i = 0; i < 120; i++) {
      await sleep(250);
      const now = await snapshot(tab, lead.phone).catch(() => null);
      if (
        now &&
        now.rows.some(
          (row) =>
            !row.incoming &&
            row.body.includes(safeName) &&
            !prior.rows.some((p) => p.id === row.id),
        )
      ) {
        db.prepare("update web_log set role='Document' where k=?").run(key);
        setWhatsAppStatus(
          lead.phone,
          "Document visible",
          "Reviewed document rendered in chat.",
        );
        if (["New", "Drafted"].includes(get(leadId).stage))
          write({ ...get(leadId), stage: "Contacted" });
        event(lead.id, lead.name + " · Reviewed document visible in WhatsApp");
        return { sent: true };
      }
    }
    throw Error(
      "Unconfirmed document send. Inspect the chat before taking further action.",
    );
  };
  let modelHealth = null;
  async function suggest(conversation, phone = "", image = null) {
    const start = Date.now();
    try {
      const result = await validatedReply(conversation, phone, image);
      modelHealth = {
        at: Date.now(),
        ms: Date.now() - start,
        ok: true,
        probe: !phone,
      };
      return result;
    } catch (err) {
      const why = String(err.message);
      const detail = /401|403/.test(why)
        ? "Provider rejected access. Update the key in Settings."
        : /429/.test(why)
          ? "Provider rate limit reached. Wait before retesting."
          : /402/.test(why)
            ? "Provider quota exhausted. Check the account."
            : /timeout|timed out|fetch failed/i.test(why)
              ? "Provider unavailable. Check internet or local model connectivity."
              : /json|empty|no text/i.test(why)
                ? "The model returned an unusable reply. Test the WhatsApp prompt again."
                : why.slice(0, 280) || "AI call failed. Check provider and business setup.";
      modelHealth = {
        at: Date.now(),
        ms: Date.now() - start,
        ok: false,
        probe: !phone,
        detail,
      };
      throw err;
    }
  }
  async function validatedReply(conversation, phone = "", image = null) {
    const latestCustomer =
      [...conversation].reverse().find((m) => m.role === "Customer")?.body ||
      conversation.at(-1)?.body ||
      "";
    const intentSummary = classifyIntentText(latestCustomer);
    const result = await model(
      salesTrainingPrompt(process.env.BUSINESS_NAME || "the business") +
        " " +
        ownerPrompt(ownerRules.read()),
      {
        facts: process.env.BUSINESS_INFO,
        detectedLanguage: detectedLanguageLabel(latestCustomer),
        detectedIntents: intentSummary.intents,
        sensitiveRequest: intentSummary.sensitive,
        ...lessons.context(phone, conversation.at(-1)?.body || ""),
        approvedTrainingDocuments:
          sales?.trainingDocuments?.(conversation.at(-1)?.body) || [],
        privateCustomerNotes: phone ? memory.list(phone) : [],
        business: process.env.BUSINESS_NAME,
        offer: process.env.OFFER,
        conversation: conversation.map((m) => ({
          role: m.role,
          body: m.body,
        })),
      },
      image
        ? { image, model: process.env.SD_VISION_MODEL, requireImage: true }
        : undefined,
    );

    if (!result || typeof result !== "object" || Array.isArray(result))
      throw Error("AI returned invalid JSON");
    if (!result.body && typeof result.reply === "string")
      result.body = result.reply;
    if (result.handoff === undefined && result.handOff !== undefined)
      result.handoff = result.handOff;
    if (result.handoff === undefined)
      result.handoff = !(typeof result.body === "string" && result.body.trim());
    if (result.readyToBuy === undefined) result.readyToBuy = false;
    if (result.optOut === undefined) result.optOut = false;
    for (const k of ["readyToBuy", "handoff", "optOut"]) {
      if (
        typeof result[k] === "string" &&
        /^(true|false)$/i.test(result[k].trim())
      )
        result[k] = result[k].trim().toLowerCase() === "true";
      if (result[k] !== undefined && typeof result[k] !== "boolean")
        throw Error("AI returned invalid JSON for " + k);
    }
    if (
      typeof result.handoff !== "boolean" ||
      (!result.handoff &&
        !result.optOut &&
        !result.readyToBuy &&
        (!result.body ||
          typeof result.body !== "string" ||
          !result.body.trim()))
    )
      throw Error("AI returned invalid JSON for a reply");
    return result;
  }
  function dailyStatus() {
    const now = new Date(),
      start = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
      ).getTime(),
      used = Number(
        db
          .prepare(
            "select count(*) as count from web_log where k like 'first:%' and at>=?",
          )
          .get(start).count,
      ),
      limit = Math.max(1, Math.min(30, Number(dailyLimit()) || 25));
    return { used, limit, remaining: Math.max(0, limit - used) };
  }
  const eligible = (id, phone, inbound = false) => {
    const l = get(id);
    if (
      l.deletedAt || sales?.held(l.id) ||
      l.phone !== phone ||
      (!inbound && !l.waOK) ||
      l.sample ||
      (inbound
        ? ["Blocked", "Lost"]
        : ["Blocked", "Converted", "Lost", "Booked"]
      ).includes(l.stage) ||
      wa.blocked(phone) ||
      !/^\d{7,15}$/.test(phone)
    )
      throw Error("Permission missing or contact changed");
    return l;
  };
  const eligibleFollowup = (item) => {
    try {
      const lead = eligible(item.lead, item.phone);
      if (lead.deletedAt) throw Error("Lead is no longer available.");
      return lead;
    } catch (error) {
      cancelFollowup(item.phone, error.message);
      throw error;
    }
  };
  const ready = async () =>
    !!tab &&
    !tab.isClosed() &&
    new URL(tab.url()).origin === base &&
    (await tab
      .locator('#pane-side, [data-testid="chat-list"]')
      .first()
      .isVisible()
      .catch(() => false));
  async function stop() {
    const active = session;
    if (active) {
      const alreadyStopping = active.cancel;
      active.cancel = true;
      active.wake?.();
      active.reviewWake?.();
      active.reviewWake = null;
      active.reviewRequired = null;
      if (!alreadyStopping)
        log("Stop requested. Check any pending message before restarting.");
    }
    preview = null;
    if (active && tab && !tab.isClosed()) {
      const current = tab;
      tab = null;
      await current.close();
    }
  }
  let browserLoadError = "";
  let lastChange = null,
    watching = false;
  async function open() {
    if (opening || session) throw Error("Browser is busy");
    opening = true;
    try {
      if (!ctx) {
        ctx = await launch();
        ctx.on("close", () => {
          stop().catch((error) =>
            log("Stop cleanup failed · " + error.message),
          );
          tab = null;
          ctx = null;
          log("Browser closed");
        });
      }
      if (!tab || tab.isClosed()) {
        tab = ctx.pages()[0] || (await ctx.newPage());
        watching = false;
        try {
          await observe(tab, () => {
            lastChange = Date.now();
            if (session?.inbox) session.wake?.();
          });
          watching = true;
        } catch {
          log("Periodic monitoring only");
        }
        tab.on("crash", () => tab?.close().catch(() => {}));
      }
      // A failed initial navigation leaves a live but blank tab. Retry it on open.
      const blank = async () => {
        if (new URL(tab.url()).origin !== base) return true;
        return await tab.evaluate(() => !document.body || (!document.body.innerText.trim() && !document.querySelector('canvas, img, svg, [role="progressbar"]'))).catch(() => true);
      };
      if (await blank()) {
        browserLoadError = "";
        try {
          await tab.goto(base + "/", {waitUntil:"domcontentloaded",timeout:60000});
          await tab.waitForFunction(() => document.body && (document.body.innerText.trim().length > 0 || !!document.querySelector('canvas,img,svg,[role="progressbar"]')), undefined, {timeout:30000}).catch(() => {});
          if (await blank()) throw Error("WhatsApp returned a blank page. Use Reopen WhatsApp to retry.");
        } catch (e) {
          browserLoadError = "WhatsApp loading failed · " + e.message.split("\n")[0];
          log(browserLoadError);
          throw Error(browserLoadError);
        }
      }
      browserLoadError = "";
      if(logs[0]==="Browser closed")log("WhatsApp panel reopened")
      await ctx.focusWindow?.();
      if (!ctx?.docked) await tab.bringToFront();
      return {};
    } finally {
      opening = false;
    }
  }
  function guard(s, t) {
    if (s.cancel || t.paused || session !== s) throw Error("Stopped");
    if (t.inbound) {
      if (!s.inbox && !s.reviewOnly) throw Error("Stopped");
      checkSetup();
    }
    const l = eligible(t.id, t.phone, t.inbound);
    if (l.name !== t.name) throw Error("Name changed");
    return l;
  }
  async function tick(s, t) {
    const p = t.phone,
      l = guard(s, t),
      page = tab;
    if (!t.started) t.status = "Opening chat";
    setAgentStep((t.started ? "Reading " : "Opening chat · ") + l.name);
    if (!t.started && s.intro && dailyStatus().remaining < 1)
      throw Error("Daily WhatsApp first-contact limit reached.");
    if (
      !t.started &&
      s.intro &&
      !t.inbound &&
      (prior(p) || (requireCheck && !verified(p)))
    )
      throw Error("Confirm opt-in evidence or review existing activity");
    if(s.drawerOwner && s.drawerOwner!==p){await finishContactDrawer(page);s.drawerOwner=null;s.current=null;}
    if (s.current !== p || (!t.started&&s.intro&&!t.inbound&&t.addFirst&&!t.contactCreated)) {
      if (
        await page
          .locator(composer)
          .evaluateAll((els) => els.some((e) => e.innerText.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim()))
      )
        throw Error("Draft present. Clear it manually before switching chats.");
      if (!t.started && s.intro && !t.inbound && t.addFirst && !t.contactCreated) {
        try {
          const contactResult = await addContact(page,l,step=>{guard(s,t);t.status=step;log("["+contactEngine+"] "+t.name+" · "+step)})
          t.contactCreated=true
          s.drawerOwner=t.phone
          t.existingContact=contactResult.status==='existing'
        } catch(e){
          if(e.code==="WA_NUMBER_UNAVAILABLE"){
            await page.goto(base,{waitUntil:"domcontentloaded",timeout:30000}).catch(()=>{})
            throw e
          }
          throw e
        }
        guard(s,t)
        t.status="Checking saved chat and recipient number"
        await contactViaUI(page,p,l.name,true,async()=>{
          try{
            guard(s,t)
            // A saved contact may render only its display name in the chat
            // header. Let snapshot verify the number through WhatsApp's
            // visible Contact info panel before we continue.
            const opened=await snapshot(page,p,true)
            log(t.name+" · Verified recipient before reading messages")
            return !!opened
          }
          catch(e){
            const detail=e.message.split("\n")[0]
            if(t.verifyIssue!==detail)log(t.name+" · Chat verification · "+detail)
            if(/mismatch|conflicting numbers/i.test(detail))throw e
            t.verifyIssue=detail
            return false
          }
        }).catch(e=>{throw Error(t.verifyIssue? t.verifyIssue+" · "+e.message:e.message)})
        log(t.name+" · Contact opened through WhatsApp controls")
      } else await openContact(page, p, s.acknowledgeUnavailable);
      await sleep(500);
      s.current = p;
    }
    let snap;
    t.status="Reading verified conversation";
    snap = await waitForStableChat(page, p, () => guard(s, t), t.name);
    await captureAgentShot(page, t.name + " · loaded chat", p);
    for (let attempt = 0; attempt < 3; attempt++) {
      guard(s, t);
      try {
        snap = await snapshot(page, p, attempt===0 && (!t.contactCreated || !!t.readRetries));
        if (!t.cursor || snap.rows.some((m) => m.id === t.cursor)) break;
      } catch (err) {
        if (attempt === 2 || /mismatch|conflicting numbers|Wrong browser origin/i.test(err.message)) throw err;
        log(t.name+" · Chat verification retry "+(attempt+1)+" · "+err.message.split("\n")[0]);
        if(attempt===0){
          const plan=await visualPlan(page,{onScreenshot:(image)=>{const shot=storeAgentShot(image,t.name+" · visual check",Date.now(),p);if(shot)agentEvent("screenshot","Visual check screenshot · "+t.name,{shot:shot.id});}}).catch(()=>null);
          if(plan){log(t.name+" · Visual observation · "+plan.action+" · "+plan.latest);agentEvent("observe","Visual check · "+plan.action+" · "+plan.latest+(plan.summary?" · "+plan.summary:""));guard(s,t);if(plan.action==='WAIT')await sleep(1000);}
        }
      }
      await sleep(750);
    }
    if(!snap || (t.cursor && !snap.rows.some(m=>m.id===t.cursor)))throw Error("Chat history cursor not verified. Review before sending.");
    s.lastCheck = Date.now();
    guard(s, t);
    if(snap.rows.length)archive.capture(p,snap.rows)
    if(t.contactCreated&&!t.started&&!snap.rows.length){
      t.status="Checking newly opened chat"
      await sleep(600)
      guard(s,t)
      snap=await snapshot(page,p,false)
    }
    if(!t.pending&&(t.sweep||!t.started||snap.rows.at(-1)?.incoming)){
      t.status="Reading conversation · verifying newest message"
      const headerPoint=await page.locator('#main header').boundingBox().catch(()=>null);
      if(headerPoint)await showCursor(page,{x:headerPoint.x+10,y:headerPoint.y+10},"Opening verified conversation",{state:"reading"});
      snap=await readThread(page,p,snapshot,()=>guard(s,t))
      const latestIncoming=snap.rows.filter((m)=>m.incoming).at(-1);
      if(latestIncoming)await showMessageCursor(page,latestIncoming.id,"Reading customer message","reading");
      if(t.existingContact&&!snap.rows.length){
        await sleep(1300)
        snap=await readThread(page,p,snapshot,()=>guard(s,t))
      }
    }
    const rules=ownerRules.read()
    if(rules.voice && (s.auto||s.inbox) && !snap.draft){
      for(const m of pendingTail(snap.rows).messages.filter(m=>m.voice)){
        guard(s,t)
        m.originalBody=m.body
        m.body=await transcribe(page,m.id,rules)
        guard(s,t)
      }
    }
    archive.capture(p,snap.rows)
    const recoveredAttempts = reconcileAttempts(db, p, snap.rows, setWhatsAppStatus, (message) => log(t.name + " · " + message));
    if(recoveredAttempts.confirmedOpenings){
      const recoveredLead=findLead?.(p);
      if(recoveredLead&&["New","Drafted"].includes(recoveredLead.stage))
        write({...recoveredLead,stage:"Contacted"});
    }
    log(t.name + " · Verified chat · " + snap.rows.length + " loaded messages");
    if (snap.draft) throw Error("Existing draft. No text overwritten.");
    const last = snap.rows.at(-1);
    const latestReplyKey = last?.incoming ? "reply:" + hash(p + ":" + last.id) : "";
    if (latestReplyKey && recoveredAttempts.unresolved.some((attempt) => attempt.k === latestReplyKey)) {
      t.paused = true;
      t.status = "Reply pending confirmation";
      t.reason = "The same customer message already has an unconfirmed send. No duplicate was sent.";
      return;
    }
    if(t.approvedStamp&&t.approvedStamp!==hash(JSON.stringify([l.id,l.name,p,last?.id,last?.body])))throw Error("Chat changed after approval. Review again.")
    const checkOpening=!t.started&&s.intro
    if(checkOpening){
      const busy=page.locator('#main [role=progressbar]:visible,#main [aria-busy=true]:visible')
      if(await busy.count()){
        t.status="Waiting for chat history"
        for(let i=0;i<30&&await busy.count();i++){guard(s,t);await sleep(200)}
        if(await busy.count())throw Error("Chat history still loading. No send attempted.")
        t.dirty=true
        return
      }
    }
    const copied=archive.withHistory(p,snap.rows)
    const decision=checkOpening?openingDecision(copied,t.body):null
    if(checkOpening||last?.incoming){
      const result=await inspectChat(copied,t.body||"").catch(()=>null)
      guard(s,t)
      const waiting=pendingTail(copied).messages.length
      if(result&&(result.pending!==waiting||(checkOpening&&result.action!==decision)))
        throw Error("Chat readers disagree. Review before sending.")
      t.reader=(result?"Python":"JavaScript fallback")+" · "+copied.length+" messages · "+waiting+" unanswered"
      log(t.name+" · "+t.reader)
    }
    if(checkOpening&&!snap.rows.length&&archive.list(p).length)throw Error("Saved history missing in WhatsApp. Review before opening.")
    if (checkOpening && decision!=="open") {
      // Resolve pending customer turns before any campaign pitch.
      const tail = pendingTail(snap.rows);
      if (!tail.messages.length || !(s.auto||s.inbox)) {
        t.started=true; t.cursor=last?.id; t.paused=true;
        t.status=tail.messages.length ? "Existing chat · reply requires AI auto mode" : "Existing chat · opening already present or delivery uncertain";
        if(!tail.messages.length){
          t.reason=t.status
          t.status="Skipped"
          log(t.name+" · "+t.reason)
        }
        setWhatsAppStatus(p,"Existing chat",t.reason||t.status); if(s.drawerOwner===p){await finishContactDrawer(page);s.drawerOwner=null;s.current=null;} return;
      }
      t.existingReply=true; t.started=true; t.cursor=tail.cursor;
      log(t.name+" · Existing conversation routed to AI · "+tail.messages.length+" unanswered");
      t.status="Existing chat · reading unanswered messages";
    }
    if(t.sweep){
      // A timed-out reply can become visible after the worker has moved on.
      // Match only the first outgoing bubble directly after its inbound ID.
      for(const attempt of db.prepare("select k,body from web_log where phone=? and role='Attempt' and k like 'reply:%'").all(p)){
        const i=snap.rows.findIndex(m=>m.incoming && "reply:"+hash(p+":"+m.id)===attempt.k)
        if(i<0 || !snap.rows[i+1] || !matchesBubble(snap.rows[i+1],attempt.body))continue
        db.prepare("update web_log set role='AI' where k=? and role='Attempt'").run(attempt.k)
        db.prepare("delete from pending_inbox where phone=? and msg=?").run(p,snap.rows[i].id)
        setWhatsAppStatus(p,"In conversation","Previously pending reply matched in the verified chat.")
        log(t.name+" · Earlier AI reply confirmed")
      }
      const tail=pendingTail(snap.rows)
      if(!tail.messages.length){
        t.status="History stored · no pending reply";t.paused=true;return
      }
      if(last?.incoming && db.prepare("select 1 from web_log where k=?").get("reply:"+hash(p+":"+last.id))){
        t.paused=true;t.status="Review previous attempt";return
      }
      const previous=db.prepare("select * from web_log where phone=? and role in ('AI','Opening','Follow-up') order by rowid desc limit 1").get(p)
      const outgoing=snap.rows.findLast(m=>!m.incoming)
      if(!l.waOK&&(!previous||previous.at<Date.now()-86400000||!outgoing||clean(previous.body)!==clean(outgoing.body))){
        t.paused=true;t.status="Unanswered · review";setWhatsAppStatus(p,t.status,"No matching recent automated conversation")
        ops?.issue(t.name+" · unanswered history needs review");return
      }
      t.cursor=tail.cursor
      delete t.sweep
    }
    if (t.catchUp && snap.rows.length === 0) {
      t.status = "Checked · no messages visible";
      t.paused = true;
      return;
    }
    if (!t.catchUp && last?.incoming) {
      const previous = snap.rows.findLast((m) => !m.incoming);
      if (previous?.body) {
        const attempted = db
          .prepare("select body from web_log where k=? and role='Attempt'")
          .get("first:" + p);
        if (attempted && matchesBubble(previous,attempted.body)) {
          db.prepare(
            "update web_log set role='Opening' where k=? and role='Attempt'",
          ).run("first:" + p);
          setWhatsAppStatus(
            p,
            "Message visible",
            "Matched the earlier outgoing bubble before a new incoming message.",
          );
        }
      }
    }
    if (t.catchUp) {
      const outgoing = snap.rows.findLast((m) => !m.incoming);
      if (
        t.verifyAttempt &&
        outgoing &&
        matchesBubble(outgoing,t.catchUp)
      ) {
        const changed = db
          .prepare(
            "update web_log set role='Opening' where k=? and role='Attempt' and body=?",
          )
          .run("first:" + p, t.catchUp);
        if (changed.changes)
          setWhatsAppStatus(
            p,
            "Message visible",
            "Previously unconfirmed opening matched in this chat.",
          );
        delete t.verifyAttempt;
      }
      if (
        !last?.incoming ||
        !outgoing ||
        !matchesBubble(outgoing,t.catchUp) ||
        db.prepare("select 1 from web_log where k=?").get("reply:" + hash(p+":"+last.id))
      ) {
        t.paused = true;
        t.status = "Checked · no new verified reply";
        return;
      }
      t.cursor = outgoing.id;
      delete t.catchUp;
    }
    if (t.recover) {
      if (!last?.incoming || !snap.rows.some((m) => m.id === t.recover))
        throw Error("Recovery requires manual review");
      delete t.recover;
    }
    let incoming = [];
    if (t.started) {
      if (last?.id === t.cursor) {
        if(t.scanTask){t.paused=true;t.status="History synchronized · no new reply";}
        return;
      }
      const idx = t.cursor ? snap.rows.findIndex((m) => m.id === t.cursor) : -1;
      if (t.cursor && idx < 0)
        throw Error("Message history changed or missing");
      incoming = snap.rows.slice(idx + 1);
    } else {
      // Never auto-answer history that predates this run.
      incoming = snap.rows.filter((m) => m.incoming && optOut.test(m.body));
    }
    if (snap.rows.some((m) => m.incoming && optOut.test(m.body))) {
      memory.clear(p);
      db.prepare("insert or ignore into optouts values(?)").run(p);
      ops?.cancel(l.id);
      wa.set(p, "Blocked");
      cancelFollowup(p, "Customer opted out.");
      setWhatsAppStatus(p, "Blocked · opted out", "STOP or opt-out detected.");
      write({ ...get(t.id), stage: "Blocked", waOK: false, emailOK: false });
      throw Error("Opt-out detected. Contact blocked.");
    }
    if (t.started && incoming.some((message) => message.incoming))
      cancelFollowup(p, "Customer replied.");
    else if (t.started && incoming.length)
      cancelFollowup(p, "New chat activity detected.");
    let body, key;
    if (!t.started) {
      // Opening tasks remain unstarted until a matching outgoing bubble exists.
      t.started = !s.intro;
      t.cursor = last?.id;
      if (!s.intro) {
        t.status = "Watching for replies";
        log(t.name + " · Watching for new messages");
        return;
      }
      if(decision!=="open"||prior(p))throw Error("Opening already attempted or history changed")
      log(t.name+" · Verified history · no previous opening found")
      if (!["Drafted", "New"].includes(l.stage))
        throw Error("Existing conversation. Use watch only or take over.");
      key = "first:" + p;
      body = t.body;
    } else {
      if (!incoming.length || incoming.some((m) => !m.incoming))
        throw Error("Manual activity. Agent paused.");
      if (!t.pending || t.pending.id !== last.id) {
        if (s.inbox)
          db.prepare(
            "insert or replace into pending_inbox values(?,?,?,?,?)",
          ).run(p, t.id, last.id, t.cursor ?? null, Date.now());
        ops?.cancel(t.id);
        for(const m of incoming){
          if(m.voice && !rules.voice)throw Error("Voice note requires human review")
          try{enforce(rules,m.body,"escalate")}catch(e){
            sales?.incoming(l,m.body,e.message)
            throw e
          }
        }
        for (const m of incoming) memory.learn(p, m.body);
        for (const m of incoming)
          record("in:" + m.id, p, "Customer", m.body || "[Attachment]");
        const command =
          incoming.length === 1 &&
          incoming[0].body &&
          ops?.booking(l, last.body, last.id);
        if (!command && !["Booked", "Converted"].includes(l.stage))
          write({ ...get(t.id), stage: "Replied" });
        setWhatsAppStatus(
          p,
          "In conversation",
          "Customer replied in WhatsApp.",
        );
        t.status = "Preparing an AI reply";
        const signal =
          !command &&
          sales?.incoming(get(t.id), incoming.map((m) => m.body).join(" "));
        if (signal?.held) {
          if (
            !["Converted", "Booked"].includes(l.stage) &&
            /\bdemo\b/i.test(signal.excerpt)
          )
            write({ ...get(t.id), stage: "Demo Requested" });
          throw Error(signal.reason);
        }
        if (incoming.some((m) => !m.body || requiresHumanFollowup(m.body)))
          throw Error("Human follow-up required");

        const pending = (t.pending = { id: last.id, done: false });
        const answer = async () => {
          if (command) return { body: command, handoff: false };
          const rows = copied;
          const replyContext = await contextForReply(rows, model, () => guard(s, t));
          const image = await captureReplyEvidence(page, t.name + " · customer message context", p);
          return suggest(replyContext, p, image);
        };
        const generate = async () => {
          for (let n = 0; n < 3; n++) {
            try {
              guard(s, t);
              const result = await answer();
              if (
                !result ||
                typeof result.handoff !== "boolean" ||
                (!result.handoff &&
                  !result.optOut &&
                  !result.readyToBuy &&
                  !result.body?.trim())
              )
                throw Error("AI returned invalid JSON for a reply");
              pending.result = result;
              return;
            } catch (err) {
              if (
                n === 2 ||
                !/429|HTTP 5\d\d|timeout|timed out|fetch failed|invalid JSON|returned no text/i.test(
                  err.message,
                )
              )
                throw err;
              t.status = "Preparing AI reply · retry " + (n + 1);
              await sleep(1500 * (n + 1));
            }
          }
        };
        // Hold the browser transaction until the configured AI returns.
        log(t.name + " · Waiting for AI response");
        await showMessageCursor(page, last.id, "Thinking about customer reply", "thinking");
        try { await generate(); } catch (err) { pending.error = err; }
        finally { pending.done = true; }
        guard(s,t);
      }
      if (!t.pending.done) return;
      const pending = t.pending;
      delete t.pending;
      if (pending.error) throw pending.error;
      const r = pending.result;
      key = "reply:" + hash(p + ":" + last.id);
      guard(s, t);
      const refreshed = await snapshot(page, p, true);
      if (refreshed.rows.at(-1)?.id !== last.id || refreshed.rows.at(-1)?.body !== (last.originalBody??last.body)) {
        t.dirty = true;
        return;
      }
      snap = refreshed;
      if (r.memory && !r.optOut) memory.learn(p, last.body, r.memory);
      if (r.optOut === true) {
        ops?.cancel(t.id);
        memory.clear(p);
        db.prepare("insert or ignore into optouts values(?)").run(p);
        write({ ...get(t.id), stage: "Blocked", waOK: false, emailOK: false });
        throw Error("Opt-out flagged by model. Blocked.");
      }
      if (
        r.readyToBuy === true ||
        r.handoff !== false ||
        typeof r.body !== "string" ||
        !clean(r.body) ||
        r.body.length > 1500
      ) {
        sales?.incoming(
          get(t.id),
          last.body,
          r.readyToBuy ? "Ready to buy" : "AI requested a human",
        );
        throw Error("AI requested a human");
      }
      const introduced = db
        .prepare(
          "select 1 from web_log where phone=? and role='AI' and at>? limit 1",
        )
        .get(p, Date.now() - 86400000);
      body = introduced
        ? clean(r.body)
        : clean(process.env.BUSINESS_NAME || "Business") +
          " team · " +
          clean(r.body) +
          " — For a person, reply HUMAN or contact " +
          process.env.HUMAN_CONTACT +
          ". Reply STOP to opt out.";
    }
    if (db.prepare("select k from web_log where k=?").get(key))
      throw Error("Previously attempted. No repeat sent.");
    enforce(ownerRules.read(),body,"forbidden")
    if (process.env.SD_VISUAL_AI === "1") {
      t.status = "Waiting · reading loaded WhatsApp screenshot";
      snap = await verifyScreenshot(page, p, snap, () => guard(s, t), t.name);
    }
    await captureAgentShot(page, t.name + " · before sending", p);
    t.cursor = await sendVisible(
      page,
      p,
      snap,
      body,
      () => guard(s, t),
      () => {
        if (!record(key, p, "Attempt", body))
          throw Error("Duplicate prevented");
        if (key.startsWith("first:"))
          setWhatsAppStatus(
            p,
            "Attempt needs review",
            "Send clicked, but the outgoing bubble is not yet confirmed.",
          );
      },
      step=>{t.status=step;log(t.name+" · "+step)},
      (point, label, opts) => showCursor(page, point, label, opts),
    );
    db.prepare("update web_log set role=? where k=?").run(
      key.startsWith("first:") ? "Opening" : "AI",
      key,
    );
    archive.capture(p,[{id:t.cursor,incoming:false,body}])
    if(lastSendIssue?.id===t.id)lastSendIssue=null
    t.failures = 0;
    forget(p);
    if (key.startsWith("first:")) {
      log(t.name+" · Opening message verified in chat")
      t.started = true;
      t.firstContactSent = true;
      if(s.delayMs)s.nextOpening=Date.now()+s.delayMs;
      ops?.attribute?.(t.id, s.runId);
      setWhatsAppStatus(
        p,
        "Message visible",
        "Opening message rendered in the chat.",
      );
    } else {
      s.replies = (s.replies || 0) + 1;
      setWhatsAppStatus(p, "In conversation", "AI reply rendered in the chat.");
    }
    if (key.startsWith("first:")) scheduleFollowup(l, key, t.cursor);
    const fresh = get(t.id);
    if (["New", "Drafted"].includes(fresh.stage))
      write({ ...fresh, stage: "Contacted" });
    event(t.id, t.name + " · Outgoing message visible on Web");
    log(t.name + " · Message visible in chat");
    await captureAgentShot(page, t.name + " · message visible", p);
    t.reason="";
    t.status =
      s.auto || t.inbound
        ? "Watching · message visible in chat"
        : "Message visible in chat · awaiting delivery";
    if(t.inbound)t.paused=true;
    if (s.reviewOnly) {
      t.paused = true;
      t.status = "Checked · AI reply visible";
    }
    if (!t.inbound && s.intro) {t.paused = true; t.status="Message visible · campaign task complete";}
    if (!s.auto && !t.inbound) t.paused = true;
    if(t.existingReply){
      t.paused=true
      t.status="Existing conversation · AI reply visible"
      if(s.delayMs)s.nextOpening=Date.now()+s.delayMs
    }
    if(t.scanTask)t.paused=true;
    saveCampaign(s);
    if(s.drawerOwner===p){await finishContactDrawer(page);s.drawerOwner=null;s.current=null;}
  }
  async function run(s) {
    try {
      while (!s.cancel && (s.inbox || s.list.some((t) => !t.paused))) {
        if (s.attachment) {
          const task = s.attachment;
          delete s.attachment;
          s.current = null;
          try {
            task.resolve(await task.send());
          } catch (e) {
            task.reject(e);
            await tab?.keyboard.press("Escape").catch(() => {});
          }
          continue;
        }
        if (s.pauseRequested) {
          parkCampaign(s);
          continue;
        }
        if (!s.inbox && s.intro && tab && !tab.isClosed() && !(await ready())){
          s.warning="Waiting for WhatsApp to reconnect"
          await sleep(1500)
          continue
        }
        if (s.inbox) {
          try {
            checkSetup();
            if (!(await ready())) {
              if (!tab || tab.isClosed()) {
                s.cancel = true;
                break;
              }
              s.listening = false;
              if (s.warning !== "Waiting for WhatsApp Web login" && s.lastCheck)
                ops?.issue(
                  "WhatsApp disconnected. Check for missed messages after login.",
                );
              s.warning = "Waiting for WhatsApp Web login";
              await sleep(1500);
              continue;
            }
            if (!s.drawerOwner && Date.now()>=(s.inboxRetryAt||0)) {
              // Do not let discovery change the selected chat during an opening pass.
              if(!s.intro || !s.list.some(t=>!t.inbound&&!t.paused)) {
                await s.scan(tab,s)
                s.lastCheck=Date.now()
              }
              s.inboxFailures=0
              s.warning=""
              s.listening=!!s.inbox
            }
          } catch (e) {
            ops?.issue(e.message.split("\n")[0]);
            if(s.warning!==e.message.split("\n")[0])log("Inbox check · "+e.message.split("\n")[0].slice(0,160));
            s.warning = e.message.split("\n")[0];
            s.inboxFailures=(s.inboxFailures||0)+1; s.inboxRetryAt=Date.now()+recoveryDelay(s.inboxFailures);
            s.listening = false;
            s.current = null;
          }
        }
        // Reconcile durable attempts only after the opening queue has drained.
        if(s.inbox && s.listening && !s.list.some(t=>!t.inbound&&!t.paused) && Date.now()>(s.reconcileAfter||0)){
          s.reconcileAfter=Date.now()+15000;
          const attempts=db.prepare("select phone,body from web_log where role='Attempt' and k like 'first:%' order by at").all();
          s.reconcileSeen ||= new Map();
          for(const a of attempts){
            if(Date.now()-(s.reconcileSeen.get(a.phone)||0)<300000 || s.list.some(t=>!t.paused&&t.phone===a.phone))continue;
            const l=lookupLead?.(a.phone)||findLead?.(a.phone, "");
            if(!l||l.deletedAt||wa.blocked(a.phone)||sales?.held(l.id)||["Lost","Blocked"].includes(l.stage))continue;
            s.reconcileSeen.set(a.phone,Date.now());
            s.list.push({id:l.id,phone:a.phone,name:l.name,inbound:true,started:true,dirty:true,catchUp:a.body,verifyAttempt:true,status:"Reconciling pending opening"});
            break;
          }
        }
        // Finish the approved opening pass before switching to inbox work.
        const priority = (t) =>
          t.retryOpening ? 6 : t.pending?.done
            ? 0
            : t.dirty && !t.catchUp
              ? 1
              : t.phone === s.current
                ? 2
                : t.started && !t.catchUp
                  ? 4
                  : 3;
        if(s.inbox && s.intro && finishedBatch(s) && !s.checkedBatch && listContacts){
          s.checkedBatch=true
          archive.revisit(s.campaignContacts.filter(t=>t.firstContactSent || t.existingReply).map(t=>t.phone))
          s.scanAfter=0
        }
        if(listContacts&&s.inbox&&s.listening&&!s.cancel&&!campaign()&&Date.now()>(s.scanAfter||0)&&
          !s.list.some(t=>!t.paused&&(t.pending||t.dirty||(!t.started&&!(s.nextOpening>Date.now()))))){
          s.scanAfter=Date.now()+3500
          s.list=s.list.filter(t=>!(t.scanTask&&t.paused))
          const next=archive.next(listContacts().filter(l=>
            (l.waOK||db.prepare("select 1 from web_log where phone=?").get(l.phone))&&
            !wa.blocked(l.phone)&&!sales?.held(l.id)&&getWhatsAppStatus(l.phone)?.status!=="Not on WhatsApp"&&
            !s.list.some(t=>!t.paused&&t.phone===l.phone&&(t.dirty||t.pending||t.catchUp||!t.inbound))))
          if(next){
            archive.markChecked(next.phone)
            log("Reading conversation · "+next.name)
            s.list=s.list.filter(t=>t.paused||!t.inbound||t.phone!==next.phone)
            s.list.push({phone:next.phone,id:next.id,name:next.name,started:true,inbound:true,dirty:true,sweep:true,scanTask:true,status:"Reading conversation"})
          }
        }
        const work = s.inbox
          ? [...s.list].sort(
              (a, b) =>
                priority(a) - priority(b) || (a.polled || 0) - (b.polled || 0),
            )
          : s.list;
        let switched = false,
          more = false;
        for (const t of work) {
          if (s.cancel || s.pauseRequested) break;
          if(t.retryOpening && s.list.some(q=>!q.inbound&&!q.paused&&!q.retryOpening))continue
          if(t.inbound && s.intro && s.list.some(q=>!q.inbound&&!q.paused))continue
          if (t.retry > Date.now()) {
            
            continue;
          }
          if(s.drawerOwner && s.drawerOwner!==t.phone && s.list.some(q=>q.phone===s.drawerOwner&&!q.paused))continue;
          if (s.intro && !t.started && !t.inbound && s.nextOpening > Date.now())
            continue;
          if (
            t.catchUp &&
            s.list.some((q) => q !== t && !q.paused && q.pending)
          )
            continue;
          if (t.inbound && !t.pending && !t.dirty && s.current !== t.phone)
            continue;
          if (
            t.paused ||
            (t.pending && !t.pending.done && s.current !== t.phone)
          )
            continue;
          if ((s.inbox || s.reviewOnly) && t.phone !== s.current) {
            if (switched) {
              if (!t.started || t.catchUp || t.dirty || t.pending?.done)
                more = true;
              continue;
            }
            switched = true;
          }
          t.polled = Date.now();
          t.dirty = false;
          try {
            await tick(s,t)
            if(s.drawerOwner===t.phone && !t.paused)break;
          } catch(e){
            if(s.drawerOwner===t.phone){try{await finishContactDrawer(tab);s.drawerOwner=null;}catch(cleanup){s.cancel=true;log("Drawer recovery failed · "+cleanup.message);}}
            if(e.code==="WA_SEND_PENDING" && !s.cancel){
              t.paused=true; t.status="Pending send verification"; t.reason=e.message;
              s.current=null;
              if(s.delayMs)s.nextOpening=Date.now()+s.delayMs;
              log(t.name+" · Pending verification · continuing queue");
              saveCampaign(s);
              continue;
            }
            if(t.sweep){log(t.name+" · scan failed · "+e.message.split("\n")[0].slice(0,150)+" · queued for next pass")}
            // Retry transient read failures only before any uncertain send.
            if(!s.cancel && !t.paused && !e.code?.startsWith?.("WA_") &&
              /Conversation changed while reading|Conversation history gap|Conversation history incomplete|Waiting for chat header|Expected one message box|Right panel: #main not found|message row lacks stable ID|history still loading|cannot verify the chat|rejected text entry|did not open|locator.click: Timeout|could not verify newest|chat history cursor not verified|AI could not read a complete WhatsApp screenshot|AI screenshot reading and verified WhatsApp evidence disagree|WhatsApp did not settle after screenshot review|did not finish loading|net::ERR/i.test(e.message) &&
              !db.prepare("select 1 from web_log where phone=? and role='Attempt'").get(t.phone) && (t.readRetries||0)<2){
              s.current=null
              t.readRetries=(t.readRetries||0)+1;
              t.retry=Date.now()+2000*t.readRetries;
              t.dirty=true;
              t.status="Chat retry "+t.readRetries+" of 2";
              if(!t.inbound && !t.started)t.retryOpening=true
              t.reason=e.message.split("\n")[0];
              log(t.name+" · "+t.status+" · "+t.reason);
              saveCampaign(s);
              
              continue;
            }

            if(!s.cancel&&!t.addFirst&&!t.started&&!t.inbound&&!prior(t.phone)&&e.code!=="WA_NUMBER_UNAVAILABLE"&&
              /timeout|timed out|did not open|cannot verify the chat|net::ERR/i.test(e.message)&&
              !/Save contact|View contact|Contact confirmation/.test(t.status)&&
              (t.openRetries||0)<3){
              t.openRetries=(t.openRetries||0)+1
              t.retry=Date.now()+5000*t.openRetries
              t.addFirst=false
              t.status="Opening retry "+t.openRetries+" of 3"
              t.reason=e.message.split("\n")[0]
              log(t.name+" · "+t.status+" · "+t.reason)
              s.current=null
              saveCampaign(s)
              continue
            }
            if (
              !s.cancel &&
              !t.paused &&
              s.inbox &&
              t.started &&
              /429|HTTP 5\d\d|timeout|timed out|fetch failed|invalid JSON|returned no text/i.test(
                e.message,
              ) &&
              !db
                .prepare(
                  "select 1 from web_log where phone=? and role='Attempt'",
                )
                .get(t.phone) &&
              (t.failures || 0) < 3
            ) {
              t.failures = (t.failures || 0) + 1;
              t.retry = Date.now() + 15000 * t.failures;
              t.dirty = true;
              t.status = "Retry scheduled";
              s.current = null;
              continue;
            }
            t.paused = true;
            s.current = null;
            const reason = (t.status+" · "+e.message.split("\n")[0]).slice(0, 240);
            const cancelled = s.cancel;
            const unavailable = e.code === "WA_NUMBER_UNAVAILABLE";
            const unexpectedDialog =
              e.code === "WA_UNEXPECTED_DIALOG" ||
              /(?:WhatsApp showed an unexpected dialog|Unexpected browser (?:alert|confirm|prompt) dialog|phone number[^.\n]{0,100}(?:isn't|is not)[^.\n]{0,80}WhatsApp)/i.test(reason);
            if (!cancelled) agentEvent("error", t.name + " · " + reason, { level: "error" });
            if (!cancelled && tab && !tab.isClosed()) {
              const capture = captureAgentShot(tab, t.name + " · paused for review", t.phone);
              if (unexpectedDialog) void capture.catch(() => {});
              else await capture;
            }
            if(!cancelled&&!unavailable)lastSendIssue={name:t.name,reason,id:t.id}
            t.status = cancelled
              ? "Stopped"
              : unavailable
                ? "Skipped"
                : "Paused";
            if (unavailable) {
              setWhatsAppStatus(
                t.phone,
                "Not on WhatsApp",
                "WhatsApp reported that this number is unavailable.",
              );
            } else if (!cancelled) {
              const confirmedOpening =
                db
                  .prepare("select role from web_log where k=?")
                  .get("first:" + t.phone)?.role === "Opening";
              if (!confirmedOpening && !reason.startsWith("Existing chat")) {
                const attempted =
                  db
                    .prepare("select role from web_log where k=?")
                    .get("first:" + t.phone)?.role === "Attempt";
                setWhatsAppStatus(
                  t.phone,
                  attempted ? "Attempt needs review" : "Paused / needs review",
                  reason,
                );
              }
            }
            t.reason = cancelled
              ? "Stopped before completion. Check for any pending message."
              : reason;
            let currentLead;
            try {
              currentLead = get(t.id);
            } catch {
              forget(t.phone);
              continue;
            }
            if (
              sales &&
              !s.cancel &&
              !["Blocked", "Lost"].includes(currentLead.stage) &&
              t.started &&
              !/429|HTTP 5\d\d|timeout|timed out|fetch failed|invalid JSON|returned no text|history gap|history incomplete|history cursor|changed while reading|still loading|rejected text entry|Waiting for chat header|Expected one message box|Right panel: #main not found/i.test(e.message) &&
              history(t.phone).at(-1)?.role === "Customer" &&
              !sales.held(t.id)
            )
              sales.incoming(
                get(t.id),
                history(t.phone).at(-1)?.body || "",
                reason,
              );
            if (!s.cancel) {
              if(!t.started||sales?.held(t.id)||wa.blocked(t.phone))forget(t.phone);
              if (sales?.held(t.id)) {
                ops?.hold(get(t.id));
                if (s.inbox || s.auto) notifyHold();
              } else if (!unavailable) ops?.issue(t.name + " · " + reason);
            }
            log(t.name + " · " + t.status + " · " + t.reason);
            event(
              t.id,
              t.name + " · Web " + t.status.toLowerCase() + " · " + t.reason,
            );
            saveCampaign(s);
            if (!s.cancel && !(await ready())) {
              for (
                let i = 0;
                i < 6 &&
                !s.cancel &&
                tab &&
                !tab.isClosed() &&
                !(await ready());
                i++
              )
                await sleep(500);
              if (!(await ready()) && (!tab||tab.isClosed())) s.cancel = true;
            }
            if (/wrong browser/i.test(reason)) s.cancel = true;
            // Never advance an opening campaign after an unresolved contact/send failure.
            if (!cancelled && !unavailable && !t.inbound && s.intro && !t.firstContactSent && (/unconfirmed|draft|send button|drawer/i.test(reason) || !!db.prepare("select 1 from web_log where phone=? and role='Attempt'").get(t.phone))) {
              s.cancel = true;
              log("Campaign stopped on unresolved opening · review this contact before resuming");
              break;
            }
            if (!s.cancel && /unconfirmed|draft|send button/i.test(reason)) {
              const current = await snapshot(tab, t.phone).catch(() => null);
              if (!current || current.draft) s.cancel = true;
            }
            if (unexpectedDialog && !s.cancel) {
              const visibleDialogs = tab && !tab.isClosed()
                ? tab.locator('[role="dialog"], [role="alertdialog"]').filter({ visible: true })
                : null;
              const dialogCount = visibleDialogs ? await visibleDialogs.count().catch(() => 0) : 0;
              const ok = dialogCount === 1
                ? visibleDialogs.first().getByRole("button", { name: /^(ok|okay)$/i })
                : null;
              const dialogText = dialogCount === 1
                ? await visibleDialogs.first().innerText().catch(() => "")
                : "";
              s.reviewRequired = {
                id: t.id,
                name: t.name,
                reason,
                canAcknowledge:
                  e.canAcknowledge === true ||
                  Boolean(ok && (await ok.count().catch(() => 0)) === 1 && (await ok.isVisible().catch(() => false))),
                unavailableCandidate:
                  e.unavailableCandidate === true ||
                  unavailableNumberCandidate.test(dialogText),
              };
              log("Review the WhatsApp dialog before continuing the queue.");
              await new Promise((resolve) => {
                s.reviewWake = resolve;
                if (s.cancel) resolve();
              });
              s.reviewRequired = null;
              s.reviewWake = null;
            }
          }
        }
        if (s.pauseRequested && !s.cancel) parkCampaign(s);
        if (!s.cancel && (s.inbox || s.list.some(t=>!t.paused)))
          await new Promise((r) => {
            const timer = setTimeout(
              () => s.wake?.(),
              more || s.list.some((t) => !t.paused && t.pending?.done)
                ? 150
                : interval,
            );
            s.wake = () => {
              clearTimeout(timer);
              s.wake = null;
              r();
            };
          });
      }
    } finally {
      s.attachment?.reject(
        Error("Inbox stopped before attachment was processed"),
      );
      if (s.cancel) {
        for (const contact of s.list)
          if (!contact.paused) {
            contact.paused = true;
            contact.status = "Stopped";
            contact.reason = "Run stopped before processing completed.";
          }
      }
      if (s.runId) {
        const remaining = campaignContacts(s).some(
          (contact) =>
            contact.status !== "Skipped" && !firstContacted(contact.phone),
        );
        saveCampaign(s, s.cancel || remaining ? "stopped" : "completed");
        lastRun = s;
      }
      session = null;
      log("Agent idle");
    }
  }
  let attaching = false;
  function startReplyCheck(ids) {
    checkSetup();
    if (
      session &&
      (!session.inbox || session.cancel || !session.listening || campaign())
    )
      throw Error(
        "Wait for the current run to finish or the inbox to connect.",
      );
    if (ids !== undefined && (!Array.isArray(ids) || ids.length > 30))
      throw Error("Choose up to 30 contacts");
    const latest = db.prepare(
      "select k,role,body,at from web_log where phone=? and role in ('AI','Opening','Follow-up','Attempt') order by rowid desc limit 1",
    );
    const cutoff = Date.now() - 86400000;
    const candidates = ids
      ? [...new Set(ids)].map((id) => get(id))
      : db
          .prepare(
            "select phone from web_log group by phone having max(at)>=? order by max(at) desc",
          )
          .all(cutoff)
          .map((r) =>
            lookupLead ? lookupLead(r.phone) : findLead?.(r.phone, ""),
          );
    const list = [],
      used = new Set();
    for (const l of candidates) {
      if (list.length >= 30) break;
      if (
        !l ||
        l.sample ||
        l.deletedAt ||
        !l.phone ||
        used.has(l.phone) ||
        wa.blocked(l.phone) ||
        sales?.held(l.id) ||
        ["Lost", "Blocked"].includes(l.stage)
      )
        continue;
      const out = latest.get(l.phone);
      if (
        !out?.body ||
        out.at < cutoff ||
        !(
          ["Opening", "AI", "Follow-up"].includes(out.role) ||
          (out.role === "Attempt" && out.k === "first:" + l.phone)
        )
      )
        continue;
      const active = session?.list.find(
        (t) => !t.paused && t.phone === l.phone,
      );
      if (
        active &&
        (active.pending || active.dirty || active.catchUp || !active.inbound)
      )
        continue;
      used.add(l.phone);
      const task = {
        id: l.id,
        phone: l.phone,
        name: l.name,
        inbound: true,
        started: true,
        dirty: true,
        catchUp: out.body,
        verifyAttempt: out.role === "Attempt",
        status: "Checking for missed replies",
      };
      if (active) Object.assign(active, task);
      list.push(task);
    }
    if (!list.length) return { queued: 0 };
    if (session) {
      for (const task of list)
        if (!session.list.some((t) => !t.paused && t.phone === task.phone))
          session.list.push(task);
      session.wake?.();
    } else {
      const s = {
        list,
        intro: false,
        auto: true,
        reviewOnly: true,
        inbox: false,
        replies: 0,
        lastCheck: Date.now(),
      };
      session = lastRun = s;
      run(s).catch((e) => log("Reply check stopped · " + e.message));
    }
    log("Reviewing " + list.length + " recent chats");
    return { queued: list.length };
  }
  db.exec(
    "CREATE TABLE IF NOT EXISTS sd_preferences(k TEXT PRIMARY KEY,v TEXT)",
  );
  const mode = () =>
    db.prepare("select v from sd_preferences where k='entry'").get()?.v ||
    "direct";
  async function openContact(page,phone,ack=false){
    if(mode()==="add")return contactViaUI(page,phone,lookupLead?.(phone)?.name)
    return directChat(page,phone,ack)
  }
  const verified = (p) =>
    getWhatsAppStatus(p)?.status === "Available" ||
    !!lookupLead?.(p)?.waOptInEvidence;
  const prior = (p) =>
    firstContacted(p) ||
    !!db
      .prepare(
        "select 1 from web_log where phone=? and role in ('AI','Customer','Opening','Attempt')",
      )
      .get(p);
  const requireCheck = process.env.SD_ENGINE === "electron";
  let checking = false;
  async function action(a, x = {}) {
    if (checking && !["webStatus", "webHistory", "webJournal", "webAgentActivity"].includes(a))
      throw Error("Number check is running. Wait for this contact.");
    if (a === "webDiagnostics") {
      if(session||attaching||opening||checking) throw Error("Pause campaign and inbox before inspecting the open chat.");
      if(!tab||tab.isClosed()) throw Error("Open WhatsApp first.");
      checking=true;
      try {
        if(new URL(tab.url()).origin!==base) throw Error("Wrong browser origin");
        const layout=await tab.evaluate(({composer})=>{
          const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility==='visible';
          const count=q=>[...document.querySelectorAll(q)].filter(visible).length;
          return {main:count('#main'),header:count('#main header'),composer:count(composer),incoming:count('#main .message-in'),outgoing:count('#main .message-out'),dialogs:count('[role="dialog"],[role="alertdialog"]')};
        },{composer});
        const report={at:new Date().toISOString(),layout,verification:'not tested',history:null,modelHealth:modelHealth?{ok:modelHealth.ok,at:modelHealth.at,ms:modelHealth.ms}:null};
        if(x.id){
          const lead=get(x.id);
          if(!lead||lead.deletedAt||lead.sample||!lead.waOK)throw Error("Select an opted-in test lead.");
          try {const snap=await snapshot(tab,lead.phone,false);report.verification='passed';report.history={rows:snap.rows.length,incoming:snap.rows.filter(r=>r.incoming).length,outgoing:snap.rows.filter(r=>!r.incoming).length,draftPresent:!!snap.draft};}
          catch(e){report.verification=/^Right panel:|^Waiting for chat header|^Expected one message box|^Cannot verify|^WhatsApp did not show contact details|^Contact info|^Chat changed|^No named contact/.test(e.message)?e.message:'Verification failed (details withheld)';}
        }
        return report;
      }finally{checking=false;}
    }
    if (a === "webMode") {
      if (
        !["direct", "add"].includes(x.mode) ||
        session?.runId ||
        opening ||
        attaching
      )
        throw Error("Finish the campaign first");
      db.prepare("insert or replace into sd_preferences values('entry',?)").run(
        x.mode,
      );
      preview = null;
      return {};
    }
    if(a==="webFindChat"||a==="webReplyOnce"){
      if(session||attaching||opening||!tab||tab.isClosed())throw Error("Connect WhatsApp, finish the campaign and pause AI inbox first.")
      checking=true
      try{
        let lead
        if(x.id){
          lead=get(x.id)
          if(!lead||lead.deletedAt||lead.sample||lead.phone!==x.phone)throw Error("Saved lead changed. Choose again.")
          eligible(lead.id,lead.phone,true)
          const match=await snapshot(tab,lead.phone,true).catch(()=>null)
          if(!match&&a==="webFindChat"){
            if(await tab.locator(composer).evaluateAll(es=>es.some(e=>e.getClientRects().length&&e.innerText.trim())))throw Error("Save the existing draft before changing chats.")
            await contactViaUI(tab,lead.phone,lead.name,false,async()=>{
              try{return !!await snapshot(tab,lead.phone,true)}catch{return false}
            })
          }
        }else if(a==="webFindChat"){
          const who=await identity(tab,true)
          lead=who?.phone&&lookupLead?.(who.phone)
          if(!lead||lead.deletedAt||lead.sample||lead.phone!==who.phone)throw Error("Open a direct conversation with a saved lead.")
        }
        if(!lead)throw Error("Select one saved lead.")
        eligible(lead.id,lead.phone,true)
        const snap=await snapshot(tab,lead.phone,true)
        const last=snap.rows.at(-1)
        const stamp=hash(JSON.stringify([lead.id,lead.name,lead.phone,last?.id,last?.body]))
        if(a==="webFindChat"){
          log(lead.name+" · Verified open chat")
          return {id:lead.id,name:lead.name,phone:lead.phone,stamp,incoming:!!last?.incoming,draft:!!snap.draft}
        }
        if(stamp!==x.stamp||snap.draft||!last?.incoming)throw Error("Chat changed, draft present or no unanswered message. Review again.")
        checkSetup()
        const task={id:lead.id,name:lead.name,phone:lead.phone,inbound:true,started:true,sweep:true,dirty:true,status:"Reviewing open chat",approvedStamp:stamp}
        const once={list:[task],auto:true,intro:false,reviewOnly:true,inbox:false,current:lead.phone,replies:0,lastCheck:Date.now()}
        session=once
        try{
          await tick(once,task)
          if(!once.replies)throw Error(task.status+" · No verified reply. Check Activity.")
          return {visible:true}
        }finally{if(session===once)session=null}
      }catch(e){log("Assistant · "+e.message.split("\n")[0]);throw e}
      finally{checking=false}
    }
    if(a==="webTypingTest"){
      if(session||attaching||opening||!tab||tab.isClosed())throw Error("Connect WhatsApp, stop the campaign and pause inbox monitoring first.")
      checking=true
      try{
        const current=await identity(tab,true)
        const lead=current?.phone&&lookupLead?.(current.phone)
        if(!lead||lead.deletedAt||lead.sample||!lead.waOK)throw Error("Open a saved, opted-in test chat with at least one message.")
        const prior=await snapshot(tab,current.phone,true)
        if(prior.rows.at(-1)?.id!==current.id||prior.draft)throw Error("Chat changed or draft present. Nothing typed.")
        await prepareDraft(tab,current.phone,prior,"Scoutdesk typing test — delete this draft.",()=>{},msg=>log(msg))
        log("Typing verified. Delete the test draft before resuming. Nothing sent.")
        return {draftVerified:true}
      }catch(e){log("Typing test stopped · "+e.message.split("\n")[0]);throw e}
      finally{checking=false}
    }
    if(a==="webReconcile"){
      if(session||attaching||opening||!(await ready()))throw Error("Wait until WhatsApp is idle")
      const p=get(x.id).phone,k="first:"+p
      const attempt=db.prepare("select * from web_log where k=? and role='Attempt'").get(k)
      if(!attempt||!attempt.body)throw Error("No unconfirmed opening")
      checking=true
      try{
        if(await tab.locator(composer).evaluateAll(es=>es.some(e=>e.innerText.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim())))throw Error("Draft present")
        await openContact(tab,p)
        const snap=await snapshot(tab,p)
        if(snap.rows.filter(m=>matchesBubble(m,attempt.body)).length!==1)throw Error("No exact outgoing match")
        archive.capture(p,snap.rows)
        db.prepare("update web_log set role='Opening' where k=? and role='Attempt'").run(k)
        setWhatsAppStatus(p,"Message visible","Matched previous attempt")
        return {matched:true}
      }finally{checking=false}
    }
    if (a === "webAvailability") throw Error("Standalone number checks are disabled. Use manual opt-in confirmation.");
    if (
      attaching &&
      !["webStop", "webStatus", "webHistory", "webMemory", "webFrame", "webAgentActivity"].includes(
        a,
      )
    )
      throw Error("Please wait for the current document");

    if (a === "webMemory" || a === "webForget") {
      const l = get(x.id);
      if (a === "webForget") {
        memory.clear(l.phone, x.kind);
        event(l.id, "Customer memory updated");
      }
      return memory.list(l.phone);
    }
    if (a === "webCampaignPause") {
      if (
        !session?.runId ||
        !session.intro ||
        session.cancel ||
        session.reviewRequired ||
        !campaign()
      )
        throw Error(
          "No running opening campaign to pause. Resolve any browser dialog first.",
        );
      session.pauseRequested = true;
      session.wake?.();
      return { requested: true };
    }
    if (a === "webBackground") {
      if (typeof x.enabled !== "boolean")
        throw Error("Choose enabled or disabled");
      if (!x.enabled) {
        backgroundError = "";
        return action("webInbox", { enabled: false });
      }
      checkSetup();
      if (session?.cancel) throw Error("Wait for the current session to end");
      persist(true);
      if (session) beginInbox();
      else void restore();
      return { enabled: true };
    }
    if (a === "webCatchUp") {
      if (!session?.inbox || !session.listening || session.cancel || campaign())
        throw Error(
          "Enable the AI inbox and finish the current campaign first.",
        );
      if (!Array.isArray(x.ids)) throw Error("Choose contacts");
      return startReplyCheck(x.ids);
    }
    if (a === "webProbe") {
      checkSetup();
      const r = await suggest([
        {
          role: "Customer",
          body: String(
            x.question || "Hello, what services do you offer?",
          ).slice(0, 500),
        },
      ]);
      return {
        answer: r.optOut
          ? "Opt-out detected"
          : r.handoff || r.readyToBuy
            ? "Would request human assistance"
            : r.body,
      };
    }
    if (a === "webAgentActivity") {
      const latest = agent.shots.at(-1) || null;
      return {
        ...agentSnapshot(),
        shot: latest && latest.id !== x.shot ? { id: latest.id, at: latest.at, label: latest.label, image: latest.image } : null,
      };
    }
    if (a === "webFrame") {
      if (!(await ready()))
        throw Error("Connect WhatsApp Web to view live activity.");
      const root = tab.locator("#main");
      if (!(await root.isVisible()))
        throw Error("Waiting for a conversation to open");
      const clip = await root.boundingBox();
      if (!clip) throw Error("Conversation unavailable");
      const frame = await tab.screenshot({
        clip,
        type: "jpeg",
        quality: 48,
        timeout: 10000,
      });
      return { image: "data:image/jpeg;base64," + frame.toString("base64") };
    }
    if (a === "webInbox") {
      if (x.enabled === true) {
        checkSetup();
        if (!(await ready()))
          throw Error("Connect WhatsApp Web and finish QR login first.");
        beginInbox();
      } else {
        persist(false);
        db.exec("delete from inbox_state;delete from pending_inbox");
        if (session) {
          session.inbox = false;
          session.listening = false;
          session.warning = "";
          for (const t of session.list)
            if (t.inbound) {
              t.paused = true;
              t.status = "Stopped";
            }
          session.wake?.();
        }
      }
      return {};
    }
    if (a === "webOpen") {
      if (session && tab && !tab.isClosed()) {
        await ctx?.focusWindow?.();
        if (!ctx?.docked) await tab.bringToFront();
        return {};
      }
      const result = await open();
      if (armed()) beginInbox();
      // Opening a browser alone must never authorize outbound messages.
      return result;
    }
    if (a === "webCheckReplies") {
      if (!(await ready())) {
        await open();
        if (!(await ready()))
          throw Error("Connect WhatsApp Web and finish QR login first.");
      }
      if (campaign())
        throw Error(
          "Finish or stop the current campaign before checking replies.",
        );
      return startReplyCheck();
    }
    if (a === "webFollowupReview") return reviewFollowup(x.id);
    if (a === "webFollowupSend") return sendFollowup(x.token);
    if (a === "webSendDocument") {
      attaching = true;
      try {
        const send = () => sendReviewedDocument(x.id, x.name, x.mime, x.data);
        if (!session) return await send();
        if (
          !session.inbox ||
          session.cancel ||
          session.list.some((t) => !t.inbound && !t.started && !t.paused)
        )
          throw Error("Pause the campaign before sending a file");
        return await new Promise((resolve, reject) => {
          session.attachment = { send, resolve, reject };
          session.wake?.();
        });
      } finally {
        attaching = false;
      }
    }
    if (a === "webStatus") {
      if(finishedBatch(session)&&session.campaignStatus==="running"&&session.campaignContacts.some(unattempted))saveCampaign(session,"stopped")
      const recoveries = stoppedRuns(),
        recovery = recoveries[0],
        currentRun = session || lastRun;
      return {
        contactEngine, entryMode: mode(),
        checking,
        requireCheck,
        engine: process.env.SD_ENGINE === "electron" ? "Electron" : "Chrome",
        observing: !!tab && !tab.isClosed() && watching,
        lastChange,
        archivedChats:db.prepare("select count(distinct phone) n from chat_capture").get().n,
        queued: db.prepare("select count(*) n from pending_inbox").get().n,
        browserOpen: !!tab && !tab.isClosed(),
        modelHealth,
        ready: await ready(),
        running: !!session,
        inbox: !!session?.inbox,
        listening: !!session?.listening,
        warning: session?.warning || browserLoadError || (armed()?backgroundError:""),
        campaign: !!campaign(),
        armed: armed(),
        auto: !!session?.auto || !!session?.inbox,
        replies: session?.replies || 0,
        lastCheck: session?.lastCheck || null,
        reviewRequired: session?.reviewRequired || null,
        daily: dailyStatus(),
        followups: scheduledFollowups(),
        campaignRunId: currentRun?.runId || null,
        campaignStatus: finishedBatch(session)
          ? (session.campaignContacts.some(unattempted)?"stopped":"completed")
          : currentRun?.campaignStatus || null,
        resumeAvailable: !!recovery,
        stoppedRuns: recoveries.map(resumeDetails),
        pausing: !!session?.pauseRequested,
        canPause: !!(
          session?.runId &&
          session.intro &&
          campaign() &&
          !session.reviewRequired
        ),
        resumeCount: recovery?.remaining.length || 0,
        logs,lastSendIssue,agent: agentSnapshot(),
        watching: session?.list.filter((t) => !t.paused).map((t) => t.id) || [],
        contacts:
          (session || lastRun)?.list.map((t) => ({
            id: t.id,
            name: t.name,
            phone: t.phone,
            status:
              getWhatsAppStatus(t.phone)?.status === "Not on WhatsApp"
                ? "Skipped · Not on WhatsApp"
                : t.status,
            reason: t.reason || (t.firstContactSent ? "" : getWhatsAppStatus(t.phone)?.reason) || "",
            reader:t.reader,firstContactSent: !!t.firstContactSent,
          })) || [],
        progress: (() => {
          const list = (session || lastRun)?.list || [];
          return {
            total: list.length,
            visible: list.filter((t) => t.firstContactSent).length,
            queued: list.filter((t) => t.status === "Queued").length,
            paused: list.filter((t) =>
              ["Paused", "Stopped", "Attempt needs review"].includes(t.status),
            ).length,
            skipped: list.filter(
              (t) =>
                t.status === "Skipped" ||
                getWhatsAppStatus(t.phone)?.status === "Not on WhatsApp",
            ).length,
            watching: list.filter((t) =>
              String(t.status || "").startsWith("Watching"),
            ).length,
          };
        })(),
      };
    }
    if (a === "webStop") {
      persist(false);
      db.exec("delete from inbox_state;delete from pending_inbox");
      await stop();
      return {};
    }
    if (a === "webPause") {
      for (const t of session?.list.filter((t) => t.id === x.id) || []) {
        forget(t.phone);
        t.paused = true;
        t.status = "Paused";
        t.reason = "Human takeover";
      }
      session?.wake?.();
      return {};
    }
    if (a === "webContinue") {
      const active = session;
      if (!active?.reviewRequired || !active.reviewWake)
        throw Error("No WhatsApp dialog is awaiting review.");
      const applyToUnavailable = x.applyToUnavailable === true;
      if (
        applyToUnavailable &&
        (!active.reviewRequired.canAcknowledge ||
          !active.reviewRequired.unavailableCandidate)
      )
        throw Error(
          "This dialog is not a recognized unavailable-number prompt.",
        );
      if (!(await ready()) || session !== active || active.cancel)
        throw Error(
          "WhatsApp Web is no longer ready. Reconnect and review the run.",
        );
      const dialogs = tab.locator('[role="dialog"],[role="alertdialog"]');
      const visibleDialogs = [];
      for (let i = 0; i < (await dialogs.count()); i++)
        if (
          await dialogs
            .nth(i)
            .isVisible()
            .catch(() => false)
        )
          visibleDialogs.push(dialogs.nth(i));
      if (visibleDialogs.length) {
        if (
          visibleDialogs.length !== 1 ||
          !active.reviewRequired.canAcknowledge
        )
          throw Error(
            "Review and resolve the visible WhatsApp dialog manually first.",
          );
        const dialog = visibleDialogs[0],
          ok = dialog.getByRole("button", { name: /^(ok|okay)$/i });
        if (
          (await ok.count()) !== 1 ||
          !(await ok.isVisible().catch(() => false))
        )
          throw Error(
            "The reviewed dialog no longer has a single visible OK button.",
          );
        await ok.click({ timeout: 2500 });
        await dialog.waitFor({ state: "hidden", timeout: 2500 });
      }
      if (session !== active || active.cancel)
        throw Error("The run stopped before it could continue.");
      if (applyToUnavailable) {
        active.acknowledgeUnavailable = true;
        const contact = active.list.find(
          (item) => item.id === active.reviewRequired.id,
        );
        if (contact) {
          contact.status = "Skipped";
          contact.reason =
            "Unavailable-number prompt acknowledged for this run.";
        }
      }
      const wake = active.reviewWake;
      active.reviewWake = null;
      active.reviewRequired = null;
      log("Dialog reviewed. Continuing the remaining contacts.");
      wake();
      return {};
    }
    if(a==="webHistory")return thread(db,get(x.id).phone)
    if (a === "webClose") {
      persist(false);
      db.exec("delete from inbox_state;delete from pending_inbox");
      await stop();
      if (ctx?.shutdown) await ctx.shutdown();
      else await ctx?.close();
      return {};
    }
    if (campaign() || session?.cancel || !(await ready()))
      throw Error(
        "Stop the current run or open WhatsApp Web and finish QR login.",
      );
    if (a === "webResumePreview") {
      const saved = stoppedRuns().find(
        (r) => !x.runId || r.id === Number(x.runId),
      );
      if (!saved)
        throw Error(
          "No stopped campaign has unattempted contacts available to resume.",
        );
      if (saved.auto) checkSetup();
      const list = [],
        skipped = [];
      for (const contact of saved.remaining) {
        try {
          const lead = eligible(contact.id, contact.phone);
          if (!["New", "Drafted"].includes(lead.stage))
            throw Error("Lead is no longer new and eligible.");
          const body = clean(contact.body || saved.message);
          if (!body || body.length > 1500)
            throw Error("Saved campaign message is missing or invalid.");
          list.push({
            id: lead.id,
            name: lead.name,
            phone: lead.phone,
            body,
            status: "Queued",
            firstContactSent: false,
          });
        } catch (error) {
          skipped.push(contact.name);
          log(contact.name + " · Not resumed · " + error.message);
        }
      }
      if (!list.length)
        throw Error(
          "No remaining contacts pass current consent, hold and lead-stage checks.",
        );
      const available = dailyStatus().remaining;
      if (!available)
        throw Error(
          "Daily allowance reached. Your place is saved for the next day.",
        );
      const deferred = list.splice(available).length;
      preview = {
        token: randomUUID(),
        expires: Date.now() + 120000,
        method: mode(),
        delayMs: requireCheck ? 30000 : 0,
        auto: !!saved.auto,
        intro: true,
        text: saved.message,
        resumeCampaignId: saved.id,
        checkpoint: resumeDetails(saved),
        deferred,
        inboxAlready: !!session?.inbox,
        skipped,
        list,
        daily: dailyStatus(),
      };
      return preview;
    }
    if (a === "webPreview") {
      if (
        !Array.isArray(x.ids) ||
        !x.ids.length ||
        x.ids.length > 30 ||
        new Set(x.ids).size !== x.ids.length
      )
        throw Error("Select 1–30 opted-in customers");
      if (!x.auto && !x.intro) throw Error("Choose sending or monitoring");
      if (x.auto) {
        const missing = [];
        if (configured().AI === "Off") missing.push("an AI provider");
        if (!process.env.BUSINESS_INFO?.trim())
          missing.push("Business details in Settings");
        if (!process.env.HUMAN_CONTACT?.trim())
          missing.push("a Human follow-up contact in Settings");
        if (missing.length)
          throw Error(
            `AI replies need ${missing.join(" and ")}. Save business settings in Settings. Provider credentials stay in the private .env; restart only after changing a provider key.`,
          );
      }
      const usedPhones = new Set(),
        list = [],
        skipped = [];
      for (const id of x.ids) {
        const { phone } = get(id),
          l = eligible(id, phone);
        if (
          x.intro &&
          (usedPhones.has(phone) ||
            (requireCheck && !verified(phone)) ||
            firstContacted(phone) ||
            ["Not on WhatsApp"].includes(
              getWhatsAppStatus(phone)?.status,
            ) ||
            !["New", "Drafted"].includes(l.stage) ||
            db
              .prepare(
                "select 1 from web_log where phone=? and role in ('AI','Customer','Opening')",
              )
              .get(phone))
        ) {
          skipped.push(l.name);
          continue;
        }
        const body = clean(x.text || "");
        if (x.intro && (!body || body.length > 1500))
          throw Error("Opening message must contain 1–1500 characters");
        if (x.intro && /\{(?:name|city)\}/i.test(body))
          throw Error(
            "Campaign openings use one company-wide message. Remove the {name} and {city} placeholders.",
          );
        if (x.intro && !["New", "Drafted"].includes(l.stage))
          throw Error(
            "Existing conversation: " + l.name + ". Review it manually.",
          );
        usedPhones.add(phone);
        list.push({ id, name: l.name, phone, body });
      }
      if (x.intro && !list.length)
        throw Error(
          requireCheck
            ? "Confirm opt-in in Leads. Only eligible new contacts qualify."
            : "All selected contacts already have a first-contact attempt. Select new opted-in contacts; Scoutdesk will not resend to previous contacts.",
        );
      if (x.intro && list.length > dailyStatus().remaining) {
        const remaining = dailyStatus().remaining;
        throw Error(
          `Daily limit has ${remaining} first-contact message${remaining === 1 ? "" : "s"} remaining. Adjust the batch or Settings.`,
        );
      }
      preview = {
        token: randomUUID(),
        expires: Date.now() + 120000,
        delayMs:
          Math.min(1440, Math.max(1, Number(x.campaignDelayValue) || 30)) *
          ({ seconds: 1000, minutes: 60000, hours: 3600000 }[
            x.campaignDelayUnit
          ] || 1000) *
          (requireCheck || x.campaignDelayValue ? 1 : 0),
        method: mode(),
        auto: !!x.auto,
        intro: !!x.intro,
        text: clean(x.text || ""),
        inboxAlready: !!session?.inbox,
        skipped,
        list: list.map((contact) => ({
          ...contact,
          status: "Queued",
          firstContactSent: false,
        })),
        daily: dailyStatus(),
      };
      return preview;
    }
    if (a === "webStart") {
      if (
        !preview ||
        x.token !== preview.token ||
        Date.now() > preview.expires ||
        campaign() ||
        session?.cancel
      )
        throw Error("Review the selection again");
      if (preview.intro && preview.list.length > dailyStatus().remaining)
        throw Error(
          "Daily WhatsApp first-contact limit changed. Review again.",
        );
      if (preview.resumeCampaignId) {
        const run = stoppedRuns().find(
          (r) => r.id === preview.resumeCampaignId,
        );
        if (!run || run.updated_at !== preview.checkpoint.at)
          throw Error("Saved campaign changed. Review it again.");
        for (const c of preview.list) {
          const lead = eligible(c.id, c.phone);
          if (
            !unattempted(c) ||
            !["New", "Drafted"].includes(lead.stage) ||
            lead.name !== c.name
          )
            throw Error("Recipient changed. Review the saved queue again.");
        }
      }
      for (const c of preview.list)
        if (preview.intro) {
          if (prior(c.phone) || (requireCheck && !verified(c.phone)))
            throw Error("Review contact history and opt-in evidence first");
          c.addFirst = mode() === "add";
        }
      if (x.inbox === true || preview.auto || armed()) checkSetup();
      if (session?.inbox) {
        if (finishedBatch(session)) {
          saveCampaign(session,session.campaignContacts.some(unattempted)?"stopped":"completed");
          for (const t of session.campaignContacts)
            if (!t.paused) t.inbound = true;
          session.runId = null;
          session.campaignContacts = [];
          log(
            "Campaign complete · previous conversations remain in the AI inbox",
          );
        }
        if (session.runId)
          throw Error(
            "Stop or finish the current campaign before adding another campaign.",
          );
        if (
          preview.list.some((l) =>
            session.list.some(
              (t) => t.phone === l.phone && t.inbound && !t.paused,
            ),
          )
        )
          throw Error(
            "A selected customer is already monitored by the inbox. Remove them from this campaign.",
          );
        preview.campaignContacts = preview.list;
        if (preview.resumeCampaignId) {
          preview.runId = preview.resumeCampaignId;
          saveCampaign(preview, "running");
        } else {
          createCampaign(preview);
        }
        session.checkedBatch=false;
        session.intro = preview.intro;
        session.delayMs = preview.delayMs;
        session.nextOpening = 0;
        session.auto = preview.auto;
        session.text = preview.text;
        session.runId = preview.runId;
        session.campaignStatus = "running";
        session.campaignContacts = preview.list;
        session.list.push(...preview.list);
        lastRun = session;
        preview = null;
        session.wake?.();
        return {};
      }
      if (session) throw Error("Wait for the previous run to end");
      session = preview;
      session.campaignContacts = [...session.list];
      if (session.resumeCampaignId) {
        session.runId = session.resumeCampaignId;
        saveCampaign(session, "running");
      } else {
        createCampaign(session);
      }
      if (x.inbox === true || session.auto || armed()) enable(session);
      preview = null;
      lastRun = session;
      lastSendIssue=null
      log("Started for " + session.list.length + " selected contacts");
      run(session).catch(() => log("Worker stopped. Review the chats."));
      return {};
    }
    throw Error("Unknown Web action");
  }
  async function restore() {
    if (!armed() || session || opening) return;
    try {
      checkSetup();
      await open();
      if (armed()) {
        beginInbox();
        backgroundError = "";
      }
    } catch (e) {
      backgroundError = e.message.split("\n")[0];
      log("Reconnect inbox · " + e.message);
    }
  }
  if (autoReconnect && ops)
    setInterval(() => {
      if (!session && !opening && armed()) void restore();
    }, 30000).unref();
  function pulse() {
    const start = new Date().setHours(0, 0, 0, 0);
    const counts = db
      .prepare(
        "select count(case when role='Customer' then 1 end) as received,count(case when role='AI' then 1 end) as replies from web_log where at>=?",
      )
      .get(start);
    return {
      ...counts,
      week: Array.from({ length: 7 }, (_, i) => {
        let a = new Date(start);
        a.setDate(a.getDate() - 6 + i);
        const day = a.getTime();
        a.setDate(a.getDate() + 1);
        return {
          day,
          ...db
            .prepare(
              "select count(case when role='Customer' then 1 end) received,count(case when role='AI' then 1 end) replies from web_log where at>=? and at<?",
            )
            .get(day, a.getTime()),
        };
      }),
      pending: db.prepare("select count(*) n from pending_inbox").get().n,
      uncertain: db
        .prepare(
          "select count(distinct phone) n from web_log where role='Attempt' and k like 'first:%'",
        )
        .get().n,
      observer: !!tab && !tab.isClosed() && watching,
      lastInbound: db
        .prepare("select max(at) at from web_log where role='Customer'")
        .get().at,
      lastAnswer: db
        .prepare("select max(at) at from web_log where role='AI'")
        .get().at,
      campaignActive: !!campaign(),
      armed: armed(),
      lastCheck: session?.lastCheck || null,
      warning: session?.warning || (armed() ? backgroundError : ""),
      listening: !!(session?.inbox && session.listening && !session.cancel),
    };
  }
  return {
    action,
    dailyStatus,
    firstContacted,
    async shutdown() {
      if (session) {
        session.cancel = true;
        session.wake?.();
        session.reviewWake?.();
      }
      if (ctx?.shutdown) await ctx.shutdown();
      else await ctx?.close();
    },
    firstContactedPhones,
    restore,
    pulse,
  };
}
