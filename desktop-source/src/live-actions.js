import {resolveLead} from '../live-commands.js'
import {zylvooCompanyProfile} from '../settings.js'
export const help='Try “Open chat with #12”, “Test typing”, “Send opening message to Sam”, “Send #12: Hello”, “Reply to this chat”, “Check missed replies”, “Enable AI inbox”, “Pause inbox”, “Pause campaign” or “Status”. Use a saved name, #ID or full number. Custom text is for first contact. One instruction at a time.'
const cancelled="Cancelled. No message sent."
export async function perform(plan,app,api,ask){
 const {kind,target}=plan
 const lead=target?resolveLead(app.data.leads,target):null
 const label=lead?lead.name+' (+'+lead.phone+')':'the open chat'
 switch(kind){
 case 'status':{
   const s=await api('webStatus',{})
   return [s.ready?'Connected':'Disconnected',s.listening?'Listening':'Inbox not listening',s.campaign?'Campaign running':'No campaign',(s.queued||0)+' pending',(s.replies||0)+' replies',s.logs?.[0]].filter(Boolean).join(' · ')
 }
 case 'campaigns':app.go(2);return 'Opened campaign settings.'
 case 'conversations':app.go(12);return 'Opened Conversations.'
 case 'open':await api('webOpen',{});return 'Opened WhatsApp Web. Link your account if prompted.'
 case 'opening':{
   if(!lead)throw Error('Specify one lead for the opening message.')
   const text=plan.body||app.data.settings?.whatsappOpeningMessage||zylvooCompanyProfile.whatsappOpeningMessage
   const preview=await api('webPreview',{ids:[lead.id],intro:true,auto:false,text})
   if(preview.list.length!==1||preview.list[0].phone!==lead.phone)throw Error('Recipient changed. Review Leads.')
   app.show('review',{},{...preview,onStarted:()=>{}})
   return 'Prepared an opening for '+label+'. Approve the preview to start. Nothing sent yet.'
 }
 case 'reply':
 case 'find':{
   if(kind==='find'&&!lead)throw Error('Specify one saved lead.')
   if(lead&&!await ask('Open and verify '+label+' using WhatsApp controls? This may mark messages as read.'))return cancelled
   const c=await api('webFindChat',lead?{id:lead.id,phone:lead.phone}:{})
   if(kind==='find')return 'Verified '+c.name+' (+'+c.phone+'). '+(c.incoming?'Latest message is incoming.':'No incoming message at the end of this chat.')
   if(c.draft)return 'Existing draft left untouched. No message sent.'
   if(!c.incoming)return 'No unanswered customer message in this chat. Nothing sent.'
   if(!await ask('Generate and automatically send one AI reply to '+c.name+' (+'+c.phone+')? Conversation text will go to the configured AI provider.'))return cancelled
   const result=await api('webReplyOnce',{id:c.id,phone:c.phone,stamp:c.stamp})
   return result.visible?'AI reply visible in the chat with '+c.name+'. Delivery has not been confirmed.':'No verified reply. Check Activity.'
 }
 case 'test':
   if(!await ask('Type a test draft in the open opted-in chat without sending? Delete it after the test.'))return cancelled
   await api('webTypingTest',{});return 'Test draft verified. Delete it before resuming. Nothing sent.'
 case 'listen':case 'pause':{
   const enabled=kind==='listen'
   if(!await ask(enabled?'Enable automatic inbox replies? Eligible conversations may be shared with your configured AI provider and answered automatically.':'Disable the independent AI inbox? Campaign replies have separate settings.'))return cancelled
   await api('webInbox',{enabled})
   return enabled?'Inbox enabled. Check for Listening.':'Independent inbox disabled.'
 }
 case 'halt':
   if(!await ask('Pause the current opening campaign after the active step?'))return cancelled
   await api('webCampaignPause',{});return 'Campaign pause requested.'
 case 'review':{
   if(!await ask('Check up to 25 recent chats from the last 24 hours and automatically send eligible missed replies using the configured AI provider?'))return cancelled
   const r=await api('webCheckReplies',{})
   return r.queued+' chats queued for review. Check Activity for actual sends.'
 }
 default:return help
 }
}
