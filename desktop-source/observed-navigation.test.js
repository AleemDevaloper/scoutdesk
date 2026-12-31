import test from 'node:test';
import assert from 'node:assert/strict';
import {closeContactProfile,contactViaUI} from './prospect.js';
function fixture({profile=true,composer=true}={}){
 let open=profile, clicks=0, reads=0;
 const panel={count:async()=>Number(open),locator:()=>({filter(){return this},first(){return this},count:async()=>1,click:async()=>{clicks++;open=false}})};
 const page={url:()=> 'https://web.whatsapp.com/',evaluate:async()=>{},waitForTimeout:async()=>{},locator:s=>s.includes('data-scout-profile')?panel:s.includes('footer')?{filter(){return this},count:async()=>{reads++;return Number(composer)}}:{},getByRole:()=>({and(){return this},filter(){return this},count:async()=>0})};
 return {page,stats:()=>({open,clicks,reads})};
}
test('closes recognized profile and verifies it is gone',async()=>{const f=fixture();assert.equal(await closeContactProfile(f.page),true);assert.equal(f.stats().open,false);assert.equal(f.stats().clicks,1)});
test('saved chat with name-only header does not navigate away',async()=>{const f=fixture();await contactViaUI(f.page,'447700900123','Test',true);assert.equal(f.stats().clicks,1);assert.ok(f.stats().reads)});
test('new saved contact already in chat does not require another search',async()=>{const f=fixture({profile:false});await contactViaUI(f.page,'447700900123','Test',true);assert.equal(f.stats().clicks,0)});
import {finishContactDrawer} from './prospect.js';
test('exits duplicate form through discard then new chat back',async()=>{
 let state='New contact';const actions=[];
 const loc=(label)=>({filter(){return this},count:async()=>Number(label===state||label==='back'&&['New contact','New chat'].includes(state)||label==='Discard'&&state==='Discard changes?'),click:async()=>{actions.push(label);state=label==='Discard'?'New chat':state==='New contact'?'Discard changes?':'main'},waitFor:async({state:expected})=>{if(expected==='hidden')assert.notEqual(state,label);else assert.equal(state,'main')}});
 const page={evaluate:async()=>{},locator:s=>s.includes('data-scout-profile')?loc('profile'):s==='#pane-side'?loc('main'):loc('back'),getByText:loc,waitForTimeout:async()=>{}};
 await finishContactDrawer(page);assert.deepEqual(actions,['back','Discard','back']);assert.equal(state,'main');
});
