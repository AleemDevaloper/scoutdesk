import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';

export const metadata = {
  title: 'About Scoutdesk — Local-first software for people who sell in conversations',
  description: 'Scoutdesk is independent Windows sales software built by Muhammad Aleem. Read why we believe customer records belong on your PC and how we are shipping the commercial platform in the open.',
};

const PRINCIPLES = [
  { icon: 'hardDrive', title: 'Your records belong to you', text: 'Customer data stays readable on a machine you control. A lapsed subscription or an internet outage should never hold your records hostage.' },
  { icon: 'hand', title: 'Automation with a brake pedal', text: 'AI should make good salespeople faster, not make spam faster. We would rather pause and ask for help than confidently send the wrong thing.' },
  { icon: 'eye', title: 'Say what is true today', text: 'We distinguish what is implemented and tested from what is still planned. No fake badges, no invented logos, no “coming soon” passed off as live.' },
  { icon: 'users', title: 'Respect the person on the other end', text: 'Every feature is shaped around consent, clear opt-outs and the idea that a WhatsApp number belongs to a real person.' },
];

const STATUS = [
  { phase: 'Done', tone: 'done', title: 'Desktop workspace 1.0', text: 'Local SQLite workspace, CRM, research, WhatsApp inbox, approved AI drafts, guardrailed campaigns, team roles and integrity-checked backups.' },
  { phase: 'Done', tone: 'done', title: 'Licensing, cloud API & portals', text: 'Activation, DPAPI storage, signed leases, offline grace and restricted mode, plus the Laravel API, customer portal, Super Admin console and AI gateway.' },
  { phase: 'In progress', tone: 'active', title: 'Signing, hosting & launch', text: 'Authenticode-signed installers, a hosted production environment with backups and monitoring, legal review and cookie-based web sessions.' },
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About Scoutdesk"
        title={<>Software for the person doing the <em>follow-up.</em></>}
        lead="Small sales teams rarely lose deals for lack of another dashboard. They lose deals because follow-up is scattered across tabs, phones and memory. Scoutdesk is a calmer way to work."
      >
        <Link href="/features" className="btn btn-primary btn-lg">See what we built <Icon name="arrow" size={17} /></Link>
        <Link href="/contact" className="btn btn-secondary btn-lg">Get in touch</Link>
      </PageHero>

      <section className="section">
        <div className="container about-story-grid">
          <Reveal>
            <span className="eyebrow">Our story</span>
            <h2>Independent software, built with <em>intent.</em></h2>
            <p className="lead">Scoutdesk is designed and built by Muhammad Aleem, an independent software developer based in Pakistan — one focused Windows application and the commercial platform around it.</p>
            <p>It was shaped around chat-first selling: import contacts you may message, start careful conversations, let approved AI handle routine questions, and route anything sensitive to a person. The records stay in a local SQLite workspace on your PC, not in a vendor’s cloud.</p>
            <div className="founder-card">
              <span className="founder-avatar">MA</span>
              <div><b>Muhammad Aleem</b><small>Founder &amp; developer · Zylvoo, Pakistan</small><p>“If a feature cannot be explained honestly, it is not ready to ship.”</p></div>
            </div>
          </Reveal>
          <Reveal delay={100} className="about-side">
            <div className="about-stat-card">
              <span className="eyebrow">At a glance</span>
              <dl>
                <div><dt>Product</dt><dd>Scoutdesk desktop 1.0</dd></div>
                <div><dt>Platform</dt><dd>Windows 10 &amp; 11 x64</dd></div>
                <div><dt>Architecture</dt><dd>Local-first SQLite workspace</dd></div>
                <div><dt>Cloud layer</dt><dd>Laravel API + Next.js portals</dd></div>
                <div><dt>Company</dt><dd>Independent · Zylvoo, Pakistan</dd></div>
                <div><dt>Affiliation</dt><dd>Unaffiliated with WhatsApp or Meta</dd></div>
              </dl>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <SectionHead eyebrow="What we believe" title={<>Four principles we <em>actually</em> use.</>} lead="Each one shows up in what we build — and in what we refuse to build." />
          <div className="principles-grid">
            {PRINCIPLES.map((item, index) => (
              <Reveal key={item.title} className="principle-card" delay={(index % 2) * 80}>
                <span className="icon-tile soft"><Icon name={item.icon} size={23} /></span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHead eyebrow="How we ship" title={<>Built in phases, <em>labelled</em> clearly.</>} lead="Here is the honest state of each stage." />
          <div className="roadmap">
            {STATUS.map((item, index) => (
              <Reveal key={item.title} className="roadmap-row" delay={index * 60}>
                <div className="roadmap-marker"><span className={`roadmap-dot roadmap-${item.tone}`} />{index < STATUS.length - 1 ? <i /> : null}</div>
                <div className="roadmap-content">
                  <span className={`pill pill-${item.tone === 'done' ? 'green' : 'indigo'}`}>{item.phase}</span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <CtaBand
        eyebrow="Talk to the maker"
        title="Questions, feedback or a workflow we should see?"
        text="Scoutdesk is independent software, so messages reach the person building it. Tell us how you sell and what gets in the way."
        primary={{ href: '/contact', label: 'Contact us' }}
        secondary={{ href: '/resources', label: 'Read the field guides' }}
      />
    </>
  );
}
