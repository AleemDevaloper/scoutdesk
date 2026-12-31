import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {webAgent} from './web-agent.js'
test('Rate limit is visible, draft test recovers, and no WhatsApp message is recorded',async t=>{
 const db=new DatabaseSync(':memory:')
 const old={...process.env}
 t.after(()=>{db.close();for(const key in process.env)if(!(key in old))delete process.env[key];Object.assign(process.env,old)})
 Object.assign(process.env,{OLLAMA_MODEL:'test',HUMAN_CONTACT:'Desk',BUSINESS_INFO:'Open daily'})
 let n=0
 const worker=webAgent({db,findLead:()=>null,event:()=>{},model:async()=>{
 if(!n++)throw Error('HTTP 429 private error')
 return {reply:'Open daily',handOff:'false'}
 }})
 await assert.rejects(worker.action('webProbe',{}),/429/)
 const fail=(await worker.action('webStatus')).modelHealth
 assert.equal(fail.ok,false);assert.match(fail.detail,/rate limit/);assert.doesNotMatch(fail.detail,/private/)
 assert.equal((await worker.action('webProbe',{})).answer,'Open daily')
 const success=(await worker.action('webStatus')).modelHealth
 assert.equal(success.ok,true);assert.equal(success.probe,true)
 assert.equal(db.prepare('select count(*) as n from web_log').get().n,0)
})
