import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';

export const metadata = {
  title: 'WhatsApp automation — An always-on, guardrailed inbox for your sales conversations',
  description: 'Scoutdesk watches eligible WhatsApp Web conversations while your Windows PC is active, drafts grounded replies, hands over to a person on triggers, and keeps every message in your local workspace.',
};

const PILLARS = [
  { icon: 'inbox', title: 'Always-on inbox in the tray', text: 'Close the main window and Scoutdesk keeps watching eligible WhatsApp Web chats from the system tray while your PC is awake. Quitting from the tray stops the worker.' },
  { icon: 'workflow', title: 'Rules in plain language', text: 'Set an assistant identity, instructions, trigger phrases and restricted outgoing phrases. A trigger hands the chat to a person; a restricted phrase stops a send before it leaves.' },
  { icon: 'sparkles', title: 'Grounded in approved training', text: 'The assistant answers from lessons you approved — offer, pricing wording, tone and objection handling — not from guesses.' },
  { icon: 'hand', title: 'Human handover, no blind retries', text: 'When a conversation is unclear, sensitive or outside the approved lessons, Scoutdesk pauses and raises a handover. Unconfirmed sends are resolved only from a visible matching message.' },
  { icon: 'cpu', title: 'Voice notes, opt-in and bounded', text: 'With an audio-capable model, incoming voice notes up to two minutes can be transcribed. Unclear or unsupported audio goes to human review.' },
  { icon: 'database', title: 'Everything stored on your PC', text: 'Messages, replies, handovers and generated responses live in your local SQLite workspace. Cloud checks cover licence, device and usage metadata — not your chats.' },
];

const CHECKLIST = [
  'Eligible WhatsApp Web chats monitored while Scoutdesk runs in the tray',
  'Assistant identity, instructions and rules stored locally',
  'Trigger phrases hand the conversation to a person immediately',
  'Restricted outgoing phrases stop a message before it sends',
  'Opt-in voice-note transcription for accessible audio',
  'Chat history, AI responses and outcomes kept in your local database',
];

const LIMITS = [
  ['WhatsApp Web can change without notice', 'Scoutdesk is independent software, unaffiliated with WhatsApp or Meta. Interface changes may need an update or manual review.'],
  ['Phrase rules are literal, not telepathic', 'Checks are case-insensitive and ignore repeated spaces, but they miss paraphrases, typos and implied questions. Review important conversations yourself.'],
  ['A visible match is not a delivery receipt', 'Resolving an unconfirmed send only confirms a matching outgoing message is visible. It does not prove reading or delivery, and an identical earlier message can also match.'],
  ['Bulk unsolicited messaging is not supported', 'Scoutdesk is for consent-first outreach to people who expect to hear from you. You remain responsible for permission and local messaging rules.'],
];

export default function WhatsAppAutomationPage() {
  return (
    <>
      <PageHero
        eyebrow="WhatsApp automation"
        title={<>An always-on inbox with <em>guardrails.</em></>}
        lead="Scoutdesk watches eligible WhatsApp Web chats while your PC is active, drafts replies from your approved business training, and pauses for a person when needed — keeping every chat on your own machine."
        tone="inbox"
      >
        <Link href="/portal?mode=register" className="btn btn-primary btn-lg">Start free demo <Icon name="arrow" size={17} /></Link>
        <Link href="/download" className="btn btn-secondary btn-lg"><Icon name="download" size={17} /> Download for Windows</Link>
      </PageHero>

      <section className="section">
        <div className="container">
          <SectionHead eyebrow="What the inbox does" title={<>Automation that knows when to <em>stop.</em></>} lead="Six behaviours that speed up WhatsApp follow-up without turning your business into a bot." />
          <div className="auto-grid">
            {PILLARS.map((item, index) => (
              <Reveal key={item.title} className="auto-card" delay={(index % 3) * 70}>
                <span className="icon-tile soft"><Icon name={item.icon} size={22} /></span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <div className="boundary-grid">
            <Reveal className="resource-side-card boundary-card is-local">
              <span className="icon-tile indigo"><Icon name="shield" size={23} /></span>
              <h3>What stays on your PC</h3>
              <ul className="check-list check-list-tight">
                {CHECKLIST.map((item) => (
                  <li key={item}><span className="tick"><Icon name="check" size={12} /></span><span>{item}</span></li>
                ))}
              </ul>
              <Link href="/security" className="text-link">Read the local-first data boundary <Icon name="arrow" size={15} /></Link>
            </Reveal>
            <Reveal delay={80} className="resource-side-card boundary-card is-cloud">
              <span className="icon-tile aqua"><Icon name="globe" size={23} /></span>
              <h3>What the cloud sees</h3>
              <p>Account, plan, licence, device public key and usage metadata only. No endpoint accepts your chats, leads, notes or customer records.</p>
              <Link href="/ai-sales-agents" className="text-link">See how grounded AI works <Icon name="arrow" size={15} /></Link>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="section section-navy">
        <div className="container">
          <SectionHead eyebrow="Honest limits" title={<>What WhatsApp automation <em>will not</em> do for you.</>} lead="These limits are by design. Knowing them up front avoids surprises." />
          <div className="rollout-grid">
            {LIMITS.map(([title, text], index) => (
              <Reveal key={title} className="rollout-card" delay={(index % 3) * 70}>
                <span className="rollout-step">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <CtaBand
        eyebrow="See it with your own conversations"
        title="Put the inbox to work on a guided demo."
        text="Install Scoutdesk, request a demo licence for your organisation and see how the inbox handles a real conversation before you commit."
        primary={{ href: '/portal?mode=register', label: 'Start free demo' }}
        secondary={{ href: '/ai-sales-agents', label: 'Explore AI sales agents' }}
      />
    </>
  );
}
