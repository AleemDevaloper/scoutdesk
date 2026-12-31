import test from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.js'
import {snapshot} from './web-agent.js'
test('saved name requires contact info matching full number and expires on name change',async t=>{
 const b=await launch();t.after(()=>b.close())
 const p=await b.newPage()
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<main id=main><header><span title=Example onclick="panel.hidden=false">Example</span></header><footer><div contenteditable=true role=textbox></div></footer></main><aside hidden id=panel>Contact info<span dir=auto>+44 7700900123</span></aside><script>onkeydown=e=>{if(e.key==='Escape')panel.hidden=true}</script>`}))
 await p.goto('https://web.whatsapp.com/')
 await assert.rejects(snapshot(p,'447700900124',true),/mismatch/)
 assert.equal((await snapshot(p,'447700900123',true)).title,'Example')
 await p.locator('header span').evaluate(e=>e.title='Changed')
 await assert.rejects(snapshot(p,'447700900123'),/Cannot verify/)
})
