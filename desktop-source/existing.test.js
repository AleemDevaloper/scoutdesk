import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {DatabaseSync} from 'node:sqlite'
import {webAgent} from './web-agent.js'
import {contextForReply} from './reconciliation.js'
test('long conversation summarization keeps early facts and newest text',async()=>{
 const rows=Array.from({length:65},(_,i)=>({incoming:true,body:i+':'+('x'.repeat(500))}))
 const result=await contextForReply(rows,async(_,x)=>({summary:x.previousSummary||x.conversation[0].body}),()=>{})
 assert.equal(result[0].body,rows[0].body)
 assert.equal(result.at(-1).body,rows.at(-1).body)
})
for(const answered of [true,false])test('View contact, no unread badge, last sender '+(answered?'team':'customer'),async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'UK support',HUMAN_CONTACT:'Sales'})
 const db=new DatabaseSync(':memory:'),b=await launch(),ctx=await b.newContext()
 const phone='447700900123',lead={id:1,name:'Example',phone,stage:'New',waOK:true,waOptInEvidence:{source:'test'}}
 let calls=0,links=0
 const rows=Array.from({length:64},(_,i)=>{
   const incoming=i===0||i>=62
   return '<div data-id="'+(!incoming)+'_'+phone+'@c.us_'+i+'" class="message-'+(incoming?'in':'out')+'">'+(i===0?'Need a CRM':i===62?'How long?':i===63?'Can you email?':'Earlier '+i)+'</div>'
 }).join('')+(answered?'<div class=message-out data-id=true_447700900123@c.us_65>Never repeat!</div>':'')
 await ctx.route('**/*',r=>{
 if(r.request().url()!=='https://web.whatsapp.com/'){links++;return r.abort()}
 return r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div><button title="New chat" onclick="create.hidden=false">+</button>
 <button hidden id=create onclick="this.hidden=true;f.hidden=false">New contact</button>
 <form id=f hidden><input placeholder="First name"><button type=button onclick="fields.hidden=false;this.hidden=true">Add phone number</button>
 <div hidden id=fields><input type=tel value="+44"><input type=tel aria-label=Phone oninput="result.hidden=false">
 <div id=result hidden>This phone number is already in your contacts.<button type=button aria-label="View contact" onclick="window.viewed=true;f.hidden=true;msg.hidden=false">Open</button></div></div></form>
 <button hidden id=msg onclick="this.hidden=true;document.querySelector('main').hidden=false">Message</button>
 <main hidden id=main><header><span title="+${phone}">+${phone}</span></header><section id=rows style="height:300px;overflow-y:auto">${rows}</section>
 <footer><div contenteditable=true role=textbox id=box></div><button aria-label=Send onclick="window.sent=(window.sent||0)+1;let m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_D';m.innerText=box.innerText;box.textContent='';rows.append(m)">Send</button></footer></main>`})})
 const a=webAgent({db,get:()=>lead,findLead:()=>lead,lookupLead:()=>lead,write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,interval:90,model:async(_,x)=>{calls++;assert.equal(x.conversation.length,64);assert.equal(x.conversation[0].body,'Need a CRM');assert.equal(x.conversation.at(-1).body,'Can you email?');return {handoff:false,body:'Which email works best?'}}})
 t.after(async()=>{await a.action('webStop');await b.close();db.close()})
 await a.action('webOpen');await a.action('webMode',{mode:'add'})
 const plan=await a.action('webPreview',{ids:[1],text:'Never repeat',intro:true,auto:true})
 await a.action('webStart',{token:plan.token})
 for(let i=0;i<300&&(await a.action('webStatus')).running;i++)await new Promise(r=>setTimeout(r,150))
 const logs=JSON.stringify((await a.action('webStatus')).logs)
 assert.deepEqual(await ctx.pages()[0].evaluate(()=>[window.viewed,window.sent||0]),[true,answered?0:1],logs)
 assert.equal(calls,answered?0:1)
 assert.equal(links,0)
 assert.equal(db.prepare("select count(*) n from web_log where role='Opening'").get().n,0)
})
