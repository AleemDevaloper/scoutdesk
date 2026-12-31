'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', dismissible = true }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape' && dismissible) onClose?.(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose, dismissible]);

  if (!open) return null;
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (dismissible && event.target === event.currentTarget) onClose?.(); }}
    >
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Dialog'}>
        <div className="modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {dismissible ? (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog"><Icon name="close" size={18} /></button>
          ) : null}
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function CopyButton({ value, label = 'Copy', className = '', compact = false }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" className={`btn btn-secondary btn-sm copy-btn ${className}`.trim()} onClick={copy} aria-live="polite">
      <Icon name={copied ? 'check' : 'copy'} size={compact ? 15 : 16} />
      {copied ? 'Copied' : label}
    </button>
  );
}

export function KeyReveal({ open, licenseKey, title = 'Licence key created', note = 'This key is shown once. Store it safely and share it only with the workspace owner.', onClose }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle="One-time secret"
      size="sm"
      footer={<button type="button" className="btn btn-primary" onClick={onClose}>I have saved the key</button>}
    >
      <div className="notice notice-warn">
        <Icon name="alert" size={18} />
        <span>Copy this key now. Scoutdesk stores only its hash, so it cannot be displayed again.</span>
      </div>
      <div className="key-reveal">
        <code>{licenseKey}</code>
      </div>
      <div className="key-actions">
        <CopyButton value={licenseKey || ''} label="Copy licence key" />
      </div>
      <p className="fine">{note}</p>
    </Modal>
  );
}

export function Notice({ tone = 'info', children, icon }) {
  const fallback = tone === 'danger' ? 'alert' : tone === 'success' ? 'checkCircle' : tone === 'warn' ? 'alert' : 'info';
  return (
    <div className={`notice notice-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon || fallback} size={18} />
      <div>{children}</div>
    </div>
  );
}

export function Pill({ tone = 'neutral', children }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function EmptyState({ icon = 'inbox', title, children }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon name={icon} size={22} /></span>
      <h4>{title}</h4>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

export function Field({ label, hint, required, children, className = '' }) {
  return (
    <label className={`field ${className}`.trim()}>
      <span className="field-label">{label}{required ? <span className="req" aria-hidden="true"> *</span> : null}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-input-wrap">
      <input {...props} type={visible ? 'text' : 'password'} />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </span>
  );
}

export function PageSpinner({ label = 'Loading…' }) {
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
