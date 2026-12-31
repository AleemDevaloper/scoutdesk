import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {snapshot,sendVisible} from './web-agent.js'
import {identity} from './inbox-watch.js'
import {zylvooCompanyProfile} from './settings.js'
test('trusted input and Send with lost acknowledgement, hidden dialog and incoming reply',async t=>{
 const b=await launch()
 t.after(()=>b.close())
 const p=await b.newPage(),phone='447700900123'
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<div role=dialog hidden></div>
 <main id=main><header><span title="+${phone}">+${phone}</span></header>
 <section id=thread></section><footer><div id=box contenteditable=true role=textbox><p><br></p></div>
 <button aria-label="Send"><span data-icon=send>➤</span></button></footer></main>
 <script>
 window.inputs=[];window.clicks=0
 box.oninput=e=>{if(e.isTrusted)inputs.push(box.innerText)}
 window.addBubble=(incoming,text)=>{
 const m=document.createElement('div');m.className=incoming?'message-in':'message-out'
 m.dataset.id=(!incoming)+'_${phone}@c.us_'+thread.children.length
 m.innerText=text;thread.append(m)
 }
 document.querySelector('button').onclick=e=>{
 if(!e.isTrusted)return
 clicks++;addBubble(false,box.innerText);box.innerText=''
 }
 </script>`}))
 await p.goto('https://web.whatsapp.com/')
 const click=p.mouse.click.bind(p.mouse)
 p.mouse.click=async(...args)=>{await click(...args);throw Error('lost click acknowledgement')}
 const texts=[zylvooCompanyProfile.whatsappOpeningMessage,'Wa alaikum assalam! How can I help?']
 let reserved=0
 for(const text of texts){
   await sendVisible(p,phone,await snapshot(p,phone),text,()=>{},()=>reserved++)
   if(reserved===1){
     await p.evaluate(()=>addBubble(true,'Aoa'))
     assert.equal((await identity(p,true)).phone,phone)
   }
 }
 assert.equal(reserved,2)
 assert.deepEqual(await p.evaluate(()=>[inputs,clicks]),[texts,2])
 assert.deepEqual(await p.locator('.message-out').allInnerTexts(),texts)
})
