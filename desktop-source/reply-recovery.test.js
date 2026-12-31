import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {webAgent,snapshot} from './web-agent.js'
import {launch} from './browser.js'
import {ledger} from './reconciliation.js'

test('an unavailable chat cannot monopolize scans and the finished batch is prioritized',()=>{
 const db=new DatabaseSync(':memory:'), archive=ledger(db)
 const leads=['447700900111','447700900112','447700900113'].map(phone=>({phone}))
 archive.capture(leads[2].phone,[])
 archive.revisit([leads[2].phone])
 assert.equal(archive.next(leads),leads[2])
 archive.markChecked(leads[2].phone)
 assert.equal(archive.next(leads),leads[0])
 archive.markChecked(leads[0].phone)
 assert.equal(archive.next(leads),leads[1])
 db.close()
})

test('an already logged inbound message is answered once, excluding quoted content', {timeout:25000},async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'Monday',HUMAN_CONTACT:'Sales'})
 const db=new DatabaseSync(':memory:'),b=await launch(),ctx=await b.newContext()
 const phone='447700900123',lead={id:1,name:'Test',phone,stage:'Replied',waOK:true},id='false_'+phone+'@c.us_B'
 let sends=0
 await ctx.exposeFunction('countSend',()=>sends++)
 await ctx.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div><main id=main><header><span title="+${phone}">+${phone}</span></header>
 <section id=rows><div class=message-out data-id="true_${phone}@c.us_A">Hello</div>
 <div class=message-in data-id="${id}"><div data-testid=quoted-message><span class=selectable-text>Old question</span></div><div data-testid=msg-text>Hours?</div></div></section>
 <footer><div contenteditable=true role=textbox id=box></div><button aria-label=Send onclick="countSend();let m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_D';m.innerText=box.innerText;box.textContent='';rows.append(m)">Send</button></footer></main>`}))
 const a=webAgent({db,get:()=>lead,findLead:()=>lead,lookupLead:()=>lead,write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,interval:75,model:async(_,x)=>{assert.equal(x.conversation.at(-1).body,'Hours?');return {handoff:false,body:'Monday at 9.'}}})
 t.after(async()=>{await a.action('webStop');await b.close();db.close()})
 const insert=db.prepare('insert into web_log values(?,?,?,?,?)')
 insert.run('first:'+phone,phone,Date.now(),'Opening','Hello')
 insert.run('in:'+id,phone,Date.now(),'Customer','Hours?')
 await a.action('webOpen')
 assert.equal((await snapshot(ctx.pages()[0],phone)).rows.at(-1).body,'Hours?')
 await a.action('webInbox',{enabled:true})
 const key='reply:'+createHash('sha256').update(phone+':'+id).digest('hex')
 for(let i=0;i<100&&db.prepare("select role from web_log where k=?").get(key)?.role!=='AI';i++)await new Promise(r=>setTimeout(r,100))
 assert.equal(db.prepare("select role from web_log where k=?").get(key)?.role,'AI',JSON.stringify((await a.action('webStatus')).logs))
 assert.equal(sends,1)
 await a.action('webInbox',{enabled:false})
 assert.equal((await a.action('webStatus')).armed,false)
})
