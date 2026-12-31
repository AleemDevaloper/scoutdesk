import {test} from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {addContact} from './prospect.js'
test('ignored New contact click, two phone fields and replaced input after blur',async t=>{
 const b=await launch()
 t.after(()=>b.close())
 const p=await b.newPage()
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<script>let clicks=0,saves=0,resets=0</script>
 <button title="New chat" onclick="setTimeout(()=>create.hidden=false,250)">+</button>
 <button hidden id=create aria-label="New contact" onclick="if(++clicks===2){contact.hidden=false;this.hidden=true}"><span>+</span></button>
 <form id=contact hidden>
 <input placeholder="First name"><input placeholder="Last name">
 <button type=button onclick="setTimeout(()=>{this.hidden=true;fields.hidden=false},250)"><span>Add phone number</span></button>
 <div hidden id=fields><input id=prefix type=tel value="+92">
 <label>Phone<input id=number type=tel onblur="if(!resets++){let copy=this.cloneNode();copy.value='';this.replaceWith(copy)}else{result.hidden=false}"></label>
 <output hidden id=result>This phone number is on WhatsApp.</output></div>
 <button type=button aria-label=Save onclick="saves++;this.form.hidden=true">✓</button></form>`}))
 await p.goto('https://web.whatsapp.com/')
 const log=[]
 await addContact(p,{name:'Example',phone:'+92 300 1234567'},s=>log.push(s))
 assert.deepEqual(await p.evaluate(()=>[clicks,saves,document.querySelector('#prefix').value,document.querySelector('#number').value]),[2,1,'+92','3001234567'])
 assert.ok(log.some(x=>x.includes('try 2')))
})
