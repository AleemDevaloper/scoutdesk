import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';

export const metadata = {
  title: 'Documentation — Install, activation, local data, backups and AI gateway',
  description: 'Scoutdesk documentation: verify and install the Windows app, activate with a licence key or demo, understand signed leases and offline grace, find your local data, back up and restore, and use the customer portal.',
};

const TOPICS = [
  { id: 'start', icon: 'book', title: 'Getting started', lead: 'Install, activate and open your workspace.' },
  { id: 'install', icon: 'download', title: 'Install & upgrade', lead: 'Checksum, silent upgrade and what setup keeps.' },
  { id: 'activation', icon: 'key', title: 'Activation & licences', lead: 'Wizard options, devices, offline grace and restricted mode.' },
  { id: 'local-data', icon: 'database', title: 'Local data & ownership', lead: 'Where your records live, backups, export and restore.' },
  { id: 'ai', icon: 'sparkles', title: 'AI & privacy', lead: 'Approved training, the AI gateway and usage allowances.' },
  { id: 'portal', icon: 'user', title: 'Customer portal', lead: 'Subscription, devices, downloads, invoices and support.' },
  { id: 'troubleshoot', icon: 'lifeBuoy', title: 'Troubleshooting', lead: 'Common install, activation and update issues.' },
];

const QUICK = [
  ['1. Download', 'Open the Download page, compare the SHA-256 and run the installer.'],
  ['2. Activate', 'Sign in, enter a licence key, or start a guided demo.'],
  ['3. Work locally', 'Create leads, connect WhatsApp Web and train your assistant.'],
  ['4. Manage your plan', 'Use the customer portal for billing, devices and invoices.'],
];

const ACTIVATION = [
  ['Sign in with your Scoutdesk account', 'Enter your customer account email and password. Scoutdesk authenticates, registers this PC as a device on your licence, verifies your subscription and retrieves a signed lease. Administrator accounts cannot activate the desktop app.'],
  ['Activate with a licence key', 'Paste the licence key from your portal. The app registers this PC’s public key, signs a one-time challenge and receives a signed lease. The private key stays on this PC, protected by Windows DPAPI.'],
  ['Start a guided demo', 'If your verified organisation is eligible, Scoutdesk requests a time-boxed demo licence from the API and activates this device against it.'],
  ['Request access', 'Contact Scoutdesk. A Super Admin creates your portal account, assigns it to an organisation and provides your sign-in credentials.'],
];

const DATA_POINTS = [
  ['Workspace folder', 'Your SQLite database, backups and settings live under %APPDATA%\\Scoutdesk Desktop and are preserved across updates and uninstalls.'],
  ['Local only', 'Leads, contacts, WhatsApp conversations, campaigns, bookings, sales, notes, follow-ups and AI history stay local. The cloud never syncs them.'],
  ['Stored in the cloud', 'Account and team membership; plans, subscriptions and licences; device public keys; signed leases; AI assignments and usage metadata; payments, invoices and audit logs.'],
  ['Backups', 'Automatic daily snapshots plus manual backups, integrity checks, export and restore — all handled on your PC. Backups never leave it unless you copy them.'],
  ['Expiry never deletes data', 'If a licence or demo expires or a device is revoked, Scoutdesk shows the state and enters restricted mode. Local records stay on disk and become fully editable when a valid licence or renewal is active.'],
  ['Device replacement', 'Each activation registers an RSA device key. Deactivate old devices in the portal, or ask support to reset a slot when you change hardware.'],
];

const AI_POINTS = [
  ['No provider keys on your PC', 'Scoutdesk stores AI provider credentials encrypted in the cloud vault. The desktop calls the Scoutdesk AI gateway with your session and a request signed by the device key.'],
  ['What the gateway checks', 'Account status, licence, subscription, device authorisation, AI entitlement, your organisation’s assignment and permitted model, and monthly token and budget allowances.'],
  ['What it records', 'Provider, model, tokens, estimated cost, duration, status and error code. Request bodies with customer messages are not logged; full conversations are never stored in the cloud.'],
  ['What your desktop stores', 'Prepared context, generated replies, conversation history and usage history stay in your local workspace. Only usage metadata goes to the cloud.'],
];

