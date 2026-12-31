import test from "node:test";
import assert from "node:assert/strict";
import { duplicates, addContact } from "./prospect.js";
import { webAgent } from "./web-agent.js";
import { DatabaseSync } from "node:sqlite";
import { launch } from "./browser.js";
import { salesDesk } from "./sales.js";
import {policy,enforce} from "./rules71.js"
test(
  "Existing unread voice becomes Urdu + English transcript, contextual reply and escalation",
  { timeout: 95000 },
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
    const leads = [{id:1,name:"Sam",phone:"447700900800",waOK:true,stage:"Contacted"}],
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
      lookupLead: phone=>leads.find(l=>l.phone===phone),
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
      model: async (system, input) => {
        assert.match(input.facts, /shop opens/);
        assert.match(system,/Ayesha/);assert.match(input.conversation.at(-1).body,/دکان/);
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
        body: `<div id="pane-side"></div>
 <main id="main"><header></header><section></section><footer><div contenteditable="true" role="textbox"></div><button aria-label="Send">Send</button></footer></main>
 <script>
 function bubble(text,inbound=true){
 const el=document.createElement('div')
 el.className=inbound?'message-in':'message-out'
 el.dataset.id=(!inbound)+'_447700900800@c.us_'+document.querySelectorAll('[data-id]').length
 const span=document.createElement('span');span.className='selectable-text';span.textContent=text;el.append(span);document.querySelector('section').append(el)
 }
 function incoming(){const row=document.createElement('div');row.role='row';row.innerHTML='<span title="Sam">Sam</span><i aria-label="1 unread message">1</i>';document.getElementById('pane-side').append(row)
 row.onclick=()=>{row.querySelector('i').remove();document.querySelector('header').innerHTML='<span title="Sam">Sam</span>';bubble('')
 const audio=document.createElement('audio')
 audio.src=URL.createObjectURL(new Blob([Uint8Array.from(atob('UklGRqQMAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YYAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='),c=>c.charCodeAt(0))],{type:'audio/wav'}))
 document.querySelector('.message-in').append(audio)}}
 document.querySelector('button').onclick=()=>{const b=document.querySelector('[contenteditable]');bubble(b.innerText,false);b.textContent=''}
 </script>`,
      }),
    );
    await act("webOpen");
    const page = ctx.pages()[0];
    const owner={owner:true},rules=policy(db)
    assert.throws(()=>rules.action({save:true},{}))
    rules.action({save:true,identity:"Ayesha",instructions:"Speak Urdu",voice:true,backlog:true,escalate:"manager",forbidden:"Guaranteed"},owner)
    assert.throws(()=>enforce(rules.read(),'GUARANTEED','forbidden'))
    process.env.OPENROUTER_API_KEY="mock"
    const old=global.fetch
    t.after(()=>global.fetch=old)
    global.fetch=async(url,opt)=>{
      assert.match(JSON.parse(opt.body).input.at(-1).content.at(-1).input_audio.data,/^UklG/)
      return Response.json({output:[{role:'assistant',type:'message',content:[{type:'output_text',text:JSON.stringify({transcript:"دکان کب open ہوتی ہے؟",unclear:false})}]}]})
    }
    await page.evaluate(()=>{document.querySelector('#pane-side').innerHTML='';incoming()})
    await act("webInbox", { enabled: true });
    const until = async (predicate) => {
      for (let i = 0; i < 280; i++) {
        const s = await act("webStatus");
        if (predicate(s)) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.fail(JSON.stringify(await act("webStatus")));
    };
    await until((s) => s.listening);
    await until(s=>s.replies===1)
    assert.equal((await act("webHistory",{id:1}))[0].body,"دکان کب open ہوتی ہے؟")
    await page.evaluate(()=>bubble('manager please'))
    await until(()=>sales.held(1))
    assert.equal(calls,1)
    assert.equal(await page.locator('.message-out').count(),1)
  })
