import test from 'node:test';import assert from 'node:assert/strict';import {parsePlan,recoveryDelay,visualPlan,compareVisionWithDom} from './visual-planner.js';
test('rejects arbitrary actions',()=>assert.equal(parsePlan('{"action":"SEND","composer":true,"latest":"incoming"}'),null));
test('accepts bounded observation',()=>assert.equal(parsePlan('{"action":"READ","composer":true,"latest":"incoming"}').action,'READ'));
test('bounded recovery delay',()=>assert.equal(recoveryDelay(100),60000));
test('disabled vision never captures',async()=>assert.equal(await visualPlan({}, {env:{}}),null));
test('WAIT cannot suppress a visible UI error',()=>{
 const result=compareVisionWithDom(parsePlan(JSON.stringify({action:'WAIT',latest:'incoming',identity:{name:'Customer',confidence:.9},latestMessage:{direction:'incoming',content:'Hello',confidence:.9},uiErrors:['wrong chat open']})),{rows:[{id:'m1',incoming:true,body:'Hello'}],draft:''},{expectedIdentity:'Customer'});
 assert.equal(result.agree,false);assert.equal(result.review,true);
});
test('visual identity and high confidence message conflicts require review',()=>{
 const plan=parsePlan(JSON.stringify({action:'READ',latest:'incoming',identity:{name:'Other customer',confidence:.95},latestMessage:{direction:'incoming',content:'Different message',confidence:.95}}));
 const result=compareVisionWithDom(plan,{rows:[{id:'m1',incoming:true,body:'Hello'}],draft:''},{expectedIdentity:'Customer'});
 assert.equal(result.agree,false);assert.ok(result.conflicts.includes('active_conversation_identity'));assert.ok(result.conflicts.includes('latest_message_content'));
});
