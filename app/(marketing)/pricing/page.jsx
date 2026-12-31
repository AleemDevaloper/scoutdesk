import { useEffect, useState } from 'react';
import Link from '@/Link.jsx';
import PageHero from '../../../components/PageHero';
import PricingCards from '../../../components/PricingCards';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import FaqList from '../../../components/FaqList';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';
import { getPublicPlans } from '../../../lib/api';
import { FALLBACK_PLANS, PLAN_COPY } from '../../../lib/content';
import { compactNumber } from '../../../lib/format';


const ORDER = ['solo', 'team', 'scale'];

const BILLING_FAQS = [
  { q: 'Can I pay online today?', a: 'When Scoutdesk has enabled a payment provider for your currency, you can start checkout from the portal and the subscription activates once the provider confirms payment to our server. Otherwise our team confirms the quote, verifies payment and activates the subscription and licence. We never collect or store card details on this website.' },
  { q: 'What happens after I request a demo?', a: 'You need a verified account and an organisation. From the portal, request the guided demo and Scoutdesk issues a one-time licence with a start and end date. Demo length is set by Scoutdesk, and each organisation is eligible for one demo.' },
  { q: 'How does annual billing compare with monthly?', a: 'Annual billing is charged once for twelve months. Launch annual prices are ten times the monthly price, so you get two months free compared with paying monthly for a year. The exact amount is always shown before activation.' },
  { q: 'What is offline grace?', a: 'Offline grace is how long a licensed desktop workspace keeps working without reaching the Scoutdesk cloud. Each plan sets a number of hours within a global ceiling. The desktop verifies a signed lease offline and enforces the grace period locally.' },
  { q: 'How do cancellations work?', a: 'An organisation owner can cancel an active subscription from the portal. Cancellation takes effect at the end of the current paid period, so you keep access through time you have paid for. Cancelling never deletes local data on your PC.' },
];

function ComparisonTable({ plans }) {
  const visible = ORDER.map((code) => plans.find((plan) => plan.code === code)).filter(Boolean);
  const fallback = FALLBACK_PLANS;
  const cols = visible.length ? visible : fallback;
  const limits = (plan) => plan.limits || { users: plan.max_users, devices: plan.max_devices, ai_monthly_tokens: plan.ai_monthly_tokens, campaigns: plan.campaign_limit };
  const rows = [
    { label: 'Team members', get: (plan) => limits(plan).users },
    { label: 'Desktop devices', get: (plan) => limits(plan).devices },
    { label: 'AI tokens per month', get: (plan) => compactNumber(limits(plan).ai_monthly_tokens) },
    { label: 'Active campaigns', get: (plan) => compactNumber(limits(plan).campaigns) },
    { label: 'Offline grace', get: (plan) => `${plan.offline_grace_hours ?? 24} hours` },
    { label: 'Guided demo', get: (plan) => `${plan.trial_days || 14} days` },
    { label: 'Team workspace', get: (plan) => (plan.features || []).includes('team_workspace') || plan.code === 'team' || plan.code === 'scale' ? true : plan.code === 'solo' && plan.features ? false : null },
    { label: 'Human handover holds', get: (plan) => (plan.features || []).includes('handover_holds') || plan.code === 'team' || plan.code === 'scale' ? true : plan.code === 'solo' && plan.features ? false : null },
    { label: 'Multiple isolated workspaces', get: (plan) => (plan.features || []).includes('multi_workspace') || plan.code === 'scale' ? true : plan.features?.length ? false : null },
  ];
  return (
    <div className="compare-table-wrap">
      <table className="compare-table">
        <thead>
          <tr>
            <th>Plan details</th>
            {cols.map((plan) => <th key={plan.code}><b>{plan.name}</b><small>{PLAN_COPY[plan.code]?.tagline || ''}</small></th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <td>{row.label}</td>
              {cols.map((plan) => {
                const value = row.get(plan);
                return (
                  <td key={plan.code}>
                    {value === true ? <span className="cmp-yes"><Icon name="check" size={14} /> Included</span>
                      : value === false ? <span className="cmp-no">—</span>
                      : value ?? '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PricingPage() {
  const [catalog, setCatalog] = useState({ plans: [], live: false, checkout: { online_checkout: false, gateways: [] } });
  useEffect(() => {
    let active = true;
    getPublicPlans().then((value) => { if (active) setCatalog(value); });
    return () => { active = false; };
  }, []);
  const { plans, live, checkout } = catalog;
  const ordered = ORDER.map((code) => plans.find((plan) => plan.code === code)).filter(Boolean);
  const showPlans = ordered.length ? ordered : FALLBACK_PLANS;

  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title={<>Plans that scale with your <em>conversations.</em></>}
        lead="Start with a guided demo on your own Windows machine. Choose monthly or annual billing when ready — every paid plan includes the full workspace."
        tone="pricing"
      >
        <a href="#plans" className="btn btn-primary btn-lg">See plans <Icon name="arrow" size={17} /></a>
        <Link href="/contact?topic=sales" className="btn btn-secondary btn-lg">Talk to sales</Link>
      </PageHero>

      <section className="section pricing-main" id="plans">
        <div className="container">
          <Reveal>
            <div className="pricing-live-note">
              <span className={`live-dot ${live ? 'is-live' : ''}`} />
              {live ? 'Live plan catalog · prices and limits shown are current' : 'Plan catalog temporarily unavailable · showing standard launch pricing'}
            </div>
          </Reveal>
          <PricingCards initialPlans={plans} initialLive={live} initialCheckout={checkout} />
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <SectionHead
            eyebrow="Compare every detail"
            title={<>Find the right <em>room</em> for your team.</>}
            lead="Every plan includes the same core workspace. Pick the limits that match your volume today — you can change them later."
          />
          <Reveal><ComparisonTable plans={showPlans} /></Reveal>
          <p className="table-footnote"><Icon name="info" size={15} /> Limits shown are the current published catalog. Launch pricing is in USD; annual prices include two months free. Final amounts are confirmed before activation.</p>
        </div>
      </section>

      <section className="section faq-section">
        <div className="container faq-grid">
          <div>
            <span className="eyebrow">Billing questions</span>
            <h2>Before you choose a <em>plan.</em></h2>
            <p className="lead">Clear answers about billing, demos and activation today.</p>
            <div className="faq-side-card"><Icon name="card" size={20} /><div><b>{checkout?.online_checkout ? 'Online checkout is enabled' : 'Sales-assisted activation today'}</b><p>{checkout?.online_checkout ? 'Start checkout from the customer portal once you are signed in. The subscription activates only after the payment provider confirms payment to our server.' : 'Request access, pick a plan and talk to us. We activate a paid subscription only after verifying payment and recording a reference.'}</p></div></div>
          </div>
          <FaqList items={BILLING_FAQS} />
        </div>
      </section>

      <CtaBand
        eyebrow="Try before you decide"
        title="Start with a guided demo — no card required."
        text="Request access, verify your email, and request a time-boxed demo from the customer portal."
        primary={{ href: '/contact', label: 'Request access' }}
        secondary={{ href: '/contact?topic=sales', label: 'Talk to sales' }}
      />
    </>
  );
}
