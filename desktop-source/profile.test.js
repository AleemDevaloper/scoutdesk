import {test} from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {snapshot,sendVisible} from './web-agent.js'
import {identity} from './inbox-watch.js'
const phone='447700900123'
async function fixture(t,html){
 const b=await launch(); t.after(()=>b.close())
 const page=await b.newPage()
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}))
 await page.goto('https://web.whatsapp.com/')
 return page
}
test('delayed business profile allows writing only after phone verification',async t=>{
 const p=await fixture(t,`<main id=main><header><span title="Example" onclick="setTimeout(()=>panel.hidden=false,6200)">Example</span></header>
 <section id=messages></section><footer><div id=box contenteditable=true role=textbox></div><button aria-label="Send" onclick="window.sent=(window.sent||0)+1;messages.innerHTML='<div class=message-out data-id=true_${phone}@c.us_1>'+box.innerText+'</div>';box.innerText=''">Send</button></footer></main>
 <section hidden id=panel data-testid="business-info-drawer"><header><button aria-label=Close onclick="panel.hidden=true">x</button>Business profile</header><a href="tel:+44-7700-900123">Call</a></section>`)
 const prior=await snapshot(p,phone,true)
 let attempts=0
 await sendVisible(p,phone,prior,'Hello from Zylvoo',()=>{},()=>attempts++)
 assert.equal(attempts,1)
 assert.equal(await p.evaluate(()=>window.sent),1)
 assert.equal(await p.locator('.message-out').innerText(),'Hello from Zylvoo')
})
test('inbox uses explicit contact action and checks late phone text before reading Aoa',async t=>{
 const p=await fixture(t,`<main id=main><header><span title="Example">Example</span><button aria-label="Contact info" onclick="panel.hidden=false;setTimeout(()=>num.innerText='Phone: +44 7700 900123',350)">i</button></header><div class=message-in data-id="false_777@lid_foo">Aoa</div><footer><div contenteditable=true role=textbox></div></footer></main>
 <aside hidden id=panel aria-label="Contact details"><button title="Close" onclick="panel.hidden=true">X</button><div id=num></div></aside>`)
 const who=await identity(p,true)
 assert.equal(who.phone,phone)
 assert.equal((await snapshot(p,phone,true)).rows.at(-1).body,'Aoa')
})
