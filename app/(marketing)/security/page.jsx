import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';

export const metadata = {
  title: 'Security & trust — Local-first data, layered cloud controls and honest limitations',
  description: 'How Scoutdesk protects your workspace and cloud account: local SQLite data, hashed passwords, short-lived tokens, role-based administrator access, encrypted provider secrets, audit logs and responsible disclosure.',
};

const LOCAL = [
  ['Leads, contacts & customer records', 'Stored only in your local SQLite workspace on your Windows PC.'],
  ['WhatsApp conversation history', 'Kept in the local workspace; never uploaded by licensing or account calls.'],
  ['Notes, bookings & sales pipeline', 'Local records you can read offline and export from your own machine.'],
  ['AI conversation history & training', 'Local memory and approved training material. Your documents do not train third-party models.'],
  ['Local snapshots', 'Integrity-checked copies from SQLite’s online backup API. Newest 14 stay on your PC.'],
];

const CLOUD = [
  ['Account & organisation', 'Name, email, hashed password, organisation and membership role.'],
  ['Commercial records', 'Plans, trials, subscriptions, licences, payment references and device public keys.'],
  ['Licence & device metadata', 'Licence status, limits, device label, activation timestamps and public keys.'],
  ['Provider credentials', 'Encrypted at rest with the application key; never returned by the API.'],
  ['Security events', 'Admin audit logs and IP-based rate-limit signals. No message content.'],
];

const CONTROLS = [
  { icon: 'lock', title: 'Password hashing & verification', text: 'Customer passwords are stored as salted hashes and require at least 12 characters. Accounts verify their email before signing in.' },
  { icon: 'key', title: 'Short-lived sessions with rotating refresh', text: 'Access tokens last 15 minutes. Refresh tokens last 30 days and rotate on every use; reuse of an old token revokes the whole session family.' },
  { icon: 'shield', title: 'Role-based administrator access', text: 'Admin sign-in uses email and password with rate limiting and 15-minute tokens — password-only by product decision. Every admin call checks a specific permission, and sensitive actions are audited.' },
  { icon: 'database', title: 'Device limits enforced under row locks', text: 'Activation checks licence status and device count inside a transaction, so concurrent activations cannot both slip past the device cap.' },
  { icon: 'fileText', title: 'Signed leases & tamper checks', text: 'The desktop verifies an RS256-signed lease offline; editing plan limits or expiry breaks the signature. Device keys and leases are protected with Windows DPAPI.' },
  { icon: 'sparkles', title: 'AI gateway with a credential vault', text: 'Provider keys are encrypted at rest and never returned by the API. Desktop AI calls are signed by the registered device key, replay-protected and checked against licence and allowance.' },
  { icon: 'card', title: 'One-time licence keys', text: 'Licence keys are shown once when issued and stored only as a SHA-256 hash. If a key is lost, issue a new licence rather than expecting us to recover it.' },
  { icon: 'backup', title: 'Audit trail for sensitive actions', text: 'Licence, plan, trial, subscription, provider credential, admin authority and settings changes all create audit records with a reason.' },
];

const NOW_LIVE = [
  'Desktop activation, Windows DPAPI storage, signed leases, offline grace and restricted mode',
  'AI gateway with encrypted provider credentials, device-signed requests, quotas and usage reporting',
  'Payment provider adapters (manual transfer, Stripe, JazzCash) with signed webhook verification and idempotency',
  'Release distribution with publisher signature, version, checksum and channel checks',
];

const NOT_LIVE = [
  'Authenticode-signed installer (requires a code-signing certificate; current builds are unsigned)',
  'Hosted production deployment with backups, monitoring and alerting (Docker stack and scripts are included; provisioning is pending)',
  'Optional administrator two-factor authentication (admin sign-in is password-only by product decision)',
  'Same-origin HttpOnly session cookies with CSRF protection (portals use per-tab session storage today)',
  'KMS/HSM-backed key vault (provider credentials are encrypted with the application key today)',
];

