'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { API_BASE } from '../lib/api';
import { FALLBACK_PLANS, PLAN_COPY, FEATURE_LABELS } from '../lib/content';
import { compactNumber, money } from '../lib/format';
import { Icon } from './icons';

function planFeatures(plan) {
  const copy = PLAN_COPY[plan.code];
  if (copy?.features) return copy.features;
  const limits = plan.limits || {};
  const features = [
    `${limits.users ?? 1} team ${Number(limits.users) === 1 ? 'member' : 'members'}, ${limits.devices ?? 1} ${Number(limits.devices) === 1 ? 'device' : 'devices'}`,
    `${compactNumber(limits.campaigns)} active campaigns`,
    `${compactNumber(limits.ai_monthly_tokens)} AI tokens / month`,
  ];
  if (plan.offline_grace_hours !== undefined) features.push(`${plan.offline_grace_hours}-hour offline grace`);
  const extra = (plan.features || []).map((feature) => FEATURE_LABELS[feature]).filter(Boolean).slice(0, 2);
  return [...features, ...extra];
}

function priceFor(plan, interval) {
  const prices = Array.isArray(plan.prices) ? plan.prices : [];
  return prices.find((price) => price.interval === interval && price.currency === 'USD')
    || prices.find((price) => price.interval === interval)
    || prices[0]
    || null;
}

