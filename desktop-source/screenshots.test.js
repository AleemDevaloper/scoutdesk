import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {journal} from './journal.js'
import {ledger} from './reconciliation.js'
import {inspectChat} from './chat-reader.js'
import {finishContactDrawer} from './prospect.js'
import {launch} from './browser.js'
import {snapshot} from './web-agent.js'
import {readFileSync} from 'node:fs'
const pitch=readFileSync(new URL('./opening.txt',import.meta.url),'utf8').trim()
test('Python decisions for two screenshots and prior opener',async()=>{
 assert.equal((await inspectChat([],pitch)).action,'open')
 assert.equal((await inspectChat([{body:pitch,incoming:false}],pitch)).action,'skip')
 assert.equal((await inspectChat([{body:'hi',incoming:false},{body:'Aoa',incoming:true}],pitch)).action,'reply')
})
test('two New contact labels and overlapping header in compact view',async t=>{
 const browser=await launch();t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1120,height:780}})
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`
 <div id=pane-side>Chats <span>New contact</span></div>
 <section id=drawer><header><button aria-label=Back onclick="drawer.hidden=true"><span data-icon=back>Back</span></button><h2>New chat</h2></header><button>New contact</button><span>New contact</span></section>
 <main id=main><header><button aria-label="Contact info" onclick="profile.hidden=false"><span title="Abu Gi">Abu Gi</span></button></header>
 <div data-id="true_666@lid_1">hi</div><div data-id="false_666@lid_2">Aoa</div>
 <footer><div contenteditable=true role=textbox></div></footer></main>
 <aside hidden id=profile><h2>Business info</h2><button aria-label=Close onclick="profile.hidden=true">X</button><div>+44 7700 900123</div></aside>`}))
 await page.goto('https://web.whatsapp.com/')
 await finishContactDrawer(page)
 assert.equal(await page.locator('#drawer').isVisible(),false)
 const chat=await snapshot(page,'447700900123',true)
 assert.deepEqual(chat.rows.map(m=>[m.incoming,m.body]),[[false,'hi'],[true,'Aoa']])
})
test('capture-only chat appears, preserves older pages and repeated text, merges logged event',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec('create table web_log(k text primary key,phone text,at integer,role text,body text)')
 const a=ledger(db),leads=[{id:1,phone:'123',name:'Test'}]
 const rows=Array.from({length:105},(_,i)=>({id:'m'+i,body:'Hi',incoming:true}))
 a.capture('123',rows.slice(-2));a.capture('123',rows)
 assert.equal(journal(db,leads,{})[0].n,105)
 db.prepare('insert into web_log values(?,?,?,?,?)').run('in:m104','123',Date.now(),'Customer','Hi')
 const first=journal(db,leads,{id:1})
 assert.equal(first.items.length,100)
 assert.equal(first.items.at(-1).seq,'m:m104')
 assert.equal(journal(db,leads,{id:1,before:first.items[0].seq}).items.length,5)
 db.close()
})
