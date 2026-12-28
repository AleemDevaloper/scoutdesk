'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const WHATSAPP_NUMBER = '923087923041';
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('Hi Scoutdesk team, I have a question about Scoutdesk.')}`;
const COOKIE_KEY = 'sd_cookie_consent_v1';

const QUICK_PROMPTS = [
  { label: 'Download Windows 1.0', reply: 'You can download Scoutdesk 1.0 for Windows (64-bit) with SHA-256 verification on our Download page.', href: '/download', cta: 'Open Download page' },
  { label: 'Pricing & plans', reply: 'View our plans, limits, and annual options on the Pricing page, or request a guided demo.', href: '/pricing', cta: 'View Pricing' },
  { label: 'WhatsApp automation', reply: 'Scoutdesk runs a local-first WhatsApp inbox with rule-based human handovers, guardrailed campaigns, and optional voice-note transcription.', href: '/whatsapp-automation', cta: 'Explore WhatsApp features' },
  { label: 'Talk to support', reply: 'You can message our team directly on WhatsApp at +92 308 7923041 or send a message via the Contact page.', href: WHATSAPP_URL, cta: 'Chat on WhatsApp', external: true },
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
    reply: 'Scoutdesk is a local-first Windows sales workspace for WhatsApp conversations, CRM, and guardrailed AI replies. Would you like to download 1.0, check pricing, or chat with us on WhatsApp (+92 308 7923041)?',
    href: WHATSAPP_URL,
    cta: 'Chat on WhatsApp',
    external: true,
  };
}

export default function FloatingWidgets() {
  const [cookieState, setCookieState] = useState('loading');
  const [showTop, setShowTop] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'bot',
      text: 'Hi! I am the Scoutdesk assistant. Ask about Windows 1.0 download, pricing, WhatsApp automation, or support.',
    },
  ]);
  const listRef = useRef(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COOKIE_KEY);
      setCookieState(saved ? 'dismissed' : 'open');
    } catch {
      setCookieState('open');
    }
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
  }, [messages, chatOpen]);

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

  function sendPrompt(item) {
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: item.label },
      { role: 'bot', text: item.reply, href: item.href, cta: item.cta, external: item.external },
    ]);
  }

  function handleSubmit(event) {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    const match = replyFor(trimmed);
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: trimmed },
      { role: 'bot', text: match.reply, href: match.href, cta: match.cta, external: match.external },
    ]);
    setInput('');
  }

  return (
    <>
      {cookieState === 'open' ? (
        <aside className="sd-cookie-banner" aria-label="Cookie consent">
          <div className="sd-cookie-body">
            <strong>Cookies &amp; privacy</strong>
            <p>
              We use essential storage for site preferences and privacy-friendly analytics to improve Scoutdesk.{' '}
              <Link href="/legal">Privacy &amp; legal</Link>
            </p>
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
              <div>
                <strong>Scoutdesk Assistant</strong>
                <span>Instant answers · +92 308 7923041</span>
              </div>
              <button type="button" className="sd-chat-close" onClick={() => setChatOpen(false)} aria-label="Close chat">
                ×
              </button>
            </header>

            <div className="sd-chat-messages" ref={listRef}>
              {messages.map((msg, idx) => (
                <div key={idx} className={`sd-chat-msg ${msg.role === 'user' ? 'is-user' : 'is-bot'}`}>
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
              ))}
            </div>

            <div className="sd-chat-chips">
              {QUICK_PROMPTS.map((item) => (
                <button key={item.label} type="button" className="sd-chat-chip" onClick={() => sendPrompt(item)}>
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
              <button type="submit" aria-label="Send message">Send</button>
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
              title="Back to top"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
            title="WhatsApp +92 308 7923041"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.08c-.24.68-1.41 1.3-1.95 1.38-.51.08-1.15.11-1.86-.12-.43-.14-.98-.32-1.69-.63-2.98-1.29-4.92-4.3-5.07-4.5-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.58.83 2.02.9 2.17.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.17-.31.38-.45.51-.15.15-.3.31-.13.61.17.3.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.37 1.46.3.15.48.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.34.07.13.07.73-.17 1.41z" />
            </svg>
          </a>

          <button
            type="button"
            className="sd-fab sd-fab-chat"
            onClick={() => setChatOpen((prev) => !prev)}
            aria-label={chatOpen ? 'Close AI assistant' : 'Open AI assistant'}
            aria-expanded={chatOpen}
            title="AI Assistant"
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <path d="M8 10h.01" />
              <path d="M12 10h.01" />
              <path d="M16 10h.01" />
            </svg>
          </button>
        </div>
      </div>
    </>
  );
}
