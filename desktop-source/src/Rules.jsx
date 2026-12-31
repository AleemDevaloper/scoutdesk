import React,{useState,useEffect} from 'react'
import {Button} from './ui'
import {api} from './lib'
import {ask} from './popup'
export function Rules(){
 const [d,D]=useState(),[status,S]=useState('')
 useEffect(()=>{api('sdRules',{}).then(value=>{const identity=String(value.identity||'').replace(/\bAyesha\b/gi,'Arslan');D({...value,identity});if(identity!==value.identity)S('Assistant identity updated to Arslan · save rules')}).catch(e=>S(e.message))},[])
 if(!d)return <p>{status||'Reading rules…'}</p>
 const set=(k,v)=>{D({...d,[k]:v});S('Unsaved changes')}
 const field=(k,title,hint,n)=> <label style={{display:'grid',gap:6,marginBottom:18}}><b>{title}</b>{n<200?<input value={d[k]} maxLength={n} placeholder={hint} onChange={e=>set(k,e.target.value)}/>:<textarea rows={5} maxLength={n} value={d[k]} placeholder={hint} onChange={e=>set(k,e.target.value)}/>}</label>
 const toggle=(k,label)=><label className="tools7"><input type="checkbox" checked={d[k]} onChange={e=>set(k,e.target.checked)}/>{label}</label>
 return <section className="card" id="rules"><div className="row7"><h2>Rules</h2><small>OWNER · WHATSAPP AI</small></div>
 <div className="grid7"><div>{field('identity','Assistant identity','Arslan, AI sales assistant for our company',120)}{field('instructions','Company instructions','Answer in the customer’s language. Confirm quantities. Never promise a discount.',4000)}
 <p>These instructions guide the model. Use the phrase checks for mandatory restrictions.</p></div>
 <div>{field('forbidden','Block outgoing phrases','One literal phrase per line, e.g. guaranteed returns',1200)}{field('escalate','Incoming phrases requiring a human','refund\nmanager please',1200)}<p>Case-insensitive substring matches. A match stops the automated reply for review.</p></div>
 <div>{toggle('voice','Transcribe incoming voice notes and reply by text')}<p>Urdu, English and mixed speech · Up to 120 seconds. Audio is sent to OpenRouter. The transcript is stored in Conversations. Verify critical details with a person.</p>{field('model','Audio-capable OpenRouter model','provider/model',130)}<p>The free router may have no audio support. Unsupported recordings require review.</p></div>
 <div>{toggle('backlog','Include existing unread chats when monitoring starts')}<p>This may answer older customer messages. Pause the inbox before changing this option, then enable it again. Group chats, opt-outs and human holds stay excluded.</p></div></div>
 <div className="tools7"><Button className="dark" action={async()=>{if((d.voice||d.backlog)&&!await ask([d.voice?'Allow selected customer voice notes to be sent to OpenRouter for transcription? Confirm you have permission.':'',d.backlog?'Allow replies to pre-existing unread direct chats?':''].join(' ')))return;D(await api('sdRules',{...d,save:true}));S('Rules saved')}}>Save rules</Button><span role="status">{status}</span></div></section>
}
