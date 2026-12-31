import {createHash} from 'node:crypto'
import { reconcileAttempts } from './reconciliation.js';
import {contactProfile,readProfileNumber} from './prospect.js'
// Read only visible WhatsApp UI. Keep a baseline so an existing backlog isn't answered.
export async function unreadRows(page) {
  return page.evaluate(() => {
    const list = document.querySelector('#pane-side,[data-testid="chat-list"]');
    if (!list) return [];
    for(const e of list.querySelectorAll('[data-scout-row]'))e.removeAttribute('data-scout-row')
    const found = [],
      seen = new Set();
    for (const badge of list.querySelectorAll(
      '[aria-label*="unread" i],[data-testid="icon-unread-count"],[data-icon="unread-count"],[data-testid="unread-count"],[aria-label*="غیر پڑھے"],[aria-label*="غیر پڑھی"],[data-testid="unread-count-badge"],[data-icon="unread-count-badge"]',
    )) {
      const label = badge.getAttribute("aria-label") || "";
      if (
        /unread/i.test(label) &&
        !/[0-9]/.test(label + badge.innerText) &&
        badge.getAttribute("role") === "button"
      )
        continue;
      if (!badge.getClientRects().length || /mark as/i.test(label)) continue;
      const row =
        badge.closest(
          '[role="row"],[role="listitem"],[data-testid="cell-frame-container"]',
        ) || badge.closest('[role="gridcell"]');
      if (
        !row ||
        seen.has(row) ||
        row.querySelector(
          '[data-icon="default-group"],[data-icon="group"],[data-icon="community"]',
        )
      )
        continue;
      const title =
        row
          .querySelector('span[title],span[dir="auto"]')
          ?.getAttribute("title") ||
        row.querySelector('span[dir="auto"]')?.innerText;
      if (!title) continue;
      seen.add(row);
      const index = found.length;
      row.setAttribute("data-scout-row", String(index));
      found.push({
        index,
        title,
        count: Math.max(
          1,
          Math.min(
            50,
            Number((label + " " + badge.innerText).match(/\d+/)?.[0]) || 1,
          ),
        ),
        fingerprint: title + "|" + label + "|" + row.innerText.slice(-400),
      });
    }
    return found;
  });
}
export async function identity(page,resolve=false) {
  const info=await page.evaluate(() => {
    const root = document.querySelector("#main");
    if (!root || [...document.querySelectorAll('[role=dialog]')].some(e=>e.getClientRects().length)) return null;
    const title = Array.from(root.querySelectorAll(
      'header span[title],header span[dir="auto"],header div[dir=auto][title],header [data-testid="conversation-info-header-chat-title"]',
    )).find(e=>e.getClientRects().length);
    const name = title?.getAttribute("title") || title?.innerText || "";
    const row = [...root.querySelectorAll('.message-in,.message-out,[data-id^="true_"],[data-id^="false_"]')].at(-1);
    const id = (
      row?.closest("[data-id]") || row?.querySelector("[data-id]")
    )?.getAttribute("data-id");
    if (
      !id ||
      id.includes("@g.us") ||
      id.includes("@broadcast") ||
      id.includes("@newsletter")
    )
      return null;
    const visibleNumber = [
      ...root.querySelectorAll(
        "header span[title],header span[dir=auto],header a[href^='tel:']",
      ),
    ]
      .filter((el) => el.getClientRects().length)
      .map(
        (el) =>
          el.getAttribute("href")?.replace(/^tel:/, "") ||
          el.title ||
          el.innerText,
      )
      .map((v) =>
        v
          .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
          .replace(/\s/g, " "),
      )
      .find((v) => /^\+?[0-9 ()-]{7,25}$/.test(v));
    const phone =
      id.match(/^(true|false)_(\d+)@(?:c\.us|s\.whatsapp\.net)_/)?.[2] ||
      visibleNumber?.replace(/\D/g, "") ||
      (root.querySelector("header")?.dataset.sdName===name && root.querySelector("header").dataset.sdPeer===id.split("_")[1]?root.querySelector("header").dataset.sdPhone:"") ||
      "";
    if (!/^[1-9]\d{6,14}$/.test(phone)) return name&&/^(?:false|true)_\d+@lid_/.test(id)?{unknown:true,id,name}:null;
    return { name, phone, id, incoming: row.classList.contains("message-in")||id.startsWith("false_") };
  });
  if(!info?.unknown)return info
  if(!resolve)return null
  if(typeof resolve==='object'){
    if(resolve.id===info.id && resolve.until>Date.now())return null
    if(await page.locator('#main footer [contenteditable=true]').evaluateAll(es=>es.some(e=>e.innerText.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim())))return null
    if(await (await contactProfile(page)).count())return null
    resolve.id=info.id; resolve.until=Date.now()+30000
  }
  const header=page.locator('#main header span[title],#main header span[dir="auto"],#main header div[dir=auto][title],#main header [data-testid="conversation-info-header-chat-title"]').filter({visible:true}).first()
  const phone=await readProfileNumber(page,header,info.name)
  await header.evaluate((e,{phone,info})=>{
    const m=[...document.querySelectorAll('#main .message-in,#main .message-out,#main [data-id^="true_"],#main [data-id^="false_"]')].at(-1)
    if((e.title||e.innerText)!==info.name||(m?.closest('[data-id]')||m?.querySelector('[data-id]'))?.getAttribute('data-id')!==info.id)return
    Object.assign(e.closest('header').dataset,{sdPhone:phone,sdName:info.name,sdPeer:info.id.split('_')[1]})
  },{phone,info})
  return identity(page)
}
export function watcher({ backlog=false, lookupLead, snapshot, findLead, log, db, wa, sales, ops, cursor }) {
  let initial = true,
    seen = new Set(),
    last = new Map(),
    attemptedReplies = new Map(),
    retry = new Map(),
    verify = new Map();
  const hasConversation = (phone) => !!db.prepare(
    "select 1 from web_log where phone=? and (role in ('AI','Opening','Follow-up','Customer') or k like 'first:%') limit 1",
  ).get(phone);
  const knownReplyContact = (row) => {
    const phone = String(row.title || '').replace(/\D/g, '');
    // Merely enumerating a nameless or numberless unread row is not enough to
    // create a customer record. Resolve a known lead only from a verified number;
    // new leads are created later after the selected chat identity is verified.
    const lead = /^[1-9]\d{6,14}$/.test(phone) ? lookupLead?.(phone) : null;
    return !!lead && !lead.deletedAt && !lead.sample && (lead.waOK || hasConversation(lead.phone));
  };
  return async function scan(page, s) {
    // Virtualized chat lists expose only the on-screen rows. Return to new
    // arrivals between pages and do not scroll a draft or an open dialog.
    if(initial || !s.lastSweep || Date.now()-s.lastSweep>12000){
      s.lastSweep=Date.now()
      await page.evaluate(()=>{
        if(document.querySelector('[role=dialog]')||document.querySelector('#main footer [contenteditable=true]')?.innerText.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim())return
        const pane=document.querySelector('#pane-side,[data-testid=chat-list]')
        if(pane)pane.scrollTop=0
      })
    }
    const rows = await unreadRows(page);
    let current = await identity(page,s.profileCheck ||= {});
    if (initial) {
      const prior = db.prepare("select body from inbox_state where id=1").get();
      seen = new Set(
        prior ? JSON.parse(prior.body) : backlog ? [] : rows.filter((row) => !knownReplyContact(row)).map((r) => r.fingerprint),
      );
      const store = () =>
        db
          .prepare("insert or replace into inbox_state values(1,?)")
          .run(JSON.stringify([...seen]));
      if (!prior) {
        for (const r of rows) {
          const number = r.title.replace(/[^0-9]/g, "");
          if (!/^\+?[0-9 ()-]{7,25}$/.test(r.title)) continue;
          const out = db
            .prepare(
              "select role,body,at from web_log where phone=? order by rowid desc limit 1",
            )
            .get(number);
          if (
            out &&
            ["AI", "Opening"].includes(out.role) &&
            out.at > Date.now() - 86400000
          ) {
            seen.delete(r.fingerprint);
            r.recent = true;
            verify.set(r.fingerprint, out.body);
          }
        }
        store();
      }
      s.store = store;
      
      initial = false;
      log("Inbox ready · watching for new direct messages");
      s.listening = true;
    }
    const present = new Set(rows.map((r) => r.fingerprint));
    const previousSize = seen.size;
    if(!backlog)for (const f of seen) if (!present.has(f)) seen.delete(f);
    if(seen.size>3000)seen.delete(seen.values().next().value)
    if (seen.size !== previousSize) s.store();
    const onScreen =
      current &&
      current.incoming &&
      (last.has(current.phone) || lookupLead?.(current.phone)?.waOK || hasConversation(current.phone)) &&
      last.get(current.phone) !== current.id;
    if(current && !onScreen){
      if(current.incoming && !last.has(current.phone) && lookupLead && !lookupLead(current.phone)?.waOK)
        log("Open chat · no verified opt-in for this number · review in Leads")
      last.set(current.phone,current.id)
    }
    const target = onScreen ? null : rows.find((r) => !seen.has(r.fingerprint));
    if (!target && !onScreen) {
      if(backlog&&!s.list.some(t=>t.pending||(!t.paused&&t.dirty))){
        s.scrollStep=await page.evaluate(offset=>{
          const pane=document.querySelector('#pane-side,[data-testid=chat-list]')
          if(!pane||document.querySelector('[role=dialog]')||document.querySelector('#main footer [contenteditable=true]')?.innerText.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim())return offset
          const max=pane.scrollHeight-pane.clientHeight
          if(max<=0)return 0
          const next=offset>=max?0:Math.min(max,offset+Math.floor(pane.clientHeight*.8))
          pane.scrollTop=next
          return next
        },s.scrollStep||0)
      }
      return
    }
    if (target) {
      if (
        await page
          .locator("#main footer [contenteditable=true]")
          .evaluateAll((els) => els.some((e) => e.innerText.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim()))
      )
        throw Error(
          "Draft present. Clear it manually to resume inbox discovery.",
        );
      const item = page
        .locator('[data-scout-row="' + target.index + '"]')
        .filter({ hasText: target.title });
      if (s.cancel || !s.inbox) return;
      if(await item.count()!==1)return;
      const firstItem = item.first();
      const rowPoint = typeof firstItem.boundingBox === 'function'
        ? await firstItem.boundingBox().catch(() => null)
        : null;
      if (rowPoint && cursor) await cursor(
        { x: rowPoint.x + rowPoint.width / 2, y: rowPoint.y + rowPoint.height / 2 },
        'Opening unread customer chat',
        { click: true, state: 'reading' },
      );
      await firstItem.click({ timeout: 9000 });
      s.current = null;
      current = null;
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 250));
        if (s.cancel || !s.inbox) return;
        const candidate = await identity(page,i===3);
        if (
          candidate &&
          (candidate.name === target.title ||
            candidate.phone === target.title.replace(/\D/g, "")) &&
          candidate.incoming
        ) {
          current = candidate;
          break;
        }
      }
      if (!current) {
        const tries = (retry.get(target.fingerprint) || 0) + 1;
        retry.set(target.fingerprint, tries);
        if (tries < 3) return;
        seen.add(target.fingerprint);
        s.store();
        ops?.issue("Unverified unread chat · " + target.title);
        log(
          "Skipped an unverified or non-direct unread chat. Review in WhatsApp.",
        );
        return;
      }
    }
    const { phone, id, name } = current;
    const snap = await snapshot(page, phone,true);
    if (s.cancel || !s.inbox) return;
    if (snap.rows.at(-1)?.id !== id) {
      // The chat changed between identity and capture. Read again on the next scan.
      return;
    }
    // Persist incoming WhatsApp turns as soon as the verified chat is read,
    // before AI generation or sending. A model outage must not hide the
    // customer's message from the Conversations tab.
    if (snap.rows.at(-1)?.incoming) {
      let start = snap.rows.length - 1;
      while (start > 0 && snap.rows[start - 1].incoming) start--;
      const saveInbound = db.prepare("insert or ignore into web_log values(?,?,?,?,?)");
      for (const message of snap.rows.slice(start).filter((row) => row.incoming && row.id)) {
        saveInbound.run("in:" + message.id, phone, Date.now(), "Customer", message.body || "[Attachment]");
      }
    }
    const attempts = reconcileAttempts(db, phone, snap.rows, (peer, status, reason) => {
      db.prepare("insert into whatsapp_status(phone,status,reason,at) values(?,?,?,?) on conflict(phone) do update set status=excluded.status,reason=excluded.reason,at=excluded.at")
        .run(peer, status, reason, Date.now());
    }, (message) => log(name + ' · ' + message));
    if(attempts.confirmedOpenings){
      const lead=findLead?.(phone);
      if(lead&&["New","Drafted"].includes(lead.stage))
        db.prepare("update leads set doc=? where id=?").run(JSON.stringify({...lead,stage:"Contacted"}),lead.id);
    }
    if (target && verify.has(target.fingerprint)) {
      const outgoing = snap.rows.findLast((m) => !m.incoming);
      const normalize = (x) => x?.trim().replace(/\s+/g, " ");
      const matches =
        outgoing &&
        normalize(outgoing.body) === normalize(verify.get(target.fingerprint));
      verify.delete(target.fingerprint);
      if (!matches) {
        // Leave this chat discoverable until its previous send is reconciled.
        last.set(phone, id);
        ops?.issue("Review previous conversation · " + name);
        return;
      }
    }
    if(snap.draft){
      if(s.draftId!==id)log(name+" · waiting for you to clear the draft")
      s.draftId=id
      return
    }
    s.draftId=null
    const prev = last.get(phone);
    last.set(phone, id);
    s.current = phone;
    const currentAttemptKey = 'reply:' + createHash("sha256").update(phone+":"+id).digest("hex");
    const loggedReply = db.prepare("select role from web_log where k=?").get(currentAttemptKey);
    if (snap.draft || wa.blocked(phone) || (loggedReply && loggedReply.role !== 'Attempt'))
      return;
    if(attempts.unresolved.some((attempt) => attempt.k === currentAttemptKey)){
      log(name+" · reply remains pending confirmation; no duplicate sent")
      return
    }
    const active = s.list.find((t) => t.phone === phone && !t.paused);
    if (active?.started) {
      if(!active.pending && !active.recover && !active.catchUp){
        const team=snap.rows.findLast(m=>!m.incoming)
        if(team && !team.failed)active.cursor=team.id
      }
      active.dirty = true;
      return;
    }
    if (active) {
      active.paused = true;
      active.status = "Paused";
      active.reason = "Incoming message superseded opening";
    }
    if((backlog || lookupLead) && !lookupLead?.(phone)){
      log("Unknown sender · verify contact in Leads before automation");ops?.issue("Unknown sender · review before automation")
      return
    }
    const lead = findLead(phone, name);
    if (
      !lead ||
      lead.sample ||
      lead.deletedAt ||
      ["Blocked", "Lost"].includes(lead.stage) ||
      sales?.held(lead.id)
    )
      return;
    if (attemptedReplies.get(phone) === id) return;
    attemptedReplies.set(phone, id);
    let count = snap.rows.length;
    const pos = snap.rows.findIndex((m) => m.id === prev);
    // Determine the unanswered tail by direction, not unread badge count.
    if (count < 1) return;
    let first = snap.rows.length - 1;
    while (
      first > 0 &&
      snap.rows.length - first < count &&
      snap.rows[first - 1].incoming
    )
      first--;
    const t = {
      id: lead.id,
      phone,
      name: lead.name,
      inbound: true, dirty:true,
      started: true,
      cursor: snap.rows[first - 1]?.id,
      status: "Watching · incoming chat",
    };
    db.prepare("insert or replace into pending_inbox values(?,?,?,?,?)").run(
      phone,
      lead.id,
      id,
      t.cursor ?? null,
      Date.now(),
    );
    // Persist the processing job before retiring its unread badge. This makes
    // discovery restart-safe if the worker exits between these two steps.
    if (target) {
      seen.add(target.fingerprint);
      retry.delete(target.fingerprint);
      s.store();
    }
    s.list=s.list.filter(q=>!q.inbound||!q.paused||q.phone!==phone)
    s.list.unshift(t);
    log(lead.name + " · Incoming customer message");
  };
}
