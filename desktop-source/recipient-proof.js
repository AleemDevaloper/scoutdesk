// Bind an explicitly verified contact selection to the rendered conversation.
export function normalizeContactName(value){return String(value||'').normalize('NFKC').replace(/[\p{Cf}]/gu,'').replace(/\s+/g,' ').trim().toLowerCase()}
export async function clearRecipientProof(page){await page.evaluate(()=>{delete window.__scoutProof;delete window.__scoutSelection})}
export async function beginRecipientSelection(page,phone,name,fromForm=false){
 await clearRecipientProof(page);
 await page.evaluate(({phone,name,fromForm})=>{window.__scoutSelection={phone,name,fromForm,oldTitle:document.querySelector('#main header [data-testid="conversation-info-header-chat-title"],#main header span[title],#main header span[dir=auto]')?.innerText,oldHeader:document.querySelector('#main header'),oldBox:document.querySelector('#main footer [contenteditable=true]'),expires:Date.now()+30000}}, {phone,name,fromForm});
}
export async function bindRecipientSelection(page){
 return page.evaluate(()=>{
 const s=window.__scoutSelection;if(!s||Date.now()>s.expires)return false;
 const norm=v=>String(v||'').normalize('NFKC').replace(/[\p{Cf}]/gu,'').replace(/\s+/g,' ').trim().toLowerCase();
 const header=document.querySelector('#main header');const boxes=[...document.querySelectorAll('#main footer [contenteditable=true],#main [contenteditable=true][role=textbox]:is([aria-label="Type a message" i],[aria-label="Type a message here" i],[data-placeholder="Type a message" i])')].filter(e=>e.getClientRects().length);
 if(!header||boxes.length!==1)return false;
 const box=boxes[0];
 const title=header.querySelector('[data-testid="conversation-info-header-chat-title"]')||header.querySelector('span[title],span[dir=auto],div[dir=auto][title]');
 const name=title?.title||title?.innerText;if(!norm(name)||(!s.fromForm&&norm(name)!==norm(s.name)))return false;
 if(header===s.oldHeader&&box===s.oldBox&&(!norm(s.oldTitle)||norm(s.oldTitle)===norm(name)))return false;
 const proof={header,box,name,phone:s.phone,source:'verified-number-selection'};window.__scoutProof=proof;delete window.__scoutSelection;
 const clear=()=>{observer.disconnect();document.removeEventListener('pointerdown',pointer,true);if(window.__scoutProof===proof)delete window.__scoutProof};
 const pointer=e=>{if(e.target.closest('#pane-side,[data-scout-drawer], [aria-label="New chat" i]'))clear()};
 const observer=new MutationObserver(()=>{if(!header.isConnected||!box.isConnected||!title.isConnected||norm(title.title||title.innerText)!==norm(name))clear()});
 observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['title']});document.addEventListener('pointerdown',pointer,true);return true;
 });
}
