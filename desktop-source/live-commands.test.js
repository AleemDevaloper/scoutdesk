import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {build} from 'esbuild'
import {planInstruction,resolveLead} from './live-commands.js'
import {DatabaseSync} from 'node:sqlite'
import {webAgent} from './web-agent.js'
test('commands reject duplicate recipients and invented targets',async()=>{
 assert.throws(()=>resolveLead([{name:'Sam'},{name:'Sam'}],'sam'),/unique/)
 assert.equal((await planInstruction('send the greeting',async()=>({kind:'opening',target:'invented'}))).kind,'help')
 assert.equal((await planInstruction('do not send a message')).kind,'help')
 assert.equal((await planInstruction('send Sam: Hey!')).body,'Hey!')
 assert.equal((await planInstruction('Sam ko opening bhejo',async()=>({kind:'opening',target:'Sam'}))).target,'Sam')
})
test('sidebar input to campaign preview, typing, copy, stale approval and one contextual reply',async t=>{
 Object.assign(process.env,{OLLAMA_MODEL:'fixture',BUSINESS_INFO:'Support',HUMAN_CONTACT:'Sales'})
 const db=new DatabaseSync(':memory:'),b=await launch(),ctx=await b.newContext()
 const phone='447700900123',lead={id:1,name:'Sam',phone,stage:'New',waOK:true,waOptInEvidence:{source:'test'}}
 let calls=0
 await ctx.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<div id=pane-side>Chats</div><main id=main><header><span title="+${phone}">Sam</span></header>
 <section id=rows><div class=message-in data-id="false_${phone}@c.us_1">Aoa</div></section>
 <footer><div contenteditable=true role=textbox id=box></div><button aria-label=Send onclick="window.sent=(window.sent||0)+1;let m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_3';m.innerText=box.innerText;rows.append(m);box.innerText=''">Send</button></footer></main>`}))
 const agent=webAgent({db,get:()=>lead,findLead:()=>lead,lookupLead:p=>p===phone?lead:null,write:()=>{},event:()=>{},wa:{blocked:()=>false},launch:async()=>ctx,model:async(_,x)=>{
  calls++
  assert.deepEqual(x.conversation.map(m=>m.body),['Aoa','What time?'])
  return {handoff:false,body:'We open at nine.'}
 }})
 t.after(async()=>{await agent.action('webStop');await b.close();db.close()})
 await agent.action('webOpen')
 const wa=ctx.pages()[0],ui=await b.newPage()
 const bundle=await build({stdin:{contents:`import React from 'react';import{createRoot}from 'react-dom/client';import{SideChat}from './src/Workspace.jsx';
 const app={can:()=>true,data:{leads:[${JSON.stringify(lead)}],me:{name:'test'}},show:(type,l,x)=>window.preview=x.list};
 createRoot(document.getElementById('root')).render(<SideChat app={app} state={{}} show={true}/>)`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false})
 await ui.route('**/*',async r=>{
  const req=r.request()
  if(req.method()==='GET')return r.fulfill({contentType:'text/html',body:'<div id=root></div>'})
  try{
   const action=new URL(req.url()).pathname.slice(1),x=req.postDataJSON()
   const json=action==='chatLivePlan'?await planInstruction(x.message):await agent.action(action,x)
   await r.fulfill({json})
  }catch(e){await r.fulfill({status:400,json:{error:e.message}})}
 })
 await ui.goto('http://localhost/')
 await ui.addScriptTag({content:bundle.outputFiles[0].text})
 ui.setDefaultTimeout(18000)
 const command=async text=>{const box=ui.locator('textarea');await box.fill(text);await box.press('Enter')}
 const confirm=()=>ui.getByRole('button',{name:'Confirm',exact:true}).click()
 const wait=text=>ui.getByText(text).last().waitFor()
 await command('Send opening message to Sam')
 await wait(/Prepared an opening/)
 assert.equal(await ui.evaluate(()=>window.preview[0].body.startsWith('Hello, this is Zylvoo.')),true)
 await command('Test typing');await confirm();await wait(/Test draft verified/)
 assert.match(await wa.locator('#box').innerText(),/typing test/)
 await wa.locator('#box').fill('')
 await command('Reply to this chat');await ui.getByText('Cancel',{exact:true}).click();await wait(/Cancelled/)
 await command('Reply to this chat');await ui.getByText('Confirm',{exact:true}).waitFor()
 await wa.locator('#rows').evaluate((el,phone)=>el.insertAdjacentHTML('beforeend','<div class=message-in data-id="false_'+phone+'@c.us_2">What time?</div>'),phone)
 await confirm();await wait(/Chat changed/)
 assert.equal(await wa.evaluate(()=>window.sent||0),0)
 await command('Reply to Sam');await confirm();await confirm();await wait(/AI reply visible/)
 assert.equal(await wa.evaluate(()=>window.sent),1)
 assert.match(await wa.locator('.message-out').innerText(),/We open at nine/)
 assert.equal(calls,1)
 await command('Reply to this chat');await wait(/No unanswered customer/)
 assert.equal(await wa.evaluate(()=>window.sent),1)
})
