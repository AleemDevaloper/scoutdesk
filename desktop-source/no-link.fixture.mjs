import {embedded} from './desktop/engine.js'
import {webAgent} from './web-agent.js'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const ctx=await embedded(),p=ctx.pages()[0],db=new DatabaseSync(':memory:')
let links=0
const phone='447700900123', lead={name:'Scoutdesk Test',phone,id:1,stage:'New',waOK:true,waOptInEvidence:{source:'fixture'}}
await ctx.route('**/*',r=>{
 if(r.request().url()!=='https://web.whatsapp.com/'){links++;return r.abort()}
 return r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div>
 <button aria-label="New chat" onclick="newContact.hidden=false">+</button>
 <button hidden id=newContact onclick="contact.hidden=false;this.hidden=true">New contact</button>
 <form hidden id=contact><input placeholder="First name" id=fname>
 <button type=button onclick="fields.hidden=false;this.hidden=true">Add phone number</button>
 <div hidden id=fields><input type=tel value="+44"><input aria-label=Phone type=tel id=tel oninput="valid.hidden=false">
 <span id=valid hidden>This phone number is on WhatsApp</span></div>
 <button type=button aria-label=Save onclick="contact.hidden=true;msg.hidden=false;window.saved=[fname.value,tel.value]">✓</button></form>
 <button hidden id=msg onclick="this.hidden=true;document.querySelector('main').hidden=false">Message</button>
 <main hidden id=main><header><span title="Scoutdesk Test" onclick="info.hidden=false">Scoutdesk Test</span></header>
 <section id=messages></section><footer><div id=box contenteditable=true role=textbox></div><button aria-label=Send onclick="window.sent=(window.sent||0)+1;messages.innerHTML='<div class=message-out data-id=true_447700900123@c.us_A>'+box.innerText+'</div>';box.innerText=''">Send</button></footer></main>
 <aside hidden id=info>Contact info<span dir=auto>+44 7700900123</span></aside><script>onkeydown=e=>{if(e.key==='Escape')info.hidden=true}</script>`})
})
const agent=webAgent({db,get:()=>lead,lookupLead:()=>lead,write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,interval:150})
const act=(a,x)=>agent.action(a,x)
await act('webOpen')
await act('webMode',{mode:'add'})
const plan=await act('webPreview',{ids:[1],intro:true,auto:false,text:'Scoutdesk test'})
await act('webStart',{token:plan.token})
for(let i=0;i<200&&(await act('webStatus')).running;i++)await new Promise(r=>setTimeout(r,200))
console.log((await act('webStatus')).logs)
assert.equal(links,0)
assert.deepEqual(await p.evaluate(()=>window.saved),[lead.name,phone.slice(2)])
assert.equal(await p.evaluate(()=>window.sent),1)
assert.equal(db.prepare('select role from web_log').get()?.role,'Opening')
console.log('PASS Electron contact fixture: verified name, national phone, Save, Message, recipient, one send, zero direct link requests.')
await ctx.close()
