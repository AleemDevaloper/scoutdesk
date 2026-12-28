import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';

export const metadata = {
  title: 'AI sales agents — Grounded in your business training, routed through a secure gateway',
  description: 'Scoutdesk AI sales agents answer WhatsApp conversations from your approved business training. Provider credentials stay encrypted in the Scoutdesk API vault; prompts and replies stay local.',
};

const STEPS = [
  { icon: 'book', title: '1 · Train once, approve every lesson', text: 'Add your company identity, offer, pricing guidance, tone and objection handling. Nothing is used until you mark the lesson approved.' },
  { icon: 'message', title: '2 · Draft from approved knowledge', text: 'When an eligible message arrives, Scoutdesk sends only the context needed. The assistant writes a reply grounded in your lessons and rules.' },
  { icon: 'lock', title: '3 · Route through the secure AI gateway', text: 'The desktop signs the request with its registered device key. The gateway verifies subscription, device and allowance, picks your assigned provider and model, and calls it with server-side credentials.' },
  { icon: 'database', title: '4 · Reply stored locally, metadata counted centrally', text: 'The reply is saved in your local history. Only usage metadata — provider, model, tokens, estimated cost, status — is recorded in the cloud, never prompts or replies.' },
];

const BOUNDARY = [
  ['Kept on your PC', ['Leads, contacts and customer records', 'WhatsApp conversations and messages', 'AI conversation history and generated replies', 'Bookings, sales, notes and follow-ups', 'Campaigns and campaign contacts']],
  ['Stored in Scoutdesk cloud', ['Account, organisation and team membership', 'Licence, signed device keys and lease', 'API provider assignments and model permissions', 'AI usage metadata — tokens, cost, status', 'Payments, invoices and audit events']],
];

export default function AiSalesAgentsPage() {
  return (
    <>
      <PageHero
        eyebrow="AI sales agents"
        title={<>AI that sells your way — and knows when to <em>hand over.</em></>}
        lead="Scoutdesk turns approved business knowledge into supervised WhatsApp replies. Customer data stays in your local workspace, and AI providers are reached through a secure gateway — never with API keys on your PC."
        tone="ai"
      >
        <Link href="/portal?mode=register" className="btn btn-primary btn-lg">Start free demo <Icon name="arrow" size={17} /></Link>
        <Link href="/security" className="btn btn-secondary btn-lg">How the gateway protects data</Link>
      </PageHero>

      <section className="section">
        <div className="container">
          <SectionHead eyebrow="How it works" title={<>From approved training to a <em>local reply.</em></>} lead="Four steps, each with a clear boundary between your PC and Scoutdesk cloud." />
          <div className="ai-steps">
            {STEPS.map((item, index) => (
              <Reveal key={item.title} className="ai-step" delay={index * 70}>
                <span className="icon-tile indigo"><Icon name={item.icon} size={22} /></span>
                <div><h3>{item.title}</h3><p>{item.text}</p></div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <SectionHead eyebrow="Privacy boundary" title={<>Your conversations stay <em>yours.</em></>} lead="Exactly where each kind of data lives." />
          <div className="boundary-grid">
            {BOUNDARY.map(([heading, items], index) => (
              <Reveal key={heading} className={`boundary-card ${index === 0 ? 'is-local' : 'is-cloud'}`} delay={index * 80}>
                <span className="icon-tile soft"><Icon name={index === 0 ? 'monitor' : 'shield'} size={22} /></span>
                <h3>{heading}</h3>
                <ul className="check-list check-list-tight">
                  {items.map((item) => <li key={item}><span className="tick"><Icon name={index === 0 ? 'check' : 'lock'} size={12} /></span><span>{item}</span></li>)}
                </ul>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <CtaBand
        eyebrow="AI under your control"
        title="See what a grounded sales agent sounds like."
        text="Create a verified account, request a demo licence and explore the AI assistant with your own approved lessons."
        primary={{ href: '/portal?mode=register', label: 'Start free demo' }}
        secondary={{ href: '/pricing', label: 'Compare plans' }}
      />
    </>
  );
}
