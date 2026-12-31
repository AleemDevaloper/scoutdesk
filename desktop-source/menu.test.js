import {test} from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {addContact} from './prospect.js'
test('menu row with nested icon, directional marks and country in accessible label',async t=>{
 const b=await launch();t.after(()=>b.close())
 const p=await b.newPage()
 await p.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:`<button title="New chat" onclick="drawer.hidden=false">+</button>
 <div id=pane-side><span>New contact</span></div>
 <section hidden id=drawer><div role=menuitem tabindex=0 onclick="f.hidden=false;this.hidden=true"><span data-icon="contact-add"></span><span>‎New contact‎</span></div>
 <form hidden id=f><input placeholder="First name"><button type=button onclick="this.hidden=true;fields.hidden=false">Add phone number</button>
 <div hidden id=fields><button type=button aria-label="Country code: Pakistan (+۹۲)">PK</button>
 <input type=tel placeholder="Phone" oninput="valid.hidden=false"><span id=valid hidden>This phone number is on WhatsApp</span></div>
 <button type=button aria-label=Save onclick="this.form.hidden=true">Save</button></form></section>`}))
 await p.goto('https://web.whatsapp.com/')
 await addContact(p,{name:'Test',phone:'923001234567'})
 assert.equal(await p.locator('input[type=tel]').inputValue(),'3001234567')
})
