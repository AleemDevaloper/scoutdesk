import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import crypto from 'node:crypto'
import {snapshots,operations7} from './operations7.js'
import profiles from './desktop/profiles.cjs'
import updates from './desktop/updates.cjs'
function temp(t){const dir=mkdtempSync(join(tmpdir(),'desk7-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir}
test('restore a verified local database snapshot',async t=>{
const dir=temp(t),db=new DatabaseSync(join(dir,'active.db'))
db.exec("pragma journal_mode=WAL;create table messages(s);insert into messages values(77)")
const a=snapshots(db,dir);const [item]=await a.create();db.close()
const copy=new DatabaseSync(join(dir,item.name));assert.equal(copy.prepare('select s from messages').get().s,77);copy.close()
})
test('pipeline permissions, tag uniqueness and owner backup gate',async()=>{
const db=new DatabaseSync(':memory:'),lead={id:1,stage:'New',name:'A',waOK:false}
const op=operations7({db,get:()=>lead,write:()=>{},event:()=>{}})
const me={name:'A'}
await op.action('sdOperator',{id:1,column:'Meeting',tags:'a,b,a'},me)
assert.deepEqual(lead.tags,['a','b']);assert.equal(lead.pipeline,'Meeting');assert.equal(lead.waOK,false)
await assert.rejects(op.action('sdOperator',{column:'Unknown'},me))
await assert.rejects(op.action('sdBackup',{},me))
await assert.rejects(op.action('sdVoice',{},me))
db.close()
})
test('profile paths separate and switch back',t=>{
const dir=temp(t),app={quit(){},relaunch(){}}
profiles(app,dir).menu().at(-1).click()
const second=profiles(app,dir);assert.notEqual(second.home,dir)
second.menu()[0].click();assert.equal(profiles(app,dir).home,dir)
})
test('publisher requires a signed, newer, same-origin release',()=>{
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519')
const m={version:'7.0.1',url:'https://example.org/setup.exe',sha256:'b'.repeat(64)}
m.signature=crypto.sign(null,Buffer.from([m.version,m.url,m.sha256].join('\n')),privateKey).toString('base64')
const check=()=>updates.validate(m,publicKey,'7.0.0','https://example.org')
check();m.version='7.0.2';assert.throws(check);m.url='https://example.net/';assert.throws(check)
})
