import { Suspense } from 'react';
import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import ContactForm from '../../../components/ContactForm';
import Reveal from '../../../components/Reveal';
import { Icon } from '../../../components/icons';

export const metadata = {
  title: 'Contact — Sales, support, privacy and security',
  description: 'Contact the Scoutdesk team about plans and demos, product support, partnerships, privacy requests or security reports. Messages are delivered directly to our team.',
};

const REASONS = [
  { icon: 'card', title: 'Plans, pricing & demos', text: 'Not sure which plan fits or want a custom demo length? Tell us about your workflow.', topic: 'sales', action: 'Ask sales' },
  { icon: 'lifeBuoy', title: 'Product support', text: 'Installation, WhatsApp Web layouts, backups or how a feature behaves in 1.0.', topic: 'support', action: 'Get support' },
  { icon: 'shield', title: 'Security report', text: 'Found a vulnerability? Report it privately with steps to reproduce. Do not test on data that is not yours.', topic: 'security', action: 'Report securely' },
  { icon: 'fileText', title: 'Privacy & data requests', text: 'Access, correction, export or deletion requests for cloud account data, plus legal and partnership enquiries.', topic: 'privacy', action: 'Make a request' },
];

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title={<>Let&apos;s talk about your <em>follow-up.</em></>}
        lead="Questions about plans, the desktop workspace, privacy or security? Send a message and it reaches the Scoutdesk team directly. We reply to most enquiries within two business days."
        tone="contact"
      />

      <section className="section contact-main">
        <div className="container contact-grid">
          <Reveal className="contact-form-card">
            <div className="contact-form-head">
              <span className="eyebrow">Send a message</span>
              <h2>How can we help?</h2>
              <p>Fields marked with <span className="req">*</span> are required. Messages are stored securely and used only to answer your enquiry.</p>
            </div>
            <Suspense fallback={<div className="loading-block"><span className="spinner" aria-hidden="true" /><span>Loading form…</span></div>}>
              <ContactForm />
            </Suspense>
          </Reveal>

          <Reveal className="contact-side" delay={100}>
            <div className="contact-reasons">
              <h3>Choose the right topic</h3>
              <p>Picking the matching topic helps your message reach the right person promptly.</p>
              <div className="contact-reason-list">
                {REASONS.map((reason) => (
                  <Link key={reason.title} href={`/contact?topic=${reason.topic}`} className="contact-reason">
                    <span className="icon-tile soft"><Icon name={reason.icon} size={19} /></span>
                    <span><b>{reason.title}</b><small>{reason.text}</small></span>
                    <Icon name="arrow" size={16} />
                  </Link>
                ))}
              </div>
            </div>
            <div className="contact-help-card">
              <span className="icon-tile indigo"><Icon name="user" size={21} /></span>
              <h3>Need help with your account?</h3>
              <p>For questions about a specific demo, licence or subscription, signing in to the portal is the fastest route.</p>
              <Link href="/portal" className="btn btn-primary btn-block">Open the customer portal <Icon name="arrow" size={16} /></Link>
              <Link href="/resources" className="text-link">Read setup and outreach guides <Icon name="arrow" size={15} /></Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
