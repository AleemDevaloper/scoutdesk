'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiRequest, STATIC_PREVIEW } from '../lib/api';
import { FALLBACK_PLANS } from '../lib/content';
import { Icon } from './icons';
import { Notice } from './ui';

const TEAM_SIZES = ['Just me', '2–5 people', '6–20 people', '21+ people'];
const TIMES = ['Weekday mornings (PKT)', 'Weekday afternoons (PKT)', 'Weekday evenings (PKT)', 'Any time — email me options'];
const EMPTY = { name: '', email: '', company: '', phone: '', team_size: 'Just me', plan: '', preferred_time: TIMES[0], message: '', website: '' };

export default function DemoRequestForm() {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validate() {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'Please enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid work email so we can reply.';
    if (form.company.trim().length < 2) next.company = 'Tell us the name of your business.';
    if (form.phone.trim() && form.phone.trim().length < 7) next.phone = 'Enter a reachable phone or WhatsApp number, or leave it empty.';
    if (form.message.trim().length > 1500) next.message = 'Please keep your note under 1,500 characters.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (STATIC_PREVIEW) {
      setError('This static website preview is not connected to the Scoutdesk message service, so your demo request was not sent.');
      return;
    }
    if (!validate()) return;
    setState('submitting');
    const planName = FALLBACK_PLANS.find((item) => item.code === form.plan)?.name;
    const lines = [
      'Demo request from the website',
      `Team size: ${form.team_size}`,
      `Plan interest: ${planName || 'Not sure yet — help me choose'}`,
      `Preferred demo time: ${form.preferred_time}`,
      form.phone.trim() ? `Phone / WhatsApp: ${form.phone.trim()}` : null,
      form.message.trim() ? `Notes: ${form.message.trim()}` : null,
    ].filter(Boolean);
    try {
      const result = await apiRequest('/contact', {
        method: 'POST',
        auth: false,
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          company: form.company.trim(),
          topic: 'sales',
          message: lines.join('\n').slice(0, 3900),
          website: form.website,
        },
      });
      const ref = result?.reference || result?.data?.id;
      setReference(ref ? String(ref).slice(0, 8).toUpperCase() : '');
      setState('sent');
    } catch (err) {
      setError(err.message || 'Your demo request could not be sent. Please try again.');
      setState('error');
    }
  }

  if (state === 'sent') {
    return (
      <div className="contact-success">
        <span className="contact-success-icon"><Icon name="checkCircle" size={34} /></span>
        <h2>Demo request received.</h2>
        <p>Thanks, {form.name.split(' ')[0]}. Our team has your request for {form.company.trim()} and will reply to <b>{form.email.trim()}</b> with available demo slots and next steps.</p>
        {reference ? <p className="fine">Reference: <code>SD-{reference}</code></p> : null}
        <div className="contact-success-points">
          <div><Icon name="user" size={17} /><span>Create and verify your Scoutdesk account so your organisation is ready when the demo licence is issued.</span></div>
          <div><Icon name="download" size={17} /><span>Install the Windows workspace on the PC you plan to use for the demo.</span></div>
        </div>
        <div className="demo-success-actions">
          <Link href="/portal?mode=register" className="btn btn-primary">Create your account <Icon name="arrow" size={16} /></Link>
          <Link href="/download" className="btn btn-secondary">Download for Windows</Link>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => { setState('idle'); setForm(EMPTY); setReference(''); }}>Send another request</button>
      </div>
    );
  }

  return (
    <form className="contact-form" onSubmit={submit} noValidate>
      {STATIC_PREVIEW ? <Notice tone="info">This static website preview is not connected to the Scoutdesk message service, so this form cannot send demo requests here.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="form-row">
        <label className={`field ${errors.name ? 'has-error' : ''}`}>
          <span className="field-label">Full name <span className="req">*</span></span>
          <input type="text" value={form.name} onChange={(event) => update('name', event.target.value)} autoComplete="name" placeholder="Ayesha Khan" required maxLength={120} aria-invalid={Boolean(errors.name)} />
          {errors.name ? <span className="field-error">{errors.name}</span> : null}
        </label>
        <label className={`field ${errors.email ? 'has-error' : ''}`}>
          <span className="field-label">Work email <span className="req">*</span></span>
          <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} autoComplete="email" placeholder="you@company.com" required maxLength={254} aria-invalid={Boolean(errors.email)} />
          {errors.email ? <span className="field-error">{errors.email}</span> : null}
        </label>
      </div>
      <div className="form-row">
        <label className={`field ${errors.company ? 'has-error' : ''}`}>
          <span className="field-label">Business name <span className="req">*</span></span>
          <input type="text" value={form.company} onChange={(event) => update('company', event.target.value)} autoComplete="organization" placeholder="Your business" required maxLength={180} aria-invalid={Boolean(errors.company)} />
          {errors.company ? <span className="field-error">{errors.company}</span> : null}
        </label>
        <label className={`field ${errors.phone ? 'has-error' : ''}`}>
          <span className="field-label">Phone / WhatsApp <span className="optional">optional</span></span>
          <input type="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} autoComplete="tel" placeholder="+92 300 0000000" maxLength={40} aria-invalid={Boolean(errors.phone)} />
          {errors.phone ? <span className="field-error">{errors.phone}</span> : null}
        </label>
      </div>
      <div className="form-row">
        <label className="field">
          <span className="field-label">Team size</span>
          <select value={form.team_size} onChange={(event) => update('team_size', event.target.value)}>
            {TEAM_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Plan you are curious about</span>
          <select value={form.plan} onChange={(event) => update('plan', event.target.value)}>
            <option value="">Not sure yet — help me choose</option>
            {FALLBACK_PLANS.map((plan) => <option key={plan.code} value={plan.code}>{plan.name}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        <span className="field-label">Preferred demo time</span>
        <select value={form.preferred_time} onChange={(event) => update('preferred_time', event.target.value)}>
          {TIMES.map((time) => <option key={time} value={time}>{time}</option>)}
        </select>
      </label>
      <label className={`field ${errors.message ? 'has-error' : ''}`}>
        <span className="field-label">What would you like to see? <span className="optional">optional</span></span>
        <textarea value={form.message} onChange={(event) => update('message', event.target.value)} rows={4} placeholder="Tell us how your team sells today and which workflow matters most — WhatsApp replies, campaigns, AI drafts or local data controls." maxLength={1500} aria-invalid={Boolean(errors.message)} />
        <span className="field-meta"><span>{errors.message ? <span className="field-error">{errors.message}</span> : 'Please do not include customer lists, passwords or sensitive business records.'}</span><span>{form.message.length.toLocaleString()} / 1,500</span></span>
      </label>
      <label className="hp-field" aria-hidden="true">
        Website
        <input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => update('website', event.target.value)} />
      </label>
      <div className="contact-form-foot">
        <p><Icon name="lock" size={15} /> Your details are used only to arrange this demo. See our <Link href="/legal#privacy">Privacy Policy</Link>.</p>
        <button type="submit" className="btn btn-primary btn-lg" disabled={state === 'submitting'}>
          {state === 'submitting' ? 'Sending request…' : 'Request my demo'} {state === 'submitting' ? null : <Icon name="send" size={17} />}
        </button>
      </div>
    </form>
  );
}
