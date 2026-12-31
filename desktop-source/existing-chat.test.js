import test from 'node:test';
import assert from 'node:assert/strict';
import {contactState,closeContactProfile} from './prospect.js';
import {pendingTail} from './reconciliation.js';
test('existing contact notice',()=>assert.equal(contactState('This phone number is already in your contacts. View contact'),'existing'));
test('answered history has no pending tail',()=>assert.equal(pendingTail([{id:'a',incoming:true},{id:'b',incoming:false}]).messages.length,0));
test('read customer messages after last business reply',()=>assert.deepEqual(pendingTail([{id:'a',incoming:false},{id:'b',incoming:true},{id:'c',incoming:true}]),{cursor:'a',messages:[{id:'b',incoming:true},{id:'c',incoming:true}]}));
import {launch} from './browser.js'
import {ledger} from './reconciliation.js'
import {DatabaseSync} from 'node:sqlite'
test('profile closes using scoped control',async t=>{
 const browser=await launch()
 t.after(()=>browser.close())
 const page=await browser.newPage()
 await page.setContent('<main id="main"><button aria-label="Close" onclick="this.remove()">Other</button></main><aside><h2>Contact info</h2><button onclick="this.parentNode.remove()"><span data-icon="x">×</span></button></aside>')
 assert.equal(await closeContactProfile(page),true)
 assert.equal(await page.locator('aside').count(),0)
 assert.equal(await page.locator('#main button').count(),1)
})
test('history merges by message ID and isolates customers',t=>{
 const db=new DatabaseSync(':memory:'), a=ledger(db)
 t.after(()=>db.close())
 const rows=['Earlier','Yes','Yes'].map((body,i)=>({id:String(i),incoming:true,body}))
 a.capture('other',rows)
 a.capture('one',rows.slice(0,2))
 a.capture('one',rows.slice(1))
 assert.deepEqual(a.withHistory('one',rows.slice(1)),rows)
 assert.deepEqual(a.withHistory('two',rows.slice(1)),rows.slice(1))
})
