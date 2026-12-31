// The provider can suggest a plan. Only the operator UI can invoke an action.
const actions=new Set(['open','status','test','listen','pause','review','halt','find','opening','reply','help','campaigns','conversations'])
export async function planInstruction(raw,model){
 const message=String(raw||'').trim()
 if(!message||message.length>8000)throw Error('Enter a shorter WhatsApp instruction.')
 const text=message.replace(/^please\s+/i,'').replace(/[.!?]+$/,'').trim()
 const exact=[
 ['open',/^(open|connect|show|launch) whatsapp( web)?$/i],
 ['status',/^(whatsapp |campaign |inbox )?status$/i],
 ['test',/^(test typing|typing test|test the message box)$/i],
 ['listen',/^(enable|start|turn on|resume) (the )?(ai |whatsapp )?(inbox|auto[ -]?replies)$/i],
 ['pause',/^(disable|pause|turn off|stop) (the )?(ai |whatsapp )?(inbox|auto[ -]?replies)$/i],
 ['review',/^(check|review|scan)( for)? (recent |missed |unanswered |pending )?(replies|messages|chats)$/i],
 ['halt',/^(pause|stop) (the )?campaign$/i],
 ['reply',/^(reply|respond)( to)? (this|the open|the current) (chat|customer|conversation)$/i],
 ['campaigns',/^(open |show |start )?(a )?campaigns?$/i],
 ['conversations',/^(open |show )?conversations$/i],
 ['help',/^(help|commands|what can you do on whatsapp)$/i]]
 for(const [kind,re] of exact)if(re.test(text))return {kind}
 if(/^(don't|do not|never|dont|mat |please don't)\b/i.test(text))return {kind:'help'}
 const local=[
 ['find',/^(?:open|find|show) (?:the )?(?:whatsapp )?chat (?:of |for |with )?(.+)$/i],
 ['opening',/^(?:send|prepare) (?:the |an? )?(?:initial|opening|first|intro)(?: message)? to (.+)$/i],
 ['reply',/^(?:reply|respond) to (.+)$/i]]
 for(const [kind,re] of local){
   const m=text.match(re)
   if(m&&!/\b(and|then|also|after|with the message)\b|[:;,]/i.test(m[1]))return {kind,target:m[1].trim()}
 }
 const custom=message.match(/^(?:send|message)\s+(.{1,100}?)\s*:\s*([\s\S]+)$/i)
 if(custom)return {kind:'opening',target:custom[1].trim(),body:custom[2].trim()}
 const intent=/\b(send|reply|open|check|start|enable|pause|stop|read|respond|scan|type|message|inbox|whatsapp|chat|bhejo|bhej|karo|kro|kholo|do|msg|jawab|bhejdo|krdo|likho|parho|dekho|chalao|band|shuru)\b/i.test(message)||/[\u0600-\u06ff]/.test(message)
 if(!model||!intent)return {kind:intent?'help':'chat'}
 let plan
 try{
   plan=await model('Classify a single operator request in English, Urdu or Roman Urdu. Return JSON {kind,target,body}. Never execute. Use chat for informational questions. Use help for negative, unclear, multiple or unsupported actions. Kinds: open (WhatsApp), status, test (test typing), listen (enable automatic inbox), pause (disable inbox), review (check recent unanswered chats and may reply), halt (pause campaign), campaigns (open campaign screen), conversations (show history), find (open saved chat), opening (prepare first message), reply (AI reply to pending incoming chat). For find/opening/reply copy exactly one name or phone or #ID verbatim from the instruction into target. Only for explicitly current chat reply may target be empty. For opening use body empty for default template, otherwise copy exact supplied message verbatim. No invented IDs, numbers or text. No bulk sends.',{message})
 }catch{return {kind:'help'}}
 if(plan?.kind==='chat')return {kind:'chat'}
 if(!actions.has(plan?.kind))return {kind:'help'}
 const kind=plan.kind,target=typeof plan.target==='string'?plan.target.trim():''
 if(['opening','find','reply'].includes(kind)){
   if(!target&&!(kind==='reply'&&/\b(this|current|open chat|is chat|iss chat)\b/i.test(message)))return {kind:'help'}
   if(target&&!message.toLowerCase().includes(target.toLowerCase()))return {kind:'help'}
   if(plan.body&&(typeof plan.body!=='string'||!message.includes(plan.body)||kind!=='opening'))return {kind:'help'}
   return {kind,target,body:plan.body||''}
 }
 return {kind}
}
export function resolveLead(leads,target){
 const t=target.trim().toLowerCase(),digits=t.replace(/\D/g,'')
 const matches=leads.filter(l=>!l.sample&&!l.deletedAt&&(/^#\d+$/.test(t)?String(l.id)===t.slice(1):
 /^\+?[\d ()-]+$/.test(t)&&digits.length>=7?String(l.phone).replace(/\D/g,'')===digits:l.name.trim().toLowerCase()===t))
 if(matches.length!==1)throw Error('Use one exact saved lead name, full international number or #leadID. No unique match.')
 return matches[0]
}
