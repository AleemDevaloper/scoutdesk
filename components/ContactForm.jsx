'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiRequest, STATIC_PREVIEW } from '../lib/api';
import { CONTACT_TOPICS, FALLBACK_PLANS } from '../lib/content';
import { Icon } from './icons';
import { Notice } from './ui';

const TOPIC_VALUES = new Set(CONTACT_TOPICS.map((topic) => topic.value));
const MESSAGE_LIMIT = 4000;

export default function ContactForm() {
  const params = useSearchParams();
  const [form, setForm] = useState({ name: '', email: '', company: '', topic: 'sales', message: '', website: '' });
  const [plan, setPlan] = useState('');
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [reference, setReference] = useState('');

  useEffect(() => {
    const topicParam = params.get('topic');
    const planParam = params.get('plan');
    const topic = TOPIC_VALUES.has(topicParam) ? topicParam : 'sales';
    const planLabel = planParam ? FALLBACK_PLANS.find((item) => item.code === planParam)?.name || planParam : '';
    setPlan(planLabel);
    setForm((current) => ({
      ...current,
      topic,
      ...(planLabel ? { message: `Hi Scoutdesk team,\n\nI'm interested in the ${planLabel} plan and would like to talk through the right fit for my team.\n\n` } : {}),
    }));
  }, [params]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validate() {
    const errors = {};
    if (form.name.trim().length < 2) errors.name = 'Please enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address so we can reply.';
    if (form.message.trim().length < 20) errors.message = 'Please add a little more detail (at least 20 characters).';
    if (form.message.length > MESSAGE_LIMIT) errors.message = `Please keep your message under ${MESSAGE_LIMIT.toLocaleString()} characters.`;
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (STATIC_PREVIEW) {
      setError('This static website preview is not connected to the Scoutdesk message service, so your message was not sent.');
      return;
    }
    if (!validate()) return;
    setState('submitting');
    try {
      const result = await apiRequest('/contact', {
        method: 'POST',
        auth: false,
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          company: form.company.trim() || null,
          topic: form.topic,
          message: form.message.trim(),
          website: form.website,
        },
      });
      const ref = result?.reference || result?.data?.id;
      setReference(ref ? String(ref).slice(0, 8).toUpperCase() : '');
      setState('sent');
    } catch (err) {
      setError(err.message || 'Your message could not be sent. Please try again.');
      setState('error');
    }
  }

  if (state === 'sent') {
    return (
      <div className="contact-success">
        <span className="contact-success-icon"><Icon name="checkCircle" size={34} /></span>
        <h2>Message received.</h2>
        <p>Thanks, {form.name.split(' ')[0]}. Your message has been delivered to the Scoutdesk team. We reply to most enquiries within two business days.</p>
        {reference ? <p className="fine">Reference: <code>SD-{reference}</code></p> : null}
        <div className="contact-success-points">
          <div><Icon name="clock" size={17} /><span>Sales and plan questions: usually within two business days.</span></div>
          <div><Icon name="shield" size={17} /><span>Security reports are treated as a priority.</span></div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => { setState('idle'); setForm({ name: '', email: '', company: '', topic: form.topic, message: '', website: '' }); }}>Send another message</button>
      </div>
    );
  }

  return (
    <form className="contact-form" onSubmit={submit} noValidate>
      {STATIC_PREVIEW ? <Notice tone="info">This static website preview is not connected to the Scoutdesk message service, so this form cannot send messages here.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {plan ? <div className="contact-plan-note"><Icon name="card" size={17} /><span>Asking about the <b>{plan}</b> plan. We&apos;ll include current pricing and limits in our reply.</span></div> : null}
      <div className="form-row">
        <label className={`field ${fieldErrors.name ? 'has-error' : ''}`}>
          <span className="field-label">Full name <span className="req">*</span></span>
          <input type="text" value={form.name} onChange={(event) => update('name', event.target.value)} autoComplete="name" placeholder="Ayesha Khan" required maxLength={120} aria-invalid={Boolean(fieldErrors.name)} />
          {fieldErrors.name ? <span className="field-error">{fieldErrors.name}</span> : null}
        </label>
        <label className={`field ${fieldErrors.email ? 'has-error' : ''}`}>
          <span className="field-label">Work email <span className="req">*</span></span>
          <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} autoComplete="email" placeholder="you@company.com" required maxLength={254} aria-invalid={Boolean(fieldErrors.email)} />
          {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
        </label>
      </div>
      <div className="form-row">
        <label className="field">
          <span className="field-label">Company <span className="optional">optional</span></span>
          <input type="text" value={form.company} onChange={(event) => update('company', event.target.value)} autoComplete="organization" placeholder="Your business" maxLength={180} />
        </label>
        <label className="field">
          <span className="field-label">What is this about? <span className="req">*</span></span>
          <select value={form.topic} onChange={(event) => update('topic', event.target.value)}>
            {CONTACT_TOPICS.map((topic) => <option key={topic.value} value={topic.value}>{topic.label}</option>)}
          </select>
        </label>
      </div>
      <label className={`field ${fieldErrors.message ? 'has-error' : ''}`}>
        <span className="field-label">Message <span className="req">*</span></span>
        <textarea value={form.message} onChange={(event) => update('message', event.target.value)} rows={7} placeholder="Tell us about your team, how you sell today and what you would like to know." required maxLength={MESSAGE_LIMIT} aria-invalid={Boolean(fieldErrors.message)} />
        <span className="field-meta"><span>{fieldErrors.message ? <span className="field-error">{fieldErrors.message}</span> : 'Please do not include customer lists, passwords or sensitive business records.'}</span><span>{form.message.length.toLocaleString()} / {MESSAGE_LIMIT.toLocaleString()}</span></span>
      </label>
      <label className="hp-field" aria-hidden="true">
        Website
        <input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => update('website', event.target.value)} />
      </label>
      <div className="contact-form-foot">
        <p><Icon name="lock" size={15} /> We use your details only to answer this enquiry. See our <Link href="/legal#privacy">Privacy Policy</Link>.</p>
        <button type="submit" className="btn btn-primary btn-lg" disabled={state === 'submitting'}>
          {state === 'submitting' ? 'Sending…' : 'Send message'} {state === 'submitting' ? null : <Icon name="send" size={17} />}
        </button>
      </div>
    </form>
  );
}