export default function SecurityPage() {
  return (
    <>
      <PageHero
        eyebrow="Security & trust"
        title={<>Private by architecture. <em>Clear</em> about the limits.</>}
        lead="Trust is built on specifics, not badges: what stays on your PC, what the cloud receives, how we protect it and what is still pending before general availability."
        tone="security"
      >
        <a href="#data-boundary" className="btn btn-primary btn-lg">See the data boundary <Icon name="arrow" size={17} /></a>
        <Link href="/legal#security" className="btn btn-secondary btn-lg">Responsible disclosure</Link>
      </PageHero>

      <section className="section" id="data-boundary">
        <div className="container">
          <SectionHead
            eyebrow="The data boundary"
            title={<>Your customer data stays <em>local.</em> Our cloud stays lean.</>}
            lead="A desktop workspace owns your business records; the cloud API manages only the account and commercial relationship."
          />
          <div className="boundary-grid">
            <Reveal className="boundary-card boundary-local">
              <div className="boundary-head">
                <span className="icon-tile indigo"><Icon name="hardDrive" size={24} /></span>
                <div><h3>On your Windows PC</h3><p>Scoutdesk desktop workspace · SQLite</p></div>
                <span className="pill pill-indigo">You control it</span>
              </div>
              <ul>
                {LOCAL.map(([title, text]) => <li key={title}><span className="tick"><Icon name="check" size={12} /></span><div><b>{title}</b><p>{text}</p></div></li>)}
              </ul>
              <div className="boundary-note"><Icon name="info" size={16} /><p>Local snapshots are currently unencrypted. Anyone with full access to your Windows account can read workspace files, so use a dedicated Windows user, lock your screen and keep private off-device backups.</p></div>
            </Reveal>
            <div className="boundary-divider" aria-hidden="true"><span>never uploaded</span><i /><i /><i /><span>only metadata</span></div>
            <Reveal className="boundary-card boundary-cloud" delay={100}>
              <div className="boundary-head">
                <span className="icon-tile aqua"><Icon name="globe" size={24} /></span>
                <div><h3>Scoutdesk cloud</h3><p>Laravel API · commercial metadata</p></div>
                <span className="pill pill-aqua">Least data</span>
              </div>
              <ul>
                {CLOUD.map(([title, text]) => <li key={title}><span className="tick tick-aqua"><Icon name="check" size={12} /></span><div><b>{title}</b><p>{text}</p></div></li>)}
              </ul>
              <div className="boundary-note"><Icon name="shield" size={16} /><p>No endpoint in the licensing or account API accepts leads, contacts, chat messages, notes, bookings or AI conversation content. We cannot recover or sell data we never receive.</p></div>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <SectionHead
            eyebrow="Cloud controls"
            title={<>Layered protection for the <em>commercial</em> layer.</>}
            lead="These controls are implemented in the current Laravel API and covered by the automated test suite."
          />
          <div className="controls-grid">
            {CONTROLS.map((control, index) => (
              <Reveal key={control.title} className="control-card" delay={(index % 3) * 70}>
                <span className="icon-tile soft"><Icon name={control.icon} size={22} /></span>
                <h3>{control.title}</h3>
                <p>{control.text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container honest-grid">
          <Reveal>
            <span className="eyebrow">Honest status</span>
            <h2>What is live — and what is <em>not</em> yet.</h2>
            <p className="lead">Implemented and covered by automated tests today:</p>
            <ul className="check-list check-list-tight">
              {NOW_LIVE.map((item) => <li key={item}><span className="tick"><Icon name="check" size={12} /></span><span>{item}</span></li>)}
            </ul>
            <p className="lead" style={{ marginTop: '1.2rem' }}>Still pending before general availability:</p>
            <ul className="pending-list">
              {NOT_LIVE.map((item) => <li key={item}><span className="pending-dot" />{item}</li>)}
            </ul>
            <Link href="/resources" className="btn btn-secondary">Read the local-first explainer <Icon name="arrow" size={16} /></Link>
          </Reveal>
          <Reveal delay={100} className="disclosure-card">
            <span className="icon-tile amber"><Icon name="shield" size={24} /></span>
            <h3>Responsible disclosure</h3>
            <p>If you believe you have found a vulnerability, tell us privately first. Do not access, change or share data that is not yours, and do not run denial-of-service tests, spam campaigns or social engineering against our team.</p>
            <p>Use the <Link href="/contact?topic=security">contact form with the topic “Security report”</Link>. Include enough detail to reproduce the issue. We will acknowledge your report, keep you updated and agree disclosure timing with you.</p>
            <div className="disclosure-meta"><Icon name="mail" size={16} /> Security reports go through the contact form so they reach the right person promptly.</div>
          </Reveal>
        </div>
      </section>

      <CtaBand
        eyebrow="Questions about security?"
        title="Ask before you buy. We will give you a straight answer."
        text="Evaluating Scoutdesk for a regulated team or just want to understand the data boundary? We are happy to talk it through."
        primary={{ href: '/contact?topic=security', label: 'Contact us' }}
        secondary={{ href: '/download', label: 'Download Scoutdesk' }}
      />
    </>
  );
}
