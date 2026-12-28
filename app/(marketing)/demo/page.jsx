import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import DemoRequestForm from '../../../components/DemoRequestForm';
import { Icon } from '../../../components/icons';

export const metadata = {
  title: 'Book a demo — See Scoutdesk on your own WhatsApp workflow',
  description: 'Request a guided Scoutdesk demo. Tell us about your team and workflow, and our team will reply with demo slots, a time-boxed demo licence and setup help for your Windows PC.',
};

const STEPS = [
  { icon: 'send', title: 'Send this request', text: 'Share your team size, plan interest and preferred time. It reaches the Scoutdesk team directly.' },
  { icon: 'user', title: 'Create and verify your account', text: 'Register in the customer portal and confirm your email so your organisation can receive a demo licence.' },
  { icon: 'sparkles', title: 'Receive your licence and activate', text: 'Once verified, we arrange a time-boxed demo. Install Scoutdesk, sign in through the activation wizard and explore with your own approved lessons.' },
];

export default function DemoPage() {
  return (
    <>
      <PageHero
        eyebrow="Demo registration"
        title={<>See Scoutdesk on <em>your workflow.</em></>}
        lead="Tell us about your team and we will reply with available slots and help you activate a time-boxed demo licence on your Windows PC."
        tone="demo"
      >
        <a href="#request" className="btn btn-primary btn-lg">Request a demo <Icon name="arrow" size={17} /></a>
        <Link href="/portal?mode=register" className="btn btn-secondary btn-lg">Create an account first</Link>
      </PageHero>

      <section className="section contact-main" id="request">
        <div className="container contact-grid">
          <Reveal className="contact-form-card">
            <div className="contact-form-head">
              <span className="eyebrow">Demo request</span>
              <h2>Tell us about your team</h2>
              <p>Fields marked with <span className="req">*</span> are required. Requests are stored securely and used only to arrange your demo.</p>
            </div>
            <DemoRequestForm />
          </Reveal>

          <Reveal className="contact-side" delay={100}>
            <div className="contact-reasons">
              <h3>What happens next</h3>
              <p>Three simple steps from this form to a workspace you can explore.</p>
              <div className="demo-steps">
                {STEPS.map((step) => (
                  <div key={step.title} className="demo-step">
                    <span className="icon-tile soft"><Icon name={step.icon} size={19} /></span>
                    <span><b>{step.title}</b><small>{step.text}</small></span>
                  </div>
                ))}
              </div>
            </div>
            <div className="contact-help-card">
              <span className="icon-tile indigo"><Icon name="download" size={21} /></span>
              <h3>Install while you wait</h3>
              <p>Scoutdesk runs on Windows 10 and 11 (64-bit). Download the installer and verify its SHA-256 before your demo.</p>
              <Link href="/download" className="btn btn-primary btn-block">Download for Windows <Icon name="download" size={16} /></Link>
              <Link href="/docs" className="text-link">Read the activation guide <Icon name="arrow" size={15} /></Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
