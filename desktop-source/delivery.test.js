import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {addContact} from './prospect.js'
import {snapshot,sendVisible,matchesBubble} from './web-agent.js'
const phone='447700900123',lead={name:'North Bay',phone}
test('outgoing match rejects incoming, failed, partial and additional text',()=>{
 const row={id:'id',body:'Line one\nLine two'}
 assert.ok(matchesBubble(row,'Line one Line two'))
 for(const x of [{failed:true},{incoming:true},{body:'Line one'},{body:'Line one Line two offer'}])assert.ok(!matchesBubble({...row,...x},row.body))
})
test('contact drawer, country selection, tick and multipart confirmation click once', {timeout:100000},async t=>{
 const b=await launch();t.after(()=>b.close())
 const p=await b.newPage()
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<button aria-label="New chat">+</button><button>New contact</button>
 <form><div aria-label="First name" contenteditable="true"></div><select aria-label="Country code"><option>PK +92</option><option>UK +44</option></select>
 <label>Phone number</label><div id="phone" aria-label="Phone number" contenteditable="true" oninput="if(this.innerText.length===10)setTimeout(()=>document.querySelector('button[disabled]').disabled=false,200)"></div>
 <button type="button" disabled aria-label="Done" onclick="this.form.hidden=true;document.querySelector('main').hidden=false"><span data-icon="checkmark">✓</span></button></form>
 <main hidden id="main"><header><span title="+${phone}">+${phone}</span></header><div id="messages"></div><footer><div id="box" role="textbox" contenteditable="true"></div><button aria-label="Send" onclick="window.sent=(window.sent||0)+1;box.innerText='';setTimeout(()=>messages.innerHTML='<div class=message-out data-id=true_${phone}@c.us_1><span class=selectable-text>Hello</span><span class=selectable-text>North Bay</span><time>17:12</time></div>',700)">Send</button></footer></main>`}))
 await p.goto('https://web.whatsapp.com/')
 await addContact(p,lead)
 assert.equal(await p.locator('#phone').textContent(),phone.slice(2))
 let reserved=0
 const id=await sendVisible(p,phone,await snapshot(p,phone),'Hello North Bay',()=>{},()=>reserved++)
 assert.equal(id,'true_'+phone+'@c.us_1');assert.equal(reserved,1);assert.equal(await p.evaluate(()=>window.sent),1)
 await p.reload();await p.evaluate(()=>{document.querySelector("label").textContent="Not on WhatsApp"})
 await assert.rejects(addContact(p,lead),/unavailable/)
 assert.ok(await p.locator('form').isVisible())
})
