import React, { useEffect, useState } from "react";
import { api, pages, download } from "./lib";
import { Button } from "./ui";
import { ask } from "./popup";
import { encodeFile, recordingToWav } from "./Assistant";
import {
  LoadingSkeleton,
  StatusIndicator,
} from "./components/DesignSystem";
const time = (t) => (t ? new Date(t).toLocaleString() : "No activity yet");
export function Theme() {
  const [dark, set] = useState(localStorage.theme !== "light");
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.theme = dark
      ? "dark"
      : "light";
  }, [dark]);
  return (
    <button
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-label="Dark mode"
      aria-pressed={dark}
      onClick={() => set(!dark)}
    >
      {dark ? "☀" : "☾"}
    </button>
  );
}
export function Maintenance(){
 const [d,D]=useState({items:[]}),[pass,P]=useState(''),[out,O]=useState(''),[busy,B]=useState('');
 const load=()=>api('sdLocalData',{}).then(r=>D({items:r.backups||[],profile:r.organisationId,integrity:r.integrity,counts:r.counts}));
 useEffect(()=>{load().catch(e=>D({items:[],error:e.message}))},[]);
 async function run(label,fn){B(label);O('');try{const msg=await fn();await load();O(typeof msg==='string'?msg:label)}catch(e){O(e.message||'Request failed.')}finally{B('')}}
 const label=i=>i.name.replace(/^scoutdesk-backup-/,'').replace(/\.sdb$/,'');
 return <section className="card"><h2>Local data, backups &amp; export</h2>
  <p>Workspace · {d.profile||'local'}. Your leads, contacts, conversations and AI history live only in this PC's local workspace database. Encrypted backups are written to <code>data/backups</code> in your Scoutdesk data folder; customer data is never uploaded to the cloud.</p>
  <div className="field"><label htmlFor="sd-backup-pass">Backup passphrase (optional)</label><input id="sd-backup-pass" type="password" value={pass} onChange={e=>P(e.target.value)} placeholder="Leave empty to use this PC's local backup key" autoComplete="new-password" /></div>
  <p><small>A backup created with a passphrase can be restored on another PC using the same passphrase. Keep the passphrase safe — it cannot be recovered.</small></p>
  <div className="tools7">
   <Button action={()=>run('Encrypted backup created.',async()=>{await api('sdLocalBackup',{create:true,passphrase:pass});return 'Encrypted backup created.'})}>Back up now (encrypted)</Button>
   <button type="button" disabled={!!busy} onClick={()=>run('',async()=>{const data=await api('sdLocalExport',{});download('scoutdesk-local-export-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(data,null,2),'application/json');O('Export downloaded: leads, contacts, conversations and reports.');return ''})}>Export local data (JSON)</button>
   <button type="button" disabled={!!busy} onClick={()=>run('',async()=>{const r=await api('sdLocalIntegrity',{});O(r.ok?'Integrity check passed: the local database is healthy.':'Integrity check found a problem: '+r.integrity);return ''})}>Check database integrity</button>
  </div>
  {busy&&<p role="status">Working…</p>}{out&&<p role="alert">{out}</p>}{d.error&&<p role="alert">{d.error}</p>}
  {d.integrity&&<p><small>Integrity: {d.integrity.ok?'healthy':'attention needed'} · {d.counts?Object.entries(d.counts).filter(([k])=>!['application_settings','local_usage_records'].includes(k)).map(([k,v])=>k.replace(/_/g,' ')+': '+v).join(' · '):''}</small></p>}
  <details open><summary>Encrypted backups ({d.items?.length||0})</summary>{d.items?.length?d.items.map(i=><div key={i.name} className="line"><div>{new Date(i.at).toLocaleString()}<br/><small>{Math.ceil(i.bytes/1024)} KB · AES-256-GCM{i.needsPassphrase?' · passphrase protected':' · local key'}</small></div><button type="button" disabled={!!busy} onClick={async()=>{if(!window.confirm('Restore the backup from '+new Date(i.at).toLocaleString()+'?\n\nYour current local workspace records will be replaced by the backup. Take a fresh backup first if you are unsure.'))return;await run('Backup restored.',async()=>{await api('sdLocalRestore',{name:i.name,passphrase:pass});setTimeout(()=>window.location.reload(),400);return 'Backup restored. Reloading your workspace…'})}}>Restore</button></div>):<p>No encrypted backups yet.</p>}</details>
 </section>
}
export function Operator({app,id}){
 const [file,F]=useState(),[text,T]=useState('')
 useEffect(()=>{F(null);T('')},[id])
 const held=app.data.leads.find(l=>l.id==id)?.signal?.held
 return <div className="tools7">{app.can('sales')&&<Button action={async()=>{if(await ask(held?'Allow future automatic replies?':'Pause AI for this conversation and cancel follow-ups?')){await api(held?'release':'claim',{id});await app.refresh()}}}>{held?'Release hold':'Take over'}</Button>}
 {window.scoutDesktop&&<button onClick={()=>app.go(13)}>Open live view</button>}
 {app.can('assistant')&&<details><summary>Transcribe saved voice note</summary><input key={id} type="file" accept="audio/*,.opus,.ogg" onChange={e=>{F(e.target.files[0]);T('')}}/>{file&&<Button action={async()=>{if(!await ask('Send this recording to your AI provider for transcription? Confirm you have permission.'))return
 const {data}=await encodeFile(await recordingToWav(file));T((await api('sdVoice',{consent:true,data})).text)}}>Transcribe</Button>}{text&&<textarea readOnly value={text}/>}</details>}</div>
}
function Diagnostics({app}){
 const [id,I]=useState(''),[results,R]=useState([]),[busy,B]=useState(false);
 async function run(label,fn){B(true);try{const data=await fn();R(r=>[...r,{label,at:new Date().toISOString(),data}])}catch(e){R(r=>[...r,{label,at:new Date().toISOString(),error:'Operation failed; inspect local activity for details.'}])}finally{B(false)}}
 return <section className="card"><h2>Diagnostics &amp; Testing</h2><p>Pause campaign and inbox, open a consenting test contact manually, then inspect the right panel. Reports exclude message text and phone numbers.</p><select value={id} onChange={e=>I(e.target.value)}><option value="">Layout only</option>{app.data.leads.filter(l=>l.waOK&&!l.deletedAt&&!l.sample).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select><div className="tools7"><button disabled={busy} onClick={()=>run('Right panel',()=>api('webDiagnostics',{id:id?Number(id):null}))}>Inspect open chat</button><button disabled={busy} onClick={()=>run('AI probe',async()=>{const r=await api('webProbe',{question:'Hello, what services do you offer?'});return {responsePresent:!!r.answer}})}>Test AI (synthetic)</button><button disabled={busy} onClick={()=>run('Monitoring snapshot',async()=>{const s=await api('webStatus',{});return {ready:s.ready,observing:s.observing,listening:s.listening,armed:s.armed,lastCheck:s.lastCheck,replies:s.replies,queued:s.queued}})}>Check monitoring</button><button disabled={busy||!results.length} onClick={()=>download('scoutdesk-diagnostics.json',JSON.stringify(results,null,2),'application/json')}>Export report</button></div>{busy&&<p>Running test…</p>}{results.map((r,i)=><details key={i} open><summary>{r.label} · {r.error?'Failed':'Result captured'}</summary><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(r,null,2)}</pre></details>)}</section>
}
export function Control({app}){
 const [d,D]=useState(),[err,E]=useState(''),[note,N]=useState('')
 useEffect(()=>{let live=true,t;async function load(){try{const v=await api('sdControl',{});if(live){D(v);E('')}}catch(e){if(live)E(e.message)}finally{if(live)t=setTimeout(load,4500)}}load();return()=>{live=false;clearTimeout(t)}},[])
 if(!d)return err?<p role="alert">{err}</p>:<LoadingSkeleton rows={5} height={24}/>
 const {status:s,knowledge:k,history}=d,go=app.go,leads=app.data.leads
 function queue(items,check=false){return items.length?<div className="queue7">{items.map((m,i)=>{const l=leads.find(l=>l.phone===m.phone)
 return <div className="row7" key={m.phone+i}><div><strong>{l?.name||m.phone} · {m.role}</strong><small>{time(m.at)}</small><p>{m.body}</p></div>{l&&<div><button onClick={()=>go(12,l.id)}>Thread</button>{check&&l.uncertainOpening&&s.ready&&!s.running&&!s.listening&&app.can('outreach')&&<Button action={async()=>{N('Checking outgoing history…');try{const result=await api('webReconcile',{id:l.id});N(result.matched?'Matched the earlier opening. No message resent.':'Check complete.');await app.refresh()}catch(e){N(e.message)}}}>Recheck opening</Button>}</div>}</div>})}</div>:<p>Nothing here yet.</p>}
 const max=Math.max(1,...history.flatMap(h=>[h.incoming,h.replies]))
 return <div className="center7"><section className="hero7"><div><small>AI OPERATIONS</small><h1>AI Control Center</h1><div className="sd-health-pill"><StatusIndicator state={s.listening?'Listening':s.armed?'Waiting':'Paused'} label={s.listening?'Agent Listening':s.armed?'Agent Waiting':'Agent Paused'} pulse={!!s.listening}/><span>Last scan · {time(s.lastCheck)}</span></div></div><div className="flex">{app.data.me.owner&&<button onClick={()=>go(5)}>Rules</button>}<button onClick={()=>go(2,'Activity')}>Campaign activity</button><button className="dark" onClick={()=>go(2,'AI inbox')}>Manage inbox</button></div></section>
 {err&&<p role="alert">Showing older data · {err}</p>}{s.warning&&<p className="warn62">{String(s.warning)}</p>}
 <div className="brief7">{[['WhatsApp',s.ready?'Connected':'Offline'],['AI inbox',s.listening?'Listening':s.armed?'Waiting':'Paused'],['Processing queue',s.queued||0],['Last model call',s.modelHealth?.at?s.modelHealth.ok?s.modelHealth.ms+' ms':'Failed':'No calls'],['Unanswered',d.unanswered.length],['Unconfirmed sends',d.pending.length]].map(([a,b])=><div key={a}><span>{a}</span><b>{b}</b></div>)}</div>
 {app.can('outreach')&&<Diagnostics app={app}/>}<div className="grid7"><section className="card"><h2>Conversation volume</h2><p>Last 7 days · Incoming in blue · AI replies in green</p>{history.length?history.map(h=><div key={h.day} className="bar7"><span>{h.day.slice(5)}</span><div><i style={{width:h.incoming/max*100+'%'}}/><i style={{width:h.replies/max*100+'%'}}/></div>{h.incoming} / {h.replies}</div>):<p>No recent chats.</p>}</section>
 <section className="card"><h2>Training quality</h2><p>{k.approved||0} of {k.total} documents approved · {k.lessons} lessons</p><p>{k.reviews} pending reviews · {d.unanswered.length} latest messages awaiting a reply</p><button onClick={()=>go(pages.length-2)}>AI memory</button> <button onClick={()=>go(8)}>Handovers</button><p>{s.modelHealth?.detail}</p></section>
 <section className="card"><h2>Needs a reply</h2>{queue(d.unanswered)}</section><section className="card"><h2>Unconfirmed sends</h2><p>Pause the inbox and campaign before checking an opening. A check never resends it.</p><strong role="status">{note}</strong>{queue(d.pending,true)}</section>
 <section className="card"><h2>Recent conversations</h2>{queue(d.recent)}</section><section className="card"><h2>Live activity</h2><div className="queue7">{s.logs?.slice(-25).map((l,i)=><p key={i}>{String(l)}</p>)}</div>{app.data.me.owner&&<><h2>Team actions · 30 days</h2>{d.team.map(t=><p key={t.agent+t.kind}>{t.agent} · {t.kind} · {t.n}</p>)}{!d.team.length&&<p>No recorded actions yet.</p>}</>}</section></div></div>
}
const columns=['New','Qualified','Meeting','Proposal','Won','Lost']
export function Pipeline({app}){
 const [q,Q]=useState(''),[score,S]=useState(0),[err,E]=useState('')
 const rows=app.data.leads.filter(l=>l.stage!=='Blocked'&&(l.signal?.score||0)>=score&&[l.name,l.phone,l.signal?.assigned,...(l.tags||[])].join(' ').toLowerCase().includes(q.toLowerCase()))
 async function save(id,patch){try{E('');await api('sdOperator',{id,...patch});await app.refresh()}catch(e){E(e.message)}}
 return <><h1>Sales pipeline</h1><div className="tools7"><input placeholder="Name, phone, owner or tag" value={q} onChange={e=>Q(e.target.value)}/><label>Minimum score <input type="number" min="0" max="100" value={score} onChange={e=>S(+e.target.value)}/></label>{rows.length} leads · Moving cards keeps messaging permissions unchanged.</div>{err}<div className="board7">{columns.map(c=>{const list=rows.filter(l=>(l.pipeline||'New')===c)
 return <section key={c} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const id=Number(e.dataTransfer.getData('application/scoutdesk'));if(rows.some(l=>l.id==id))save(id,{column:c})}}><h3>{c} · {list.length}</h3>{list.map(l=><article className="card" key={l.id} draggable onDragStart={e=>e.dataTransfer.setData('application/scoutdesk',l.id)}><button onClick={()=>app.go(12,l.id)}>{l.name}</button><p>{l.phone} · {l.signal?.score||0} pts</p><select aria-label="Move lead" value={c} onChange={e=>save(l.id,{column:e.target.value})}>{columns.map(a=><option key={a}>{a}</option>)}</select><form onSubmit={e=>{e.preventDefault();save(l.id,{tags:e.target.elements.tags.value})}}><input name="tags" placeholder="Tags, comma separated" defaultValue={l.tags?.join(', ')}/><button>Save tags</button></form></article>)}</section>})}</div></>
}
