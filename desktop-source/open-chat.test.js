import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {DatabaseSync} from 'node:sqlite'
import {webAgent} from './web-agent.js'
for(const lid of [false,true])test('manual hi then Aoa in open chat, no badge or campaign, lid='+lid,async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'Support',HUMAN_CONTACT:'Sales'})
 const db=new DatabaseSync(':memory:'),b=await launch(),ctx=await b.newContext()
 const phone='923001234567',lead={id:1,name:'Abu Gi',phone,stage:'Contacted',waOK:true}
 const peer=lid?'123456789@lid':phone+'@c.us'
 let calls=0
 await ctx.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div>
 <main id=main><header><span title="Abu Gi" onclick="document.querySelector('aside').hidden=false">Abu Gi</span></header>
 <section id=rows></section>
 <footer><div contenteditable=true role=textbox id=box hidden oninput="if(!window.dropped){window.dropped=true;this.innerText=''}"></div><button aria-label=Send onclick="bubble(false,box.innerText);box.textContent=''">Send</button></footer></main>
 <aside hidden><h2>Contact info</h2><button aria-label="Close" onclick="this.parentElement.hidden=true">X</button><span dir=ltr>+${phone}</span></aside>
 <script>
 function bubble(inbound,text){const m=document.createElement('div');m.className=inbound?'message-in':'message-out';m.dataset.id=(!inbound)+'_${peer}_'+rows.children.length;m.innerText=text;rows.append(m)}
 setTimeout(()=>box.hidden=false,850);bubble(false,'hi');bubble(true,'Yes');bubble(true,'Hlo');bubble(false,'hi');bubble(true,'Aoa')
 </script>`}))
 const a=webAgent({db,get:()=>lead,findLead:()=>lead,lookupLead:p=>p===phone?lead:null,listContacts:()=>[lead],write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,interval:100,model:async(_,x)=>{
 if(!calls)assert.deepEqual(x.conversation.map(m=>m.body),['hi','Yes','Hlo','hi','Aoa'])
 calls++;return {handoff:false,body:'Wa alaikum assalam! How can I help?'}}})
 t.after(async()=>{await a.action('webStop');await b.close();db.close()})
 await a.action('webOpen')
 await ctx.pages()[0].locator('#box').waitFor({state:'visible'})
 await a.action('webInbox',{enabled:true})
 const wait=async n=>{
 for(let i=0;i<160;i++){if((await a.action('webStatus')).replies===n)return;await new Promise(r=>setTimeout(r,100))}
 assert.fail(JSON.stringify((await a.action('webStatus')).logs))}
 await wait(1)
 await ctx.pages()[0].evaluate(()=>{bubble(false,'One moment');bubble(true,'Hours?')})
 await wait(2)
 const outgoing=await ctx.pages()[0].locator(".message-out").allInnerTexts()
 assert.equal(outgoing.filter(x=>x.includes("Wa alaikum assalam!")).length,2,JSON.stringify(outgoing))
 assert.equal(calls,2)
 assert.equal(db.prepare("select count(*) n from web_log where role='AI'").get().n,2)
})
