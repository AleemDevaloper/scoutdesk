import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {launch} from './browser.js'
import {webAgent} from './web-agent.js'

test('30 openings, two rejected editors, no unread badge, two separate customer turns', {timeout:160000},async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'Open on Monday',HUMAN_CONTACT:'Staff'})
 const db=new DatabaseSync(':memory:'), b=await launch(), ctx=await b.newContext()
 const leads=Array.from({length:30},(_,i)=>({id:i+1,phone:String(447700900100+i),name:'Test '+i,stage:'New',waOK:true}))
 const lookup=phone=>leads.find(l=>l.phone===phone)
 const visits=new Map(),sent=[],requests=[]
 await ctx.exposeFunction('saveSend',(phone,text)=>sent.push({phone,text}))
 await ctx.route('**/*',r=>{
   const phone=new URL(r.request().url()).searchParams.get('phone')
   let body='<div id=pane-side>Chats</div>'
   if(phone){
     const n=(visits.get(phone)||0)+1
     visits.set(phone,n)
     const drop=n===1 && [7,23].includes(lookup(phone).id)
     const existing=sent.filter(m=>m.phone===phone)
     body+='<main id=main><header><span title="+'+phone+'">+'+phone+'</span></header><section id=rows>'
     for(const [i,m] of existing.entries())body+='<div data-id="true_'+phone+'@c.us_O'+i+'" class=message-out>'+m.text+'</div>'
     if(lookup(phone).id===1&&existing.length===1)body+='<div data-id="false_'+phone+'@c.us_A" class=message-in>When are you open?</div>'
     body+=`</section><footer><div id=box contenteditable=true ${drop?'oninput="this.innerText=String()"':''}></div>
       <button aria-label=Send onclick="saveSend('${phone}',box.innerText);let m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_O'+rows.querySelectorAll('.message-out').length;m.innerText=box.innerText;rows.append(m);box.innerText=''">Send</button></footer></main>`
   }
   return r.fulfill({contentType:'text/html',body})
 })
 const a=webAgent({db,launch:async()=>ctx,get:id=>leads[id-1],write:l=>leads[l.id-1]=l,
   lookupLead:lookup,findLead:lookup,listContacts:()=>leads,wa:{blocked:()=>false},event:()=>{},dailyLimit:()=>30,
   interval:60,model:async(_,input)=>{requests.push(input.conversation);return {body:'We open Monday.',handoff:false}}})
 const act=(k,x)=>a.action(k,x)
 t.after(async()=>{await act('webStop');await b.close();db.close()})
 await act('webOpen')
 const plan=await act('webPreview',{ids:leads.map(l=>l.id),intro:true,auto:true,text:'Test opening'})
 await act('webStart',{token:plan.token})
 async function waitFor(count,seconds){
   for(let i=0;i<seconds*10;i++){
     if(db.prepare("select count(*) n from web_log where role in ('AI','Opening')").get().n>=count)return
     await new Promise(r=>setTimeout(r,100))
   }
   assert.fail(JSON.stringify([sent.length,(await act('webStatus')).logs]))
 }
 await waitFor(31,115)
 assert.equal(new Set(sent.slice(0,30).map(m=>m.phone)).size,30)
 assert.ok(sent.slice(0,30).every(m=>m.text==='Test opening'))
 assert.deepEqual(sent.slice(28,30).map(m=>lookup(m.phone).id).sort((a,b)=>a-b),[7,23])
 assert.equal(requests[0].at(-1).body,'When are you open?')
 await ctx.pages()[0].evaluate(phone=>document.querySelector('#rows').insertAdjacentHTML('beforeend','<div class=message-in data-id="false_'+phone+'@c.us_B">Which day?</div>'),leads[0].phone)
 await waitFor(32,12)
 assert.equal(requests[1].at(-1).body,'Which day?')
 assert.equal(sent.length,32)
 assert.equal((await act('webStatus')).armed,true)
})