const TROUBLESHOOT = [
  ['Windows SmartScreen shows “unknown publisher”', 'Unsigned builds trigger this. Confirm the SHA-256 matches the Download page before running. Publisher-signed builds are planned before general availability.'],
  ['Activation says the device limit was reached', 'Your plan allows a fixed number of active devices. Deactivate an old device in the portal (Devices), or ask support to replace a slot.'],
  ['The app shows “Offline grace” or “Restricted mode”', 'If Scoutdesk cannot reach the licence service, the last valid signed lease is honoured until its offline deadline, then the app enters restricted mode. Reconnect and choose Validate now, or renew in the portal.'],
  ['Setup was interrupted or you need to reinstall', 'Run the installer again. Setup upgrades in place and keeps your workspace folder and data.'],
];

export default function DocsPage() {
  return (
    <>
      <PageHero
        eyebrow="Documentation"
        title={<>Everything you need to run <em>Scoutdesk.</em></>}
        lead="Short, accurate guides for installing Scoutdesk, activating your licence, finding your local data, using the AI gateway and managing your subscription."
        tone="docs"
      >
        <a href="#start" className="btn btn-primary btn-lg">Start reading <Icon name="arrow" size={17} /></a>
        <Link href="/download" className="btn btn-secondary btn-lg">Download Scoutdesk</Link>
      </PageHero>

      <section className="section resource-quick">
        <div className="container quick-links docs-quick">
          {TOPICS.map((topic, index) => (
            <Reveal key={topic.id} delay={index * 40}>
              <a href={`#${topic.id}`} className="quick-link">
                <span className="icon-tile soft"><Icon name={topic.icon} size={20} /></span>
                <span><b>{topic.title}</b><small>{topic.lead}</small></span>
                <Icon name="arrow" size={16} />
              </a>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="section" id="start">
        <div className="container docs-layout">
          <div className="docs-main">
            <span className="eyebrow">Getting started</span>
            <h2>Your first hour with <em>Scoutdesk.</em></h2>
            <p className="lead">Scoutdesk is a Windows desktop workspace. The cloud keeps your account, licence and billing; leads, chats and notes stay on your PC.</p>
            <div className="docs-quick-steps">
              {QUICK.map(([title, text]) => (
                <div key={title} className="docs-quick-step"><b>{title}</b><p>{text}</p></div>
              ))}
            </div>
            <div className="deep-note"><Icon name="info" size={17} /><p>Scoutdesk requires Windows 10 or 11 (64-bit) and an active desktop session while background monitoring runs. Closing the window keeps Scoutdesk in the system tray; quitting from the tray stops the worker completely.</p></div>

            <h2 id="install">Install &amp; upgrade</h2>
            <p>Download Scoutdesk from the official Download page or the signed-in portal. The page publishes the version, file size, release date, SHA-256 checksum and release notes for the latest approved build.</p>
            <div className="code-line docs-code"><code>Get-FileHash .\Scoutdesk-1.0-Setup.exe -Algorithm SHA256</code></div>
            <p>The output must match the published SHA-256 exactly, ignoring letter case. Setup upgrades in place, keeping your install location and workspace folder. Uninstalling removes the app but leaves your data folder for a later reinstall.</p>

            <h2 id="activation">Activation &amp; licences</h2>
            <p>The activation wizard opens the first time you launch an unactivated copy of Scoutdesk. You can choose any of these routes:</p>
            <div className="docs-list">
              {ACTIVATION.map(([title, text], index) => (
                <div key={title} className="docs-list-item"><span>{String(index + 1).padStart(2, '0')}</span><div><b>{title}</b><p>{text}</p></div></div>
              ))}
            </div>
            <h3>Signed lease, offline grace and restricted mode</h3>
            <p>After activation your PC holds a signed lease that lists your plan, entitlements, limits and expiry. Scoutdesk validates it on launch, periodically while running and after account changes. The lease signature is checked locally, so local edits cannot change your subscription status.</p>
            <ul className="check-list docs-checks">
              <li><span className="tick"><Icon name="check" size={12} /></span><span><b>Online validation</b> refreshes the lease and confirms your device has not been revoked.</span></li>
              <li><span className="tick"><Icon name="check" size={12} /></span><span><b>Offline grace</b> keeps entitled features working for the grace period inside the last valid signed lease when the licence service cannot be reached.</span></li>
              <li><span className="tick"><Icon name="check" size={12} /></span><span><b>Restricted mode</b> starts after expiry, revocation or the end of offline grace. Local records remain readable and exportable, while mutating actions are blocked until you renew or reconnect.</span></li>
              <li><span className="tick"><Icon name="check" size={12} /></span><span><b>Clock tampering</b> is detected using a stored high-water timestamp; rolling the Windows clock back does not extend a lease.</span></li>
            </ul>

            <h2 id="local-data">Local data &amp; ownership</h2>
            <p>Your workspace belongs to you. Scoutdesk is designed so that losing a subscription never means losing your records.</p>
            <div className="docs-list">
              {DATA_POINTS.map(([title, text], index) => (
                <div key={title} className="docs-list-item"><span>{String(index + 1).padStart(2, '0')}</span><div><b>{title}</b><p>{text}</p></div></div>
              ))}
            </div>

            <h2 id="ai">AI &amp; privacy</h2>
            <div className="docs-list">
              {AI_POINTS.map(([title, text], index) => (
                <div key={title} className="docs-list-item"><span>{String(index + 1).padStart(2, '0')}</span><div><b>{title}</b><p>{text}</p></div></div>
              ))}
            </div>

            <h2 id="portal">Customer portal</h2>
            <p>Sign in at <Link href="/portal" className="text-link">/portal</Link> to manage your organisation. The portal sections are:</p>
            <div className="docs-portal-grid">
              {[['Dashboard', 'Plan, licence and device summary at a glance.'], ['My organisation', 'Organisation profile, team members and roles.'], ['Subscription', 'Renew, upgrade or change interval; view expiry.'], ['Licences', 'Licence status and plan.'], ['Devices', 'See activated PCs and deactivate a device.'], ['Downloads', 'Time-limited download links for approved releases.'], ['Usage & billing', 'AI token consumption, invoices and checkout or renewal.'], ['Support & security', 'Open support requests, sessions and password controls.']].map(([title, text]) => (
                <div key={title} className="docs-portal-item"><b>{title}</b><p>{text}</p></div>
              ))}
            </div>

            <h2 id="troubleshoot">Troubleshooting</h2>
            <div className="docs-faq">
              {TROUBLESHOOT.map(([q, a]) => (
                <details key={q} className="guide-details docs-detail">
                  <summary>{q} <span><Icon name="chevronDown" size={16} /></span></summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>

          <aside className="docs-aside">
            <div className="resource-side-card">
              <span className="icon-tile indigo"><Icon name="download" size={23} /></span>
              <h3>Download Scoutdesk</h3>
              <p>Verify the checksum and install the latest approved Windows x64 build.</p>
              <Link href="/download" className="btn btn-primary btn-block">Go to downloads <Icon name="download" size={16} /></Link>
            </div>
            <div className="resource-side-card">
              <span className="icon-tile teal"><Icon name="shield" size={23} /></span>
              <h3>Security &amp; data boundary</h3>
              <p>How local-first storage, signed leases, device binding and the AI gateway fit together.</p>
              <Link href="/security" className="text-link">Read the security overview <Icon name="arrow" size={15} /></Link>
            </div>
            <div className="resource-side-card">
              <span className="icon-tile soft"><Icon name="lifeBuoy" size={23} /></span>
              <h3>Still stuck?</h3>
              <p>Send us the exact message you see and which step you were on. Never send your password, licence key or customer records.</p>
              <Link href="/contact?topic=support" className="btn btn-secondary btn-block">Contact support</Link>
            </div>
          </aside>
        </div>
      </section>

      <CtaBand
        eyebrow="Ready to try it?"
        title="Install Scoutdesk, then activate with a demo or licence."
        text="Create your customer account, verify your email and request a guided demo for your organisation."
        primary={{ href: '/demo', label: 'Book a guided demo' }}
        secondary={{ href: '/contact', label: 'Request access' }}
      />
    </>
  );
}
