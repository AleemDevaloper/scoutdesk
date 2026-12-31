const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const {addContact}=await import('./prospect.js')
const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{})
try{
const p=await b.newPage()
await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}))
await p.goto('https://web.whatsapp.com/')
for(const [text,expected,n] of [['This phone number is on WhatsApp','available','447700900123'],['Already in your contacts','existing','923001234567'],['Invite to WhatsApp','WA_NUMBER_UNAVAILABLE','923001234567']]){
await p.setContent(`<button aria-label="New chat" onclick="this.hidden=true;document.querySelector('section').hidden=false"><span title="New chat">+</span></button>
<section hidden><button onclick="this.hidden=true;document.querySelector('form').hidden=false">New contact</button></section>
<form hidden onsubmit="return false"><input placeholder="First name"><input placeholder="Last name">
<button type=button onclick="this.hidden=true;document.querySelector('article').hidden=false"><span>Add phone number</span></button>
<article hidden><select><option>PK +92</option><option>GB +44</option></select><input type=tel aria-label=Phone oninput="document.querySelector('output').hidden=false"><output hidden>${text}</output></article>
<button type=button onclick="window.hit=true;this.form.hidden=true">${expected==='existing'?'View contact':'<span data-icon=check></span>'}</button></form>`)
await p.evaluate(()=>window.hit=false)
const result=await addContact(p,{phone:n,name:'Example'},console.log).catch(e=>{if(e.code)return {status:e.code};throw e})
assert.equal(result.status,expected)
assert.equal(await p.locator('input[type=tel]').inputValue(),n.slice(2))
assert.equal(await p.evaluate(()=>window.hit),expected!=='WA_NUMBER_UNAVAILABLE')
console.log('PASS',expected)
}
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
