import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {DatabaseSync} from 'node:sqlite'
import {webAgent} from './web-agent.js'
import {ledger} from './reconciliation.js'
test('read conversation without unread badge recovers once and records both sides',async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'Monday',HUMAN_CONTACT:'Sales'})
 const db=new DatabaseSync(':memory:'),b=await launch(),ctx=await b.newContext()
 const phone='447700900123',lead={id:1,name:'Example',phone,stage:'Contacted',waOK:true}
 let sent=0
 await ctx.exposeFunction('countSend',()=>sent++)
 await ctx.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div>${r.request().url().includes('phone=')?`<main id=main><header><span title="+${phone}">+${phone}</span></header>
 <section id=rows><div class=message-out data-id="true_${phone}@c.us_A">Hello</div><div class=message-in data-id="false_${phone}@c.us_B">Hours?</div><div class=message-in data-id="false_${phone}@c.us_C">Monday?</div></section>
 <footer><div contenteditable=true role=textbox id=box></div><button aria-label=Send onclick="countSend();let m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_D';m.innerText=box.innerText;box.textContent='';rows.append(m)">Send</button></footer></main>`:''}`}))
 const a=webAgent({db,get:()=>lead,findLead:()=>lead,lookupLead:()=>lead,listContacts:()=>[lead],write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,interval:80,model:async(_,x)=>{assert.equal(x.conversation.length,3);return {handoff:false,body:'Monday at 9.'}}})
 t.after(async()=>{await a.action('webStop');await b.close();db.close()})
 db.prepare('insert into web_log values(?,?,?,?,?)').run('first:'+phone,phone,Date.now(),'Opening','Hello')
 await a.action('webOpen');await a.action('webInbox',{enabled:true})
 for(let i=0;i<100&&ledger(db).list(phone).length<4;i++)await new Promise(r=>setTimeout(r,100))
 assert.equal(sent,1,JSON.stringify((await a.action('webStatus')).logs))
 assert.equal(ledger(db).list(phone).length,4)
 assert.equal(ledger(db).next([lead]),undefined)
})
