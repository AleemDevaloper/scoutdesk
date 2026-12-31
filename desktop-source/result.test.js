import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {contactViaUI} from './prospect.js'
import {openingDecision,snapshot} from './web-agent.js'
test('first message decisions',()=>{
 const outgoing=body=>({body,incoming:false})
 assert.equal(openingDecision([], 'Hello'),'open')
 assert.equal(openingDecision([outgoing('Old topic')], 'Hello'),'skip')
 assert.equal(openingDecision([outgoing('HELLO!')], 'Hello'),'skip')
 assert.equal(openingDecision([{body:'Aoa',incoming:true}], 'Hello'),'reply')
 assert.equal(openingDecision([{...outgoing('Hi'),failed:true}], 'Hello'),'skip')
})
test('saved result with same-name rows, nested header, rejects incorrect recipient',async t=>{
 const b=await launch();t.after(()=>b.close())
 const page=await b.newPage()
 const phone='447700900123'
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div>
 <button title="New chat" onclick="drawer.hidden=false">+</button>
 <section hidden id=drawer><div><h2>New chat</h2><input aria-label=Search></div>
 <div role=list><div role=row onclick="window.bad=true">Example<br>+44 7700 900124</div>
 <div role=row onclick="window.selected=true;drawer.hidden=true;document.querySelector('main').hidden=false"><span title=Example>Example</span><br>+44 7700 900123</div></div></section>
 <main id=main hidden><header><span title="+447700900124">Example</span></header><footer><div contenteditable=true role=textbox></div></footer></main>`}))
 await page.goto('https://web.whatsapp.com/')
 await assert.rejects(contactViaUI(page,phone,'Example',false,async()=>!!await snapshot(page,phone,true)),/recipient number mismatch/)
 assert.deepEqual(await page.evaluate(()=>[!!window.selected,!!window.bad]),[true,false])
})
