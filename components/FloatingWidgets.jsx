'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const WHATSAPP_NUMBER = '923087923041';
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('Hi Scoutdesk team, I have a question about Scoutdesk.')}`;
const COOKIE_KEY = 'sd_cookie_consent_v1';

const QUICK_PROMPTS = [
  {
    label: 'Download Windows 1.0',
    reply: 'Download Scoutdesk 1.0 for Windows 10/11 (64-bit) with SHA-256 verification and step-by-step setup.',
    href: '/download',
    cta: 'Open Download page',
  },
  {
    label: 'Pricing & plans',
    reply: 'Compare Scoutdesk plans, device limits, and team seats—or request a guided walkthrough.',
    href: '/pricing',
    cta: 'View Pricing',
  },
  {
    label: 'WhatsApp automation',
    reply: 'Run an always-on local WhatsApp inbox with rule-based human handovers, guardrailed campaigns, and optional voice-note transcription.',
    href: '/whatsapp-automation',
    cta: 'Explore WhatsApp features',
  },
  {
    label: 'Talk to support',
    reply: 'Message our support team directly on WhatsApp (+92 308 7923041) or send us a note via Contact.',
    href: WHATSAPP_URL,
    cta: 'Chat on WhatsApp',
    external: true,
  },
];

function replyFor(text) {
  const q = text.toLowerCase();
  if (q.includes('download') || q.includes('install') || q.includes('exe') || q.includes('windows')) {
    return QUICK_PROMPTS[0];
  }
  if (q.includes('price') || q.includes('plan') || q.includes('cost') || q.includes('trial') || q.includes('demo')) {
    return QUICK_PROMPTS[1];
  }
  if (q.includes('whatsapp') || q.includes('inbox') || q.includes('campaign') || q.includes('ai')) {
    return QUICK_PROMPTS[2];
  }
  if (q.includes('support') || q.includes('licence') || q.includes('license') || q.includes('password') || q.includes('account') || q.includes('contact')) {
    return QUICK_PROMPTS[3];
  }
  return {
    reply: 'Scoutdesk is a local-first Windows sales workspace for WhatsApp conversations, CRM, and guardrailed AI replies. Want to download 1.0, check pricing, or message us on WhatsApp (+92 308 7923041)?',
    href: WHATSAPP_URL,
    cta: 'Chat on WhatsApp',
    external: true,
  };
}

function WhatsAppIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.08c-.24.68-1.41 1.3-1.95 1.38-.51.08-1.15.11-1.86-.12-.43-.14-.98-.32-1.69-.63-2.98-1.29-4.92-4.3-5.07-4.5-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.58.83 2.02.9 2.17.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.17-.31.38-.45.51-.15.15-.3.31-.13.61.17.3.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.37 1.46.3.15.48.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.34.07.13.07.73-.17 1.41z" />
    </svg>
  );
}

export default function FloatingWidgets() {
  const [cookieState, setCookieState] = useState('loading');
  const [showTop, setShowTop] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'bot',
      text: 'Hi! Welcome to Scoutdesk. Ask me about Windows 1.0 download, pricing, WhatsApp automation, or support.',
    },
  ]);
  const listRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COOKIE_KEY);
      setCookieState(saved ? 'dismissed' : 'open');
    } catch {
      setCookieState('open');
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 320);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (chatOpen && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, typing, chatOpen]);

  function handleCookie(choice) {
    try {
      window.localStorage.setItem(COOKIE_KEY, choice);
    } catch {
      /* ignore storage errors */
    }
    setCookieState('dismissed');
  }

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function pushReply(userText, match) {
    setMessages((prev) => [...prev, { role: 'user', text: userText }]);
    setTyping(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setTyping(false);
      setMessages((prev) => [
        ...prev,
        { role: 'bot', text: match.reply, href: match.href, cta: match.cta, external: match.external },
      ]);
    }, 280);
  }

  function handleSubmit(event) {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || typing) return;
    setInput('');
    pushReply(trimmed, replyFor(trimmed));
  }

  return (
    <>
      {cookieState === 'open' ? (
        <aside className="sd-cookie-banner" aria-label="Cookie consent">
          <div className="sd-cookie-top">
            <span className="sd-cookie-badge" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            </span>
            <div className="sd-cookie-body">
              <strong>Cookies &amp; privacy</strong>
              <p>
                We use essential storage for site preferences and lightweight analytics.{' '}
                <Link href="/legal">Privacy policy</Link>
              </p>
            </div>
          </div>
          <div className="sd-cookie-actions">
            <button type="button" className="sd-cookie-btn sd-cookie-btn-ghost" onClick={() => handleCookie('essential')}>
              Essential only
            </button>
            <button type="button" className="sd-cookie-btn sd-cookie-btn-primary" onClick={() => handleCookie('accepted')}>
              Accept cookies
            </button>
          </div>
        </aside>
      ) : null}

      <div className="sd-float-stack" aria-label="Quick actions">
        {chatOpen ? (
          <section className="sd-chat-panel" aria-label="Scoutdesk AI assistant">
            <header className="sd-chat-head">
              <div className="sd-chat-head-left">
                <div className="sd-chat-avatar" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                  </svg>
                  <span className="sd-chat-status-dot" />
                </div>
                <div>
                  <strong>Scoutdesk AI</strong>
                  <span>Online · Instant help</span>
                </div>
              </div>
              <div className="sd-chat-head-actions">
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sd-chat-wa-pill"
                  title="Chat on WhatsApp +92 308 7923041"
                >
                  <WhatsAppIcon size={14} />
                  <span>WhatsApp</span>
                </a>
                <button type="button" className="sd-chat-close" onClick={() => setChatOpen(false)} aria-label="Close chat">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
            </header>

            <div className="sd-chat-messages" ref={listRef}>
              {messages.map((msg, idx) => (
                <div key={idx} className={`sd-chat-row ${msg.role === 'user' ? 'is-user' : 'is-bot'}`}>
                  <div className={`sd-chat-msg ${msg.role === 'user' ? 'is-user' : 'is-bot'}`}>
                    <p>{msg.text}</p>
                    {msg.href ? (
                      msg.external ? (
                        <a href={msg.href} target="_blank" rel="noopener noreferrer" className="sd-chat-link">
                          {msg.cta} ↗
                        </a>
                      ) : (
                        <Link href={msg.href} className="sd-chat-link" onClick={() => setChatOpen(false)}>
                          {msg.cta} →
                        </Link>
                      )
                    ) : null}
                  </div>
                </div>
              ))}
              {typing ? (
                <div className="sd-chat-row is-bot">
                  <div className="sd-chat-msg is-bot sd-typing" aria-label="Assistant is typing">
                    <span /><span /><span />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="sd-chat-chips">
              {QUICK_PROMPTS.map((item) => (
                <button key={item.label} type="button" className="sd-chat-chip" onClick={() => pushReply(item.label, item)}>
                  {item.label}
                </button>
              ))}
            </div>

            <form className="sd-chat-form" onSubmit={handleSubmit}>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about Scoutdesk..."
                aria-label="Ask Scoutdesk assistant"
                maxLength={240}
              />
              <button type="submit" aria-label="Send message" disabled={!input.trim() || typing}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m22 2-7 20-4-9-9-4Z" />
                  <path d="M22 2 11 13" />
                </svg>
              </button>
            </form>
          </section>
        ) : null}

        <div className="sd-float-buttons">
          {showTop ? (
            <button
              type="button"
              className="sd-fab sd-fab-top"
              onClick={scrollToTop}
              aria-label="Back to top"
              data-tip="Back to top"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5" />
                <path d="m5 12 7-7 7 7" />
              </svg>
            </button>
          ) : null}

          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="sd-fab sd-fab-whatsapp"
            aria-label="Chat on WhatsApp +92 308 7923041"
            data-tip="WhatsApp · +92 308 7923041"
          >
            <WhatsAppIcon size={24} />
          </a>

          <button
            type="button"
            className={`sd-fab sd-fab-chat${chatOpen ? ' is-open' : ''}`}
            onClick={() => setChatOpen((prev) => !prev)}
            aria-label={chatOpen ? 'Close AI assistant' : 'Open AI assistant'}
            aria-expanded={chatOpen}
            data-tip={chatOpen ? 'Close chat' : 'Ask Scoutdesk AI'}
          >
            {chatOpen ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            ) : (
              <>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                </svg>
                <span className="sd-online-dot" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
