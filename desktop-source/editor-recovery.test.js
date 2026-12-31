import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {snapshot,sendVisible} from './web-agent.js'
test('invisible placeholder, dropped first input, keyboard send with no button',async t=>{
 const b=await launch();t.after(()=>b.close())
 const p=await b.newPage(),phone='447700900123'
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<main id=main><header><span title="+${phone}">+${phone}</span></header>
 <section id=messages></section><footer><div id=editor contenteditable=true>&#8203;</div></footer></main>
 <script>
 window.inputs=0
 editor.oninput=()=>{if(++inputs===1)editor.innerText=''}
 editor.onkeydown=e=>{
 if(e.key!=='Enter')return
 e.preventDefault()
 const m=document.createElement('div');m.className='message-out';m.dataset.id='true_${phone}@c.us_abc';m.innerText=editor.innerText;messages.append(m);editor.innerText=''
 }
 </script>`}))
 await p.goto('https://web.whatsapp.com/')
 let attempts=0
 await sendVisible(p,phone,await snapshot(p,phone),'Hello team',()=>{},()=>attempts++)
 assert.equal(attempts,1)
 assert.deepEqual(await p.locator('.message-out').allInnerTexts(),['Hello team'])
 assert.equal(await p.evaluate(()=>window.inputs),2)
})
