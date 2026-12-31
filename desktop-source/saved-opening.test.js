import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {DatabaseSync} from 'node:sqlite'
import {webAgent} from './web-agent.js'
import {contextForReply} from './reconciliation.js'
for(const scenario of ['empty','old'])test('saved contact without opening '+scenario,async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'UK support',HUMAN_CONTACT:'Sales'})
 const db=new DatabaseSync(':memory:'),b=await launch(),ctx=await b.newContext()
 const phone='447700900123',lead={id:1,name:'Example',phone,stage:'New',waOK:true,waOptInEvidence:{source:'test'}}
 let calls=0,links=0
 const rows=scenario==='empty'?'':'<div class=message-out data-id=true_447700900123@c.us_1>Thanks for yesterday</div>'
 await ctx.route('**/*',r=>{
 if(r.request().url()!=='https://web.whatsapp.com/'){links++;return r.abort()}
 return r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div><button title="New chat" onclick="if(window.viewed){drawer.hidden=false}else create.hidden=false">+</button>
 <button hidden id=create onclick="this.hidden=true;f.hidden=false">New contact</button>
 <form id=f hidden><input placeholder="First name"><button type=button onclick="fields.hidden=false;this.hidden=true">Add phone number</button>
 <div hidden id=fields><input type=tel value="+44"><input type=tel aria-label=Phone oninput="result.hidden=false">
 <div id=result hidden>This phone number is already in your contacts.<button type=button aria-label="View contact" onclick="window.viewed=true;f.hidden=true;window.saved=true">Open</button></div></div></form>
 <section id=drawer hidden><h2>New chat</h2><input aria-label="Search" oninput="candidate.hidden=this.value!=='Example'"><div hidden id=candidate role=row onclick="drawer.hidden=true;document.querySelector('main').hidden=false"><span title="Example">Example</span></div></section>
 <button hidden id=msg onclick="this.hidden=true;document.querySelector('main').hidden=false">Message</button>
 <main hidden id=main><header><span title="+${phone}">+${phone}</span></header><section id=rows style="height:300px;overflow-y:auto">${rows}</section>
 <footer><div contenteditable=true role=textbox id=box></div><button aria-label=Send onclick="window.sent=(window.sent||0)+1;let m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_D';m.innerText=box.innerText;box.textContent='';rows.append(m)">Send</button></footer></main>`})})
 const a=webAgent({db,get:()=>lead,findLead:()=>lead,lookupLead:()=>lead,write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,interval:90,model:async(_,x)=>{calls++;assert.equal(x.conversation.length,64);assert.equal(x.conversation[0].body,'Need a CRM');assert.equal(x.conversation.at(-1).body,'Can you email?');return {handoff:false,body:'Which email works best?'}}})
 t.after(async()=>{await a.action('webStop');await b.close();db.close()})
 await a.action('webOpen');await a.action('webMode',{mode:'add'})
 const plan=await a.action('webPreview',{ids:[1],text:'Never repeat',intro:true,auto:false})
 await a.action('webStart',{token:plan.token})
 for(let i=0;i<300&&(await a.action('webStatus')).running;i++)await new Promise(r=>setTimeout(r,150))
 const logs=JSON.stringify((await a.action('webStatus')).logs)
 const expectedSent=scenario==='empty'?1:0
 assert.deepEqual(await ctx.pages()[0].evaluate(()=>[window.viewed,window.sent||0]),[true,expectedSent],logs)
 assert.equal(calls,0)
 assert.equal(links,0)
 assert.equal(db.prepare("select count(*) n from web_log where role='Opening'").get().n,expectedSent)
})
