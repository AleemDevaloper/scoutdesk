import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';
import { SOLUTIONS } from '../../../lib/content';

export const metadata = {
  title: 'Solutions — For solo sellers, small teams and lead-gen agencies',
  description: 'See how solo founders, small sales teams, lead-generation agencies and chat-first service businesses use Scoutdesk to follow up faster while keeping customer data local.',
};

const NOT_FIT = [
  { title: 'You want to blast purchased lists', text: 'Scoutdesk is built around consent and reviewed lists. Unsolicited bulk messaging is not supported.' },
  { title: 'You need a fully hosted CRM', text: 'Scoutdesk is a desktop workspace, not a browser CRM. Records live on your Windows PC, or in isolated local workspaces.' },
  { title: 'You need hands-off, unsupervised AI', text: 'Scoutdesk pauses at uncertainty and hands over to a person. If nobody can review handovers, it will not deliver its value.' },
];

export default function SolutionsPage() {
  return (
    <>
      <PageHero
        eyebrow="Solutions"
        title={<>Built for people who sell in <em>conversations.</em></>}
        lead="Scoutdesk fits teams whose leads arrive by referral, enquiry or outreach and whose sale happens over WhatsApp."
      >
        <Link href="/pricing" className="btn btn-primary btn-lg">Compare plans <Icon name="arrow" size={17} /></Link>
        <Link href="/contact?topic=sales" className="btn btn-secondary btn-lg">Talk to us</Link>
      </PageHero>

      <section className="section">
        <div className="container">
          <div className="solutions-list">
            {SOLUTIONS.map((solution, index) => (
              <Reveal key={solution.name} className="solution-row" delay={index * 60}>
                <div className="solution-row-intro">
                  <span className="icon-tile soft"><Icon name={solution.icon} size={25} /></span>
                  <span className="solution-row-num">0{index + 1}</span>
                  <h2>{solution.name}</h2>
                  <span className="solution-tag">{solution.tag}</span>
                </div>
                <div className="solution-row-pain">
                  <span className="mini-label">The challenge</span>
                  <p>{solution.pain}</p>
                </div>
                <div className="solution-row-win">
                  <span className="mini-label">With Scoutdesk</span>
                  <ul>
                    {solution.withScoutdesk.map((item) => <li key={item}><span className="tick"><Icon name="check" size={12} /></span><span>{item}</span></li>)}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <SectionHead
            eyebrow="Honest fit"
            title={<>Scoutdesk is not for <em>everyone.</em></>}
            lead="Better to choose the right tool than spend a month forcing the wrong one."
          />
          <div className="notfit-grid">
            {NOT_FIT.map((item, index) => (
              <Reveal key={item.title} className="notfit-card" delay={index * 70}>
                <span className="notfit-icon"><Icon name="x" size={18} /></span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </Reveal>
            ))}
          </div>
          <div className="notfit-cta">
            <p>Sound like a fit? Start with a guided demo on your own machine.</p>
            <div>
              <Link href="/portal?mode=register" className="btn btn-primary">Create an account <Icon name="arrow" size={16} /></Link>
              <Link href="/download" className="btn btn-secondary">Download 1.0</Link>
            </div>
          </div>
        </div>
      </section>

      <CtaBand
        eyebrow="Bring your team along"
        title="A workspace your team understands by lunchtime."
        text="Install Scoutdesk, invite your team through the portal and give each person the local access they need."
        primary={{ href: '/portal?mode=register', label: 'Start with a demo' }}
        secondary={{ href: '/features', label: 'Explore the features' }}
      />
    </>
  );
}
