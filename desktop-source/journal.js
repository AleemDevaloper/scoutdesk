export function thread(db,phone){
 const has=table=>db.prepare("select 1 from sqlite_master where type='table' and name=?").get(table)
 const captured=!has('chat_capture')?[]:db.prepare(has('chat_order')?
   'select c.mid,c.at,c.role,c.body from chat_capture c left join chat_order o on c.phone=o.phone and c.mid=o.mid where c.phone=? order by coalesce(o.pos,c.rowid)':
   'select mid,at,role,body from chat_capture where phone=? order by rowid').all(phone)
 const logs=db.prepare('select rowid as num,* from web_log where phone=? order by rowid').all(phone)
 const key=(role,body)=>(role==='Customer'?'in':'out')+'|'+String(body||'').replace(/\s+/g,' ').trim()
 const byId=new Map(),byBody=new Map(),used=new Set()
 for(const row of logs){
   if(row.k?.startsWith('in:')){byId.set(row.k.slice(3),row);continue}
   if(!['Opening','Follow-up','AI','Customer'].includes(row.role))continue
   const k=key(row.role,row.body)
   if(!byBody.has(k))byBody.set(k,[])
   byBody.get(k).push(row)
 }
 const synced=captured.map(m=>{
   const event=byId.get(m.mid)||byBody.get(key(m.role,m.body))?.shift()
   if(event)used.add(event.num)
   return {seq:'m:'+m.mid,at:event?.at??m.at,role:event?.role??m.role,body:m.body,copied:!event}
 })
 const extra=logs.filter(m=>!used.has(m.num)).map(m=>({seq:'l:'+m.num,at:m.at,role:m.role,body:m.body}))
 if(!synced.length)return extra
 const first=synced.reduce((min,m)=>Math.min(min,m.at),Infinity)
 return [...extra.filter(m=>m.at<first),...synced,...extra.filter(m=>m.at>=first)]
}
export function journal(db,leads,input){
 const contacts=new Map(leads.filter(l=>l.phone&&!l.deletedAt).map(l=>[l.phone,l]))
 if(input.id){
   const l=leads.find(l=>l.id===Number(input.id)&&!l.deletedAt)
   if(!l?.phone)throw Error('Contact unavailable')
   const rows=thread(db,l.phone)
   const end=input.before?rows.findIndex(m=>m.seq===input.before):rows.length
   if(end<0)return {older:false,items:[]}
   return {older:end>100,items:rows.slice(Math.max(0,end-100),end)}
 }
 const capture=db.prepare("select 1 from sqlite_master where name='chat_capture'").get()
 const phones=db.prepare('select distinct phone from web_log'+(capture?' union select phone from chat_capture':'')).all()
 return phones.flatMap(({phone})=>{
   const l=contacts.get(phone)
   if(!l)return []
   const items=thread(db,phone),last=items.at(-1)
   if(!last)return []
   return [{phone,id:l.id,name:l.name,at:last.at,role:last.role,body:last.body.slice(0,130),n:items.length,ai:items.filter(m=>m.role==='AI').length}]
 }).sort((a,b)=>b.at-a.at)
}
// Narrow the workspace snapshot to a named customer without handing the model SQL access.
export function matches(leads, question = "") {
  const s = question.toLowerCase(),
    digits = s.replace(/\D/g, "");
  return leads
    .filter(
      (l) =>
        !l.deletedAt &&
        ((l.phone?.length >= 7 && digits.includes(l.phone)) ||
          (l.name?.length >= 3 && s.includes(l.name.toLowerCase()))),
    )
    .slice(0, 4);
}
