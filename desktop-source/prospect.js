import {visualRecovery} from "./visual-agent.js";
import {beginRecipientSelection,bindRecipientSelection,clearRecipientProof} from "./recipient-proof.js";
export const contactEngine='1.0'
// Review exact identifiers only. A similar company name is insufficient.
export function duplicates(leads) {
  const groups = new Map(),
    result = [];
  for (const l of leads) {
    const p = String(l.phone || "")
      .replace(/[+ ().-]/g, "")
      .replace(/^00/, "");
    const k = /^[1-9]\d{6,14}$/.test(p)
      ? "p" + p
      : !l.phone && l.email
        ? "e" + l.email.trim().toLowerCase()
        : null;
    if (!k || l.sample || l.deletedAt) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(l);
  }
  for (const group of groups.values()) {
    const protect = (l) =>
      !["New", "Drafted"].includes(l.stage) ||
      l.webAttempted ||
      l.responded ||
      l.signal?.held ||
      l.waOK ||
      l.emailOK;
    group.sort(
      (a, b) => Number(!!protect(b)) - Number(!!protect(a)) || a.id - b.id,
    );
    const [keep, ...rest] = group;
    for (const l of rest)
      result.push({
        id: l.id,
        name: l.name,
        keep: keep.id,
        safe:
          !protect(l) &&
          l.name.trim().toLowerCase() === keep.name.trim().toLowerCase() &&
          ["email", "city", "notes"].every((k) => !l[k] || l[k] === keep[k]),
      });
  }
  return result;
}
const digits = v=>String(v||'').replace(/\D/g,'')
const read = l=>l.evaluate(e=>String(e.value??e.innerText??'').trim())
export function contactState(text){
 
 if(/(?:not on whatsapp|number (?:is not|isn.t) (?:registered )?on whatsapp|invite (?:\S+ )*?(?:to|on) whatsapp)/i.test(text))return 'unavailable';
 if(/already in (?:your )?contacts|view contact/i.test(text))return 'existing'
 if(text==='__enabled_done__')return 'save-ready'
 if(/number is (?:registered )?on whatsapp/i.test(text))return 'available';
 return 'pending';
}
const unavailable=()=>Object.assign(Error('WhatsApp reports this number is unavailable.'),{code:'WA_NUMBER_UNAVAILABLE'})
const site='https://web.whatsapp.com'
async function inputFor(page,kind,expand=false,timeout=9000){
 // Locate the actual editing element, including contenteditable wrappers.
 const tag='data-scout-'+kind
 const result=await page.waitForFunction(({kind,tag,expand})=>{
 const visible=e=>e.getClientRects().length&&!e.closest('#main,#pane-side,[hidden]')
 const list=[...document.querySelectorAll('input:not([type=hidden]),textarea,[contenteditable=true]')].filter(e=>visible(e)&&!e.disabled&&!e.readOnly&&e.getAttribute('aria-disabled')!=='true'&&(kind==='name'||!e.hasAttribute('data-scout-name')))
 const label=e=>[e.ariaLabel,e.placeholder,e.getAttribute('data-placeholder'),e.labels?.[0]?.innerText,document.getElementById(e.getAttribute('aria-labelledby'))?.innerText,e.parentElement?.getAttribute('aria-label')].filter(Boolean).join(' ')
 const re=kind==='name'?/^(first name|name)\b/i:/\b(phone( number)?|mobile|telephone)\b/i
 const candidates=list.filter(e=>{
   const text=label(e)
   if(/country|prefix|dial(?:ling)? code|calling code|search|last name|username|area code/i.test(text))return false
   if(kind==='phone'&&(/^\s*\+\s*\d{1,4}\s*$/.test(e.value??e.innerText)||e.closest('[role=combobox],[data-testid*=country]')||/first name/i.test(text)))return false
   return true
 })
 const named=candidates.filter(e=>re.test(label(e)))
 const phones=candidates.filter(e=>e.type==='tel'||e.inputMode==='tel')
 let el=named.length===1?named[0]:kind==='phone'&&!named.length&&phones.length===1?phones[0]:null
 if(expand&&!el){
 const anchor=document.querySelector('[data-scout-name]')
 const root=anchor?.closest('form,[role=dialog],[data-testid*="drawer"]')||document.body
 const matches=new Set()
 for(const e of root.querySelectorAll('button,[role=button],[tabindex],label,span,div,[title],[aria-label],input[readonly]')){
 if(!visible(e)||e.closest('[data-scout-name]'))continue
 const labels=[e.ariaLabel,e.title,e.placeholder,e.innerText?.replace(/[\u200e\u200f]/g,'')]
 if(!labels.some(v=>v&&/^\s*\+?\s*(?:add (?:a )?(?:phone(?: number)?|mobile number|number)|phone number|فون نمبر شامل کریں)\s*$/i.test(v)))continue
 const btn=e.closest('button,[role=button]')||e.closest('label,[tabindex="0"]')||e
 if(btn.disabled||btn.getAttribute('aria-disabled')==='true'||btn.querySelector('input:not([readonly]),[contenteditable=true]'))continue
 if(![...matches].some(x=>x.contains(btn)||btn.contains(x)))matches.add(btn)
 }
 if(matches.size>1)return 'ambiguous'
 if(matches.size===1){
 document.querySelectorAll('[data-sd-expand-phone]').forEach(e=>e.removeAttribute('data-sd-expand-phone'))
 ;[...matches][0].setAttribute('data-sd-expand-phone','1')
 return 'expand'
 }
 }
 if(!el){
 for(const caption of document.querySelectorAll('label,span,div')){
 if(!visible(caption)||caption.children.length||!re.test(caption.innerText.trim())||caption.innerText.length>22)continue
 let node=caption.parentElement
 for(let i=0;node&&i<4;i++,node=node.parentElement){
 const match=candidates.filter(l=>node.contains(l)&&!/country|code|search/i.test(label(l)))
 if(match.length===1){el=match[0];break}
 }
 if(el)break
 }
 }
 if(!el||kind==='phone'&&el.hasAttribute('data-scout-name'))return false
 document.querySelectorAll('['+tag+']').forEach(e=>e.removeAttribute(tag))
 el.setAttribute(tag,'1');return true
 },{kind,tag,expand},{timeout}).catch(()=>{throw Error('Cannot identify the '+kind+' field in New contact. Use direct mode or check WhatsApp language.')})
 const action=await result.jsonValue()
 await result.dispose()
 if(action==='ambiguous')throw Error('Multiple phone controls found. Check the contact before continuing.')
 if(action==='expand'){
 const add=page.locator('[data-sd-expand-phone]:visible')
 for(let i=0;i<2;i++){
   if(await add.count()===1)await add.click({timeout:5000})
   try{return await inputFor(page,'phone',false,i?9000:2600)}
   catch(e){if(i||await add.count()!==1)throw e}
 }

 }
 return page.locator('['+tag+']')
}
async function typeField(l,value){
 await l.click({timeout:3500})
 await l.press('ControlOrMeta+a')
 await l.press('Backspace')
 await l.pressSequentially(value,{delay:24,timeout:6000})
}
export async function addContact(page,lead,progress=()=>{}){
 const phone=digits(lead.phone).replace(/^00/,''),name=String(lead.name||'').replace(/\s+/g,' ').trim().slice(0,80)
 if(new URL(page.url()).origin!==site||!name||!/^[1-9]\d{6,14}$/.test(phone))throw Error('Check WhatsApp, lead name and international number.')
 const click=async(l,step='contact control')=>{
 const visible=l.filter({visible:true});
 try { await visible.first().waitFor({state:'visible',timeout:20000}); if(await visible.count()!==1)throw Error('Ambiguous control'); await visible.click({timeout:20000}); } catch(e){throw Error(step+': '+e.message.split('\n')[0]);}
 }
 const newChat=page.locator('[aria-label="New chat"]:visible,[title="New chat"]:visible,[data-icon="new-chat-outline"]:visible,[data-icon="new-chat"]:visible')
 const menu=async()=>page.evaluate(()=>{
   const norm=t=>String(t||'').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim()
   const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&!e.closest('#main,#pane-side,[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[disabled],a[href]')
   const controls='button,[role=button],[role=menuitem],[role=option],[role=listitem],[role=row],[tabindex]'
   const targets=new Set()
   for(const el of document.querySelectorAll(controls+',span,div,[title],[aria-label],[data-icon]')){
     if(!visible(el))continue
     const label=[el.title,el.getAttribute('aria-label'),el.innerText].some(t=>/^(?:new contact|create new contact|نیا رابطہ)(?:\s*[›>])?$/i.test(norm(t)))
     if(!label&&!/^(?:new-contact|contact-add|add-contact|contact-new)$/.test(el.dataset.icon||''))continue
     const row=el.closest(controls)||el
     if(row.querySelector('input,textarea,[contenteditable=true]')||!visible(row))continue
     targets.add(row)
   }
   const unique=[...targets].filter(e=>![...targets].some(other=>other!==e&&e.contains(other)))
   document.querySelectorAll('[data-sd-create]').forEach(e=>e.removeAttribute('data-sd-create'))
   if(unique.length===1)unique[0].setAttribute('data-sd-create','1')
   return unique.length
 })
 progress('1/7 · Opening New chat')
 if(!await menu())await click(newChat.first(),'New chat')
 let first
 for(let i=0;i<2;i++){
   let count=0
   for(let n=0;n<55;n++){
     count=await menu()
     if(count===1)break
     await page.waitForTimeout(160)
   }
   if(count!==1)throw Error('Step 2 · New contact controls found: '+count+'. Check the open menu and language.')
   progress('2/7 · New contact · '+(i?'keyboard retry':'click'))
   const item=page.locator('[data-sd-create="1"]')
   if(i&&await item.evaluate(e=>e.matches('button,[tabindex],[role=button],[role=menuitem]')))await item.press('Enter',{timeout:3500})
   else await click(item,'New contact')
   try{first=await inputFor(page,'name',false,i?9000:3200);break}
   catch(e){
     if(i)throw Error('Step 2 · First name field missing after retry')
     if(!await menu()){first=await inputFor(page,'name',false,6000);break}
   }
 }
 progress('3/7 · Form visible · entering first name')
 if(await read(first)&&await read(first)!==name)throw Error('Existing name in contact form')
 await first.fill(name,{timeout:5000})
 first=await inputFor(page,'name')
 if(await read(first)!==name)await typeField(first,name)
 await first.blur()
 first=await inputFor(page,'name')
 if(await read(first)!==name)throw Error('First name did not persist')
 progress('4/7 · Name verified · opening Add phone number')
 let field=await inputFor(page,'phone',true)
 progress('5/7 · Phone field visible · checking country')
 const panel=first.locator('xpath=ancestor::*[.//*[@data-scout-phone]][1]')
 const dial=panel.locator('select,[aria-label*="country" i],[title*="country" i],[data-testid="country-selector"],[role=combobox],button,[role=button],[tabindex="0"]').filter({visible:true})
 const prefix=async()=>panel.evaluate(root=>{
   const codes=new Set()
   const norm=t=>String(t||'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace(/\s+/g,' ').trim()
   for(const e of root.querySelectorAll('select,button,[role=button],span,div,[role=combobox],input,bdi,[aria-label],[title]')){
     if(!e.getClientRects().length||e.closest('[hidden],[aria-hidden=true],#main,#pane-side,[data-scout-phone],[data-scout-name],[role=option],[role=listbox]')||e.querySelector('[data-scout-phone],[data-scout-name]'))continue
     const values=[e.selectedOptions?.[0]?.textContent,e.value,e.getAttribute('aria-label'),e.title,e.tagName==='SELECT'?'':e.innerText]
     for(const v of values){
       const t=norm(v)
       if(t.length>70)continue
       const m=t.match(/^(?:[\p{L}\p{So} ,.:_-]*?)\(?\+\s*(\d{1,4})\)?(?: [a-z]{2})?$/iu)
       if(m)codes.add(m[1])
       else if(/^\d{1,3}$/.test(t)&&/country|calling|dial/i.test(e.ariaLabel||e.placeholder||''))codes.add(t)
     }
   }
   return codes.size===1?[...codes][0]:''
 })
 let cc=await prefix()
 for(let i=0;!cc&&i<25;i++){
   await page.waitForTimeout(180)
   if(!await first.count())first=await inputFor(page,'name')
   if(!await field.count())field=await inputFor(page,'phone')
   cc=await prefix()
 }
 if(cc&&!phone.startsWith(cc)){
   progress('Selecting country code')
   const native=panel.locator('select:visible')
   if(await native.count()===1){
     const value=await native.evaluate((e,p)=>[...e.options].find(o=>{const c=o.text.match(/\+\s*(\d{1,4})\b/)?.[1];return c&&p.startsWith(c)})?.value,phone)
     if(!value)throw Error('No matching calling code')
     await native.selectOption(value)
   }else{
     const labelled=panel.locator('[aria-label*="country" i]:visible,[data-testid="country-selector"]:visible,[role=combobox]:visible')
     const byCode=dial.filter({hasText:new RegExp('\\+\\s*'+cc+'\\b')})
     await click(await labelled.count()===1?labelled:byCode.last(),'Country selector')
     const opts=page.locator('[role=option]:visible,[role=listbox] [role=listitem]:visible,[role=dialog] [role=listitem]:visible')
     await opts.first().waitFor({timeout:7000})
     const i=(await opts.allInnerTexts()).findIndex(t=>{const c=t.match(/\+\s*(\d{1,4})\b/)?.[1];return c&&phone.startsWith(c)})
     if(i<0)throw Error('Country absent from visible options')
     await click(opts.nth(i),'Country option')
   }
   for(let i=0;i<30;i++){first=await inputFor(page,'name');field=await inputFor(page,'phone');cc=await prefix();if(cc&&phone.startsWith(cc))break;await page.waitForTimeout(150)}
   if(!cc||!phone.startsWith(cc))throw Error('Country code mismatch')
 }
 if(!cc)throw Error('Calling code not visible or conflicting · step 5 · 1.0')
 const local=phone.slice(cc.length)
 if(!local||!phone.startsWith(cc))throw Error('Invalid national number')
 const verify=async()=>{
   first=await inputFor(page,'name')
   field=await inputFor(page,'phone')
   const code=await prefix()
   if(code!==cc||code+digits(await read(field))!==phone||await read(first)!==name)
     throw Error('Name, calling code or phone did not persist')
 }
 for(let attempt=0;attempt<3;attempt++){
   progress('6/7 · Country +'+cc+' verified · entering national number · try '+(attempt+1))
   first=await inputFor(page,'name')
   field=await inputFor(page,'phone')
   if(await prefix()!==cc||await read(first)!==name)throw Error('Form changed before phone entry')
   try{
     if(attempt===0)await field.fill(local,{timeout:3500})
     else await typeField(field,local)
     await field.blur({timeout:2000})
     await page.waitForTimeout(350)
     await verify()
     break
   }catch(e){if(attempt===2)throw e}
 }
 progress('7/7 · Full number verified · checking WhatsApp response')
 const stateOf=async()=>contactState(await field.evaluate(el=>{
   for(let n=el.parentElement;n&&n!==document.body;n=n.parentElement){
     if(n.querySelector('#main,#pane-side'))break
     const t=[...n.querySelectorAll('label,span,div,output,p,button,[role=status]')].filter(x=>x.getClientRects().length&&!x.closest('[contenteditable=true],[data-scout-name]')&&!x.querySelector('[data-scout-name]')).map(x=>x.innerText).join(' ')
     if(/on whatsapp|invite .*whatsapp|view contact|already in .*contacts/i.test(t))return t
     if(n.querySelector('[data-scout-name]')&&[...n.querySelectorAll('button[aria-label="Done"]:enabled [data-icon="checkmark"]')].some(x=>x.getClientRects().length)&&el.getAttribute("aria-invalid")!=="true")return '__enabled_done__'
   }
   return ''
 }))
 let state='pending',since=Date.now()
 for(let i=0;i<120;i++){
   if(!await field.count()){first=await inputFor(page,'name');field=await inputFor(page,'phone')}
   const now=await stateOf()
   if(now!==state){since=Date.now();state=now}
   if(state!=='pending'&&Date.now()-since>=600)break
   await page.waitForTimeout(200)
 }
 await verify()
 if(state==='pending'||Date.now()-since<600||await stateOf()!==state)throw Error('Validation uncertain')
 if(state==='unavailable')throw unavailable()
 const drawer=page.locator('body').locator('button,[role=button]').filter({visible:true})
 const view=page.getByRole('button',{name:/^view contact$/i}).or(page.getByRole('link',{name:/^view contact$/i})).filter({visible:true})
 const action=state==='existing'?(await view.count()?view:page.getByText(/^\s*view\s+contact\s*$/i).filter({visible:true})):
 page.getByRole('button',{name:/^(save( contact)?|done|create contact)$/i}).or(drawer.filter({has:page.locator('[data-icon="check"],[data-icon="checkmark"],[data-icon*="ic-check"]')})).filter({visible:true})
 progress(state==='existing'?'View contact':'Save contact')
 const safe=action.and(page.locator(':not(#main *,#pane-side *)'))
 await safe.click({trial:true,timeout:7000})
 await verify()
 if(await stateOf()!==state)throw Error('Contact validation changed')
 await beginRecipientSelection(page,phone,name,true);
 await click(safe,'Contact confirmation')
 if(state!=='existing')await first.waitFor({state:'hidden',timeout:15000})
 progress('Contact selected · verifying recipient in chat')
 return {name,phone,status:state}
}

// Identify the rendered panel by its heading and nearby close control, not a fixed drawer class.
export async function contactProfile(page){
 await page.evaluate(()=>{
   const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
   document.querySelectorAll('[data-scout-close]').forEach(e=>e.removeAttribute('data-scout-close'));
   document.querySelectorAll('[data-scout-profile]').forEach(e=>e.removeAttribute('data-scout-profile'));
   const close='[aria-label="Close" i],[title="Close" i],[aria-label="Close contact info" i],[data-icon="x"],[data-icon="close"],[data-icon="x-alt"],[data-icon="wds-ic-x"],[data-icon="wds-ic-close"],[data-icon="x-refreshed"],[data-icon="close-refreshed"],[data-icon="x-small"],[data-icon="x-large"]';
   const heading=[...document.querySelectorAll('header,span,div,h1,h2,h3,[role=heading]')].filter(e=>visible(e)&&!e.closest('#pane-side,.message-in,.message-out')&&/^(Contact info|Business info|Business details|Contact details|Business profile|Contact information|Business information)$/i.test(e.innerText?.trim())&&!Array.from(e.children).some(c=>/^(Contact info|Business info|Business details|Contact details|Business profile|Contact information|Business information)$/i.test(c.innerText?.trim())));
   const roots=new Set();
   for(const h of heading){
     for(let n=h.parentElement;n&&n!==document.body;n=n.parentElement){
       if(n.id==='main'||n.querySelector('#main,#pane-side'))break;
       if([...n.querySelectorAll(close)].some(visible)){
         // Prefer the containing drawer, rather than just its header.
         let r=n;
         for(let q=n.parentElement;q&&q!==document.body&&!q.querySelector('#main,#pane-side')&&q.id!=='main';q=q.parentElement){
           if(q.getBoundingClientRect().height>n.getBoundingClientRect().height+80){r=q;break}
         }
         roots.add(r);break;
       }
     }
   }
   if(!roots.size){for(const h of heading){let n=h.parentElement; for(let i=0;n&&i<5;i++,n=n.parentElement){if(n.querySelector('#main,#pane-side')||n===document.body)break; const b=[...n.querySelectorAll('button,[role=button]')].filter(e=>{const a=e.getBoundingClientRect(),r=h.getBoundingClientRect();return visible(e)&&a.right<=r.left+8&&r.left-a.right<100&&Math.abs(a.y+a.height/2-r.y-r.height/2)<24});if(b.length===1){b[0].setAttribute('data-scout-close','1');roots.add(n);break}}}}
   if(!roots.size){for(const e of document.querySelectorAll('[data-testid="contact-info-drawer"],[aria-label="Contact info"],aside,[role=dialog]'))if(visible(e)&&/Contact info|Business info/i.test(e.innerText))roots.add(e)}
   for(const el of document.querySelectorAll('aside,[role=dialog],[data-testid*="drawer"],[data-testid*="contact-info"],[data-testid*="business-info"],[aria-label="Contact details" i],[aria-label="Contact info" i],[aria-label="Business info" i]')){
     if(!visible(el)||el.closest('#main header,button,[role=button],#pane-side,.message-in,.message-out')||el.querySelector('#main,#pane-side,footer [contenteditable=true]'))continue
     const label=[el.getAttribute('aria-label'),el.getAttribute('data-testid')?.replace(/-/g,' '),el.querySelector('header,h1,h2,[role=heading]')?.innerText].join(' ')
     if(/(?:contact|business) (?:info|details|profile)/i.test(label))roots.add(el)
   }
   const unique=[...roots].filter(e=>![...roots].some(x=>x!==e&&x.contains(e)));
   if(unique.length===1)unique[0].setAttribute('data-scout-profile','1');
 });
 return page.locator('[data-scout-profile="1"]:visible');
}
export async function closeContactProfile(page){
 const panel=await contactProfile(page);
 if(!await panel.count())return false;
 const close=panel.locator('[data-scout-close="1"],[aria-label="Close" i],[title="Close" i],[aria-label="Close contact info" i],[data-icon="x"],[data-icon="close"],[data-icon="x-alt"],[data-icon="wds-ic-x"],[data-icon="wds-ic-close"],[data-icon="x-refreshed"],[data-icon="close-refreshed"],[data-icon="x-small"],[data-icon="x-large"]').filter({visible:true}).first();
 if(await close.count()){
   if(close.evaluate)await close.evaluate(e=>{
     const target=e.closest('button,[role=button]')||e
     if(!e.closest('[data-scout-profile]')||target.closest('a[href]')||!target.getClientRects().length)throw Error('Contact close control changed')
     if(typeof target.click==='function')target.click()
     else target.dispatchEvent(new MouseEvent('click',{bubbles:true}))
   })
   else await close.click({timeout:4000})
 }
 else await page.keyboard.press('Escape');
 for(let i=0;i<20;i++){
   if(!await (await contactProfile(page)).count())return true;
   await page.waitForTimeout(150);
 }
 throw Error('Contact info remained open after close action');
}

// Open chats exclusively via rendered WhatsApp controls. The caller must
// independently verify the active recipient using snapshot before composing.
export async function contactViaUI(page,phone,name='',afterSave=false,verify=null){
 if(new URL(page.url()).origin!==site||!/^[1-9]\d{6,14}$/.test(phone))throw Error('Invalid contact search')
 if(!afterSave)await clearRecipientProof(page);
 const outside=page.locator(':not(#main *,#pane-side *,a[href])')
 const message=page.getByRole('button',{name:/^message(?: contact)?$/i}).and(outside).filter({visible:true})
 const ready=async()=>{try{if(afterSave)await bindRecipientSelection(page);return !verify||await verify()}catch(e){if(e.message?.startsWith('Cannot verify the chat number,'))return false;throw e}}
 if(afterSave&&verify&&!(await message.count())&&await page.locator('#main footer [contenteditable=true]:visible, #main [contenteditable=true][role=textbox]:is([aria-label="Type a message" i],[aria-label="Type a message here" i],[data-placeholder="Type a message" i]):visible').count()===1&&await ready())return
 if(afterSave){
   for(let i=0;i<40;i++){
     if(await message.count()===1){await message.click({timeout:5000});await page.waitForTimeout(400);break}
     await closeContactProfile(page);
     // A saved contact can open the conversation directly, with a name-only header.
     // The caller independently verifies the exact phone before any send.
     if(i>=3&&await page.locator('#main footer [contenteditable=true], #main [contenteditable=true][role=textbox]:is([aria-label="Type a message" i],[aria-label="Type a message here" i],[data-placeholder="Type a message" i])').filter({visible:true}).count()===1){
       if(await ready())return
       break
     }
     if(i>=15)break

     await page.waitForTimeout(250);
   }
 }
 if(afterSave&&verify){
   // Let the chat finish rendering after Save or Message before reopening search.
   for(let n=0;n<10;n++){
     if(await page.locator('#main footer [contenteditable=true], #main [contenteditable=true][role=textbox]:is([aria-label="Type a message" i],[aria-label="Type a message here" i],[data-placeholder="Type a message" i])').filter({visible:true}).count()===1){
       if(await ready())return
       if(n>=9)break
     }
     await page.waitForTimeout(300)
   }
 }
 // Recover the left drawer before opening a fresh search.
 await clearRecipientProof(page);
 await finishContactDrawer(page);
 const open=page.locator('[aria-label="New chat" i]:visible,[title="New chat" i]:visible,[data-icon="new-chat-outline"]:visible,[data-icon="new-chat"]:visible').first()
 await open.click({timeout:6000})
 const search=page.locator('[data-scout-search="1"]');
 for(let i=0;i<30;i++){
   const count=await page.evaluate(()=>{
     document.querySelectorAll('[data-scout-search]').forEach(e=>e.removeAttribute('data-scout-search'));
     const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible';
     const headings=[...document.querySelectorAll('span,h1,h2,h3,div')].filter(e=>visible(e)&&e.innerText?.trim()==='New chat'&&!Array.from(e.children).some(c=>c.innerText?.trim()==='New chat')&&!e.closest('#main'));
     const fields=new Set();
     for(const h of headings)for(let n=h.parentElement;n&&n!==document.body;n=n.parentElement){
       if(n.querySelector('#main'))break;
       const candidates=[...n.querySelectorAll('input,[contenteditable=true]')].filter(e=>visible(e)&&!e.closest('#main')&&/search/i.test([e.placeholder,e.getAttribute('aria-label'),e.getAttribute('data-placeholder'),e.closest('[role=search]')?.getAttribute('aria-label')].join(' ')));
       if(candidates.length){n.setAttribute('data-scout-drawer','1');candidates.forEach(e=>fields.add(e));break;}
     }
     if(fields.size===1)[...fields][0].setAttribute('data-scout-search','1');
     return fields.size;
   });
   if(count===1)break;
   await page.waitForTimeout(250);
 }
 if(await search.count()!==1)throw Error('New chat drawer: no unique search field within its heading container');
 const drawer=search.locator('xpath=ancestor::*[@data-scout-drawer="1"][1]')
 const hit=page.locator('[data-scout-result="1"]:visible')
 const queries=[...new Set(['+'+phone,phone,name.trim().slice(0,80)].filter(Boolean))]
 for(const query of queries){
   await search.fill(query,{timeout:4000})
   if((await read(search)).trim()!==query)continue
   await page.waitForTimeout(400)
   let previous=''
   for(let i=0;i<10;i++){
     const match=await drawer.evaluate((root,{phone,name})=>{
       // Some layouts put the result list next to the search header.
       while(!root.querySelector('[role=row],[role=listitem],[data-testid=cell-frame-container],[role=list]')&&root.parentElement&&root.parentElement!==document.body&&!root.parentElement.querySelector('#main,#pane-side')){
         root=root.parentElement
       }
       const norm=v=>String(v||'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim().toLowerCase()
       document.querySelectorAll('[data-scout-result]').forEach(e=>e.removeAttribute('data-scout-result'))
       const selector='[role=listitem],[role=row],[data-testid=cell-frame-container],[data-testid=cell-frame-title],[role=button],button,span[title]'
       const hits=[]
       for(const el of root.querySelectorAll(selector)){
         const e=el.closest('[role=listitem],[role=row],[data-testid=cell-frame-container]')||el.closest('button,[role=button]')||el
         if(!root.contains(e)||!e.getClientRects().length||e.closest('a[href],#main')||e.querySelector('input,[contenteditable=true],a[href]')||/invite|new contact|new group/i.test(e.innerText)||hits.some(h=>h.e===e))continue
         const parts=[...e.innerText.split('\n'),e.title,e.getAttribute('aria-label'),...[...e.querySelectorAll('[title]')].map(x=>x.title)].map(norm)
         const numbers=parts.filter(x=>/^\+?[\d ().-]{7,}$/.test(x)).map(x=>x.replace(/\D/g,''))
         const score=numbers.includes(phone)&&!numbers.some(n=>n!==phone)?2:name&&parts.some(part=>part===norm(name)||part===norm(name).slice(0,80))&&!numbers.some(n=>n.length>=10&&n!==phone)?1:0
         if(score)hits.push({e,score})
       }
       const top=hits.filter(x=>x.score===Math.max(...hits.map(h=>h.score)))
       const unique=top.filter(x=>!top.some(y=>y!==x&&x.e.contains(y.e)))
       if(unique.length!==1)return ''
       const {e,score}=unique[0]
       e.setAttribute('data-scout-result','1')
       return score+'|'+norm(e.innerText)+'|'+norm(e.title)
     },{phone,name})
     if(match&&match===previous){
       const exact=match.startsWith("2|");
       if(exact)await beginRecipientSelection(page,phone,name);
       try { await hit.click({timeout:4000}) } catch(e) { throw Error("Saved contact result click · [data-scout-result] · "+e.message) }
       if(exact){for(let k=0;k<12;k++){if(await bindRecipientSelection(page))break;await page.waitForTimeout(250)}}
       if(!verify)return
       for(let n=0;n<12;n++){
         await page.waitForTimeout(500)
         if(await ready())return
       }
       throw Error('Selected chat did not verify against the full lead number. No message sent.')
     }
     previous=match
     await page.waitForTimeout(200)
   }
 }
 throw Error('Saved contact not uniquely identified by phone or name. Check duplicate contacts. No message sent.')
}

// Exit only the known contact creation workflow; never dismiss unrelated dialogs.
export async function finishContactDrawer(page){
 await closeContactProfile(page);
 const heading=label=>{
   const text=page.getByText(label,{exact:true}).filter({visible:true})
   if(!text.and)return text
   return text.and(page.locator(':not(#main *,#pane-side *,[role=row] *,[role=listitem] *,button,button *,[role=button],[role=button] *)')).first()
 };
 const back=async(label)=>{
   const h=heading(label); if(!await h.count())return false;
   let b=page.locator('[aria-label="Back" i],[title="Back" i],[data-icon="back"],[data-icon="back-refreshed"]').filter({visible:true});
   if(h.evaluate){
     const active=await h.evaluate((title,label)=>{
       const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'
       document.querySelectorAll('[data-scout-return]').forEach(e=>e.removeAttribute('data-scout-return'))
       for(let n=title.parentElement;n&&n!==document.body;n=n.parentElement){
         if(n.querySelector('#main,#pane-side'))break
         if(label==='New contact'&&[...n.querySelectorAll('span,h1,h2,h3')].some(e=>visible(e)&&e.innerText.trim()==='New chat'))return false
         const controls=new Set([...n.querySelectorAll('[aria-label="Back" i],[title="Back" i],[data-icon="back"],[data-icon="back-refreshed"]')].filter(visible).map(e=>e.closest('button,[role=button]')||e))
         if(controls.size===1){[...controls][0].setAttribute('data-scout-return','1');return true}
       }
       return false
     },label)
     if(!active)return false
     b=page.locator('[data-scout-return="1"]:visible')
   }
   if(await b.count()!==1)throw Error('Cannot identify unique '+label+' Back control');
   await b.click({timeout:5000}); return true;
 };
 if(await back('New contact')){
   const prompt=heading('Discard changes?');
   for(let i=0;i<20;i++){
     if(await prompt.count()){
       const discard=page.getByText('Discard',{exact:true}).filter({visible:true});
       if(await discard.count()!==1)throw Error('Ambiguous Discard control');
       await discard.click({timeout:5000});break;
     }
     if(!await heading('New contact').count())break;
     await page.waitForTimeout(150);
   }
   if(!await heading('New chat').count())await heading('New contact').waitFor({state:'hidden',timeout:5000});
   await prompt.waitFor({state:'hidden',timeout:5000});
 }
 if(await back('New chat'))await heading('New chat').waitFor({state:'hidden',timeout:5000});
 if(await heading('Discard changes?').count()||(heading('New contact').evaluate&&await page.locator('[data-scout-name]:visible').count()))throw Error('Contact drawer still open');
 await page.locator('#pane-side').waitFor({state:'visible',timeout:5000});
}

// Both the campaign and the independent inbox use this same verified number.
export async function readProfileNumber(page,title,name,expected){
 const fail=reason=>Object.assign(Error(reason),{code:'CHAT_PROFILE_UNVERIFIED'})
 if(await (await contactProfile(page)).count())throw fail('Close the open contact panel before verifying this chat')
 const binding=await title.elementHandle({timeout:8000})
 const same=()=>binding.evaluate((el,name)=>el.isConnected&&!!el.closest('#main header')&&(el.title||el.innerText)===name,name)
 if(!await same())throw fail('Chat changed before phone verification')
 const action=page.locator('#main header :is([aria-label="Contact info" i],[title="Contact info" i],[aria-label="Business info" i],[data-testid="conversation-info-header-chat-title"])').filter({visible:true})
 const trigger=await action.count()===1?action:title
 let opened=false
 try{
   // Use a real browser click; synthetic DOM clicks may not activate the UI.
   try { await trigger.click({timeout:4000}); } catch(error) { if(!await same() || !await visualRecovery(page,trigger).catch(()=>false) || !await same()) throw fail("Contact header click failed: "+error.message.split("\n")[0]); }
   const end=Date.now()+12000
   let previous='',repeat=0
   while(Date.now()<end){
     if(!await same())throw fail('Chat changed during phone verification')
     // React can replace either the header or the panel. Discover the current
     // panel on every pass instead of waiting on a one-time marker.
     const panel=await contactProfile(page)
     if(await panel.count()===1){
       opened=true
       const values=await panel.evaluateAll(els=>{
         if(els.length!==1)return []
         const found=new Set()
         for(const e of els[0].querySelectorAll('a[href^="tel:"],span,div,p,bdi,[dir],[aria-label]')){
           if(!e.getClientRects().length||e.closest('.message-in,.message-out,[data-testid="quoted-message"]'))continue
           const tel=e.getAttribute('href')?.match(/^tel:([^;?]+)/i)?.[1]
           for(const value of [tel,e.title,e.getAttribute('aria-label'),e.innerText]){
             if(!value)continue
             const text=String(value).normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').trim().replace(/^(?:phone(?: number)?|mobile|whatsapp number)\s*:?\s*/i,'').replace(/[\s().–‑-]/g,'')
             if(/^\+[1-9]\d{6,14}$/.test(text))found.add(text.slice(1))
           }
         }
         return [...found]
       })
       if(values.length>1)throw fail('Contact info shows conflicting numbers. No message sent.')
       if(values.length===1){
         const number=values[0]
         if(expected&&number!==expected)throw fail('Contact info phone mismatch. No message sent.')
         repeat=previous===number?repeat+1:1
         previous=number
         if(repeat>=2)return number
       }else repeat=0
     }else repeat=0
     await page.waitForTimeout(200)
   }
   throw fail(opened?'Contact info opened but no unique international phone number appeared. Check the saved number.':'WhatsApp did not show contact details for this header. Open Contact info and check the number.')
 }finally{
   if(opened)await closeContactProfile(page)
   const unchanged=await same()
   await binding.dispose()
   if(!unchanged)throw fail('Chat changed while closing contact details')
 }
}
