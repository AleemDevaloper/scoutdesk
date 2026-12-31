import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {DatabaseSync} from 'node:sqlite'
import {webAgent} from './web-agent.js'
import {snapshot,sendVisible} from './web-agent.js'
for(const named of [false,true])test('new contact saves and sends once with delayed Send control, name only '+named,async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'UK support',HUMAN_CONTACT:'Sales'})
 const db=new DatabaseSync(':memory:'),b=await launch(),ctx=await b.newContext()
 const phone='447700900123',lead={id:1,name:'Example',phone,stage:'New',waOK:true,waOptInEvidence:{source:'test'}}
 let calls=0,links=0
 const rows=''
 const header=named?'<span title="Example" onclick="panel.hidden=false">Example</span>':'<span title="+'+phone+'">+'+phone+'</span>'
 await ctx.route('**/*',r=>{
 if(r.request().url()!=='https://web.whatsapp.com/'){links++;return r.abort()}
 return r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div><button title="New chat" onclick="if(window.viewed){drawer.hidden=false}else create.hidden=false">+</button>
 <button hidden id=create onclick="this.hidden=true;f.hidden=false">New contact</button>
 <form id=f hidden><input placeholder="First name"><button type=button onclick="fields.hidden=false;this.hidden=true">Add phone number</button>
 <div hidden id=fields><input type=tel value="+44"><input type=tel aria-label=Phone oninput="result.hidden=false">
 <div id=result hidden>This phone number is on WhatsApp<button type=button onclick="window.viewed=true;f.hidden=true;document.querySelector('main').hidden=false;setTimeout(()=>box.hidden=false,1600)">Save</button></div></div></form>
 <section id=drawer hidden><h2>New chat</h2><input aria-label="Search" oninput="candidate.hidden=this.value!=='Example'"><div hidden id=candidate role=row onclick="drawer.hidden=true;document.querySelector('main').hidden=false"><span title="Example">Example</span></div></section>
 <button hidden id=msg onclick="this.hidden=true;document.querySelector('main').hidden=false">Message</button>
 <main hidden id=main><div>Messages and calls are end-to-end encrypted</div><div>This business is now using a secure service from Meta to manage this chat.</div><header>${header}</header><section id=rows style="height:300px;overflow-y:auto">${rows}</section>
 <footer><div contenteditable=true role=textbox id=box hidden oninput="if(!window.dropped){window.dropped=true;this.innerText='';return}setTimeout(()=>sendBtn.hidden=false,500)"></div><button id=sendBtn hidden aria-label="Send message" onclick="window.sent=(window.sent||0)+1;let m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_D';m.innerText=box.innerText;box.textContent='';rows.append(m)">Send</button></footer></main><aside id=panel hidden><h2>Contact info</h2><span>+44 7700 900123</span><button aria-label=Close onclick="panel.hidden=true">X</button></aside>`})})
 const a=webAgent({db,get:()=>lead,findLead:()=>lead,lookupLead:()=>lead,write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,interval:90,model:async(_,x)=>{calls++;assert.equal(x.conversation.length,64);assert.equal(x.conversation[0].body,'Need a CRM');assert.equal(x.conversation.at(-1).body,'Can you email?');return {handoff:false,body:'Which email works best?'}}})
 t.after(async()=>{await a.action('webStop');await b.close();db.close()})
 await a.action('webOpen');await a.action('webMode',{mode:'add'})
 const plan=await a.action('webPreview',{ids:[1],text:'Hello, this is Zylvoo. We help growing organizations improve business operations with Business software, AI integration and automation, ERP, HRMS, retail POS, school management, custom software and websites. Would a brief overview of our solution areas be useful?',intro:true,auto:false})
 await a.action('webStart',{token:plan.token})
 for(let i=0;i<300&&(await a.action('webStatus')).running;i++)await new Promise(r=>setTimeout(r,150))
 const logs=JSON.stringify((await a.action('webStatus')).logs)
 assert.deepEqual(await ctx.pages()[0].evaluate(()=>[window.viewed,window.sent||0]),[true,1],logs)
 assert.equal(await ctx.pages()[0].locator('.message-out').innerText(),'Hello, this is Zylvoo. We help growing organizations improve business operations with Business software, AI integration and automation, ERP, HRMS, retail POS, school management, custom software and websites. Would a brief overview of our solution areas be useful?')
 assert.equal(calls,0)
 assert.equal(links,0)
 assert.equal(db.prepare("select count(*) n from web_log where role='Opening'").get().n,1)
})
test('customer writing during delayed send cancels opening before reservation',async t=>{
 const b=await launch();t.after(()=>b.close())
 const p=await b.newPage(),phone='447700900123'
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<main id=main><header><span title="+${phone}">+${phone}</span></header>
 <div hidden id=incoming data-id="false_${phone}@c.us_A">Question?</div>
 <footer><div role=textbox contenteditable=true oninput="setTimeout(()=>{incoming.hidden=false;incoming.className='message-in';sendBtn.hidden=false},300)"></div>
 <button hidden id=sendBtn aria-label=Send onclick="window.clicked=true">Send</button></footer></main>`}))
 await p.goto('https://web.whatsapp.com/')
 let attempts=0
 await assert.rejects(sendVisible(p,phone,await snapshot(p,phone),'Hello',()=>{},()=>attempts++),/Chat or draft changed/)
 assert.equal(attempts,0)
 assert.equal(await p.evaluate(()=>!!window.clicked),false)
})