export default function PricingCards({ initialPlans = [], initialLive = false, initialCheckout = null, compact = false }) {
  const [interval, setInterval] = useState('month');
  const [plans, setPlans] = useState(initialPlans);
  const [live, setLive] = useState(initialLive);
  const [checkout, setCheckout] = useState(initialCheckout);
  const [loading, setLoading] = useState(!initialLive);

  useEffect(() => {
    if (initialLive) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${API_BASE}/plans`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!response.ok) throw new Error('unavailable');
        const json = await response.json();
        if (!cancelled) {
          setPlans(Array.isArray(json?.data) ? json.data : []);
          setCheckout({ online_checkout: Boolean(json?.meta?.online_checkout), gateways: Array.isArray(json?.meta?.gateways) ? json.meta.gateways : [] });
          setLive(true);
        }
      } catch {
        if (!cancelled) setLive(false);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [initialLive]);

  const paidPlans = useMemo(() => plans.filter((plan) => plan.code !== 'trial'), [plans]);
  const showingFallback = !live && !loading;
  const visiblePlans = paidPlans.length ? paidPlans : showingFallback ? FALLBACK_PLANS : [];
  // Present plans from the lowest to the highest monthly price so the featured plan sits in the middle.
  const orderedPlans = useMemo(() => {
    return [...visiblePlans].sort((a, b) => {
      const left = priceFor(a, 'month')?.amount_minor ?? Number.MAX_SAFE_INTEGER;
      const right = priceFor(b, 'month')?.amount_minor ?? Number.MAX_SAFE_INTEGER;
      return left - right;
    });
  }, [visiblePlans]);
  const trialDays = Math.max(1, ...plans.map((plan) => Number(plan.trial_days) || 0), 14);

  if (loading && !visiblePlans.length) {
    return (
      <div className="price-grid" aria-busy="true" aria-label="Loading plans">
        {[0, 1, 2].map((index) => <div className="price-card price-skeleton" key={index}><span /><span /><span /><span /></div>)}
      </div>
    );
  }

  return (
    <div className={`pricing-wrap ${compact ? 'pricing-compact' : ''}`.trim()}>
      <div className="pricing-toolbar">
        <div className="billing-toggle" role="group" aria-label="Billing interval">
          <button type="button" className={interval === 'month' ? 'is-active' : ''} onClick={() => setInterval('month')} aria-pressed={interval === 'month'}>Monthly</button>
          <button type="button" className={interval === 'year' ? 'is-active' : ''} onClick={() => setInterval('year')} aria-pressed={interval === 'year'}>Annual <span>2 months free</span></button>
        </div>
        <p className="pricing-toolbar-note">
          <Icon name="card" size={15} />{' '}
          {checkout?.online_checkout
            ? `Prices in USD · online checkout available${checkout.gateways?.length ? ` (${checkout.gateways.join(', ')})` : ''}`
            : 'Prices in USD · online checkout is not enabled yet — our team activates paid plans after payment'}
        </p>
      </div>

      {showingFallback ? (
        <div className="notice notice-info pricing-notice">
          <Icon name="info" size={18} />
          <span>The live plan catalog could not be reached. Showing standard launch pricing — our team confirms the final quote before activation.</span>
        </div>
      ) : null}

      {visiblePlans.length === 0 ? (
        <div className="pricing-empty">
          <h3>Paid plans are being finalised.</h3>
          <p>Our team will confirm launch pricing and set up your workspace. In the meantime you can create an account and request a guided demo.</p>
          <div className="pricing-empty-actions">
            <Link href="/portal?mode=register" className="btn btn-primary">Create an account <Icon name="arrow" size={16} /></Link>
            <Link href="/contact?topic=sales" className="btn btn-secondary">Talk to sales</Link>
          </div>
        </div>
      ) : (
        <div className="price-grid">
          {orderedPlans.map((plan) => {
            const copy = PLAN_COPY[plan.code] || {};
            const price = priceFor(plan, interval);
            const monthly = priceFor(plan, 'month');
            const yearly = priceFor(plan, 'year');
            const featured = plan.code === 'team' || (!visiblePlans.some((item) => item.code === 'team') && plan.code === visiblePlans[1]?.code);
            const currency = price?.currency || 'USD';
            const amount = price ? (price.interval === interval ? price.amount_minor : null) : null;
            const perMonth = amount !== null && interval === 'year' ? Math.round(amount / 12) : null;
            const saving = interval === 'year' && monthly && yearly && yearly.amount_minor < monthly.amount_minor * 12
              ? monthly.amount_minor * 12 - yearly.amount_minor : 0;
            const limits = plan.limits || {};
            return (
              <article className={`price-card ${featured ? 'is-featured' : ''}`} key={plan.id || plan.code}>
                {copy.ribbon ? <span className="price-ribbon">{copy.ribbon}</span> : null}
                <div className="price-head">
                  <span className="price-tagline">{copy.tagline || 'Scoutdesk plan'}</span>
                  <h3>{plan.name}</h3>
                  <p>{plan.description || copy.highlight || 'A Scoutdesk workspace plan for your team.'}</p>
                </div>
                <div className="price-block">
                  {amount !== null ? (
                    <>
                      <div className="price-amount"><span className="price-currency">{money(0, currency).replace(/[\d.,\s]+/g, '')}</span>{Math.round(amount / 100).toLocaleString('en-US')}<small>/{interval === 'year' ? 'yr' : 'mo'}</small></div>
                      <p className="price-sub">
                        {interval === 'year' ? (perMonth !== null ? `About ${money(perMonth, currency)}/month, billed annually` : 'Billed annually') : 'Billed monthly, cancel at period end'}
                        {saving > 0 ? <b> · save {money(saving, currency)}</b> : null}
                      </p>
                    </>
                  ) : (
                    <div className="price-amount price-custom">Custom<small>pricing</small></div>
                  )}
                </div>
                <Link href={`/portal?mode=register&plan=${encodeURIComponent(plan.code)}`} className={`btn ${featured ? 'btn-white' : 'btn-primary'} btn-block`}>
                  Get {plan.name} <Icon name="arrow" size={16} />
                </Link>
                <Link href={`/contact?plan=${encodeURIComponent(plan.code)}&topic=sales`} className="price-sales-link">Questions first? Talk to sales</Link>
                <ul className="price-features">
                  {planFeatures(plan).map((feature) => (
                    <li key={feature}><span className="tick"><Icon name="check" size={12} /></span>{feature}</li>
                  ))}
                </ul>
                <div className="price-foot">
                  <span><Icon name="clock" size={14} /> {plan.trial_days || trialDays}-day guided demo</span>
                  <span><Icon name="wifiOff" size={14} /> {plan.offline_grace_hours ?? 24}h offline grace</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="trial-strip">
        <div className="trial-strip-icon"><Icon name="sparkles" size={22} /></div>
        <div>
          <b>Not sure which plan fits? Start with a guided demo.</b>
          <p>Create a free account, verify your email and request a {trialDays}-day demo from the portal. No card required.</p>
        </div>
        <Link href="/portal?mode=register" className="btn btn-secondary">Start free demo <Icon name="arrow" size={16} /></Link>
      </div>
    </div>
  );
}
