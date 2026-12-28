'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { SectionHeader, relativeTime, shortTime } from './shared';

const POLL_MS = 3500;

function dayKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(value) === dayKey(today)) return 'Today';
  if (dayKey(value) === dayKey(yesterday)) return 'Yesterday';
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * Customer portal support chat. Conversations and messages are scoped to the active
 * organisation; polling keeps replies from the Super Admin console near real-time and
 * opening a thread marks the admin's replies as read.
 */
export default function ChatSupportSection({ orgId, onUnauthorized, onUnreadChange, refreshOrg }) {
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [active, setActive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newError, setNewError] = useState('');
  const [creating, setCreating] = useState(false);

  const activeIdRef = useRef('');
  const autoPickRef = useRef(true);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const messagesRef = useRef(null);
  const subjectRef = useRef(null);
  const authRef = useRef(onUnauthorized);
  const unreadRef = useRef(onUnreadChange);
  authRef.current = onUnauthorized;
  unreadRef.current = onUnreadChange;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const load = useCallback(async (conversationId = '', { quiet = true } = {}) => {
    const seq = ++seqRef.current;
    try {
      const query = conversationId ? `?conversation=${encodeURIComponent(conversationId)}` : '';
      const result = await apiRequest(`/portal/support/chat${query}`, { organizationId: orgId });
      if (!mountedRef.current || seq !== seqRef.current) return null;
      const data = result?.data || {};
      const list = Array.isArray(data.conversations) ? data.conversations : [];
      setConversations(list);
      setError('');
      setLoading(false);
      setRefreshing(false);
      unreadRef.current?.(Number(data.unread || 0));
      if (data.conversation) {
        setActive(data.conversation);
        setThreadLoading(false);
      }
      // Desktop opens the latest conversation automatically; narrow screens start on the conversation list.
      if (!conversationId && autoPickRef.current && list.length > 0 && window.innerWidth > 900) {
        autoPickRef.current = false;
        activeIdRef.current = list[0].id;
        setActiveId(list[0].id);
        return load(list[0].id, { quiet: true });
      }
      return data;
    } catch (err) {
      if (!mountedRef.current || seq !== seqRef.current) return null;
      if (err?.status === 401) { authRef.current?.(); return null; }
      if (!quiet) setLoading(false);
      setRefreshing(false);
      setThreadLoading(false);
      if (err?.status === 404) {
        activeIdRef.current = '';
        setActiveId('');
        setActive(null);
        setError('That conversation could not be found. Refresh to see your latest conversations.');
      } else {
        setError(err?.message || 'Support chat could not be loaded right now.');
      }
      return null;
    }
  }, [orgId]);

  // Reset when the selected organisation changes and start polling.
  useEffect(() => {
    activeIdRef.current = '';
    autoPickRef.current = true;
    setConversations([]);
    setActiveId('');
    setActive(null);
    setDraft('');
    setSendError('');
    setShowNew(false);
    setLoading(true);
    setError('');

    let cancelled = false;
    let timer = null;
    let first = true;
    async function tick() {
      if (cancelled) return;
      await load(activeIdRef.current, { quiet: !first });
      first = false;
      if (!cancelled) timer = window.setTimeout(tick, POLL_MS);
    }
    tick();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, load]);

  useEffect(() => {
    if (showNew) subjectRef.current?.focus();
  }, [showNew]);

  const activeMessageCount = active?.messages?.length || 0;
  useEffect(() => {
    const node = messagesRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [activeId, activeMessageCount]);

  function selectConversation(id) {
    if (!id) return;
    autoPickRef.current = false;
    activeIdRef.current = id;
    setActiveId(id);
    setSendError('');
    setDraft('');
    setActive((current) => (current && current.id === id ? current : null));
    setThreadLoading(true);
    load(id, { quiet: true });
  }

  function backToList() {
    autoPickRef.current = false;
    activeIdRef.current = '';
    setActiveId('');
    setActive(null);
    setSendError('');
  }

  async function startConversation(event) {
    event.preventDefault();
    if (creating) return;
    setNewError('');
    setCreating(true);
    try {
      const subject = newSubject.trim();
      const result = await apiRequest('/portal/support/chat/conversations', {
        method: 'POST', organizationId: orgId, body: subject ? { subject } : {},
      });
      const conversation = result?.data;
      if (!mountedRef.current) return;
      setShowNew(false);
      setNewSubject('');
      if (conversation?.id) {
        autoPickRef.current = false;
        activeIdRef.current = conversation.id;
        setActiveId(conversation.id);
        setActive(conversation);
        setConversations((current) => [conversation, ...current.filter((item) => item.id !== conversation.id)]);
        setThreadLoading(false);
        setDraft('');
      }
    } catch (err) {
      if (err?.status === 401) { authRef.current?.(); return; }
      setNewError(err?.message || 'The conversation could not be started right now.');
    } finally {
      if (mountedRef.current) setCreating(false);
    }
  }

  async function sendMessage(event) {
    event?.preventDefault?.();
    const body = draft.trim();
    if (!body || sending || !activeIdRef.current) return;
    const conversationId = activeIdRef.current;
    setSending(true);
    setSendError('');
    try {
      const result = await apiRequest(`/portal/support/chat/conversations/${conversationId}/messages`, {
        method: 'POST', organizationId: orgId, body: { body },
      });
      if (!mountedRef.current) return;
      const message = result?.data?.message;
      const summary = result?.data?.conversation;
      setDraft('');
      if (message) {
        setActive((current) => {
          if (!current || current.id !== conversationId) return current;
          if ((current.messages || []).some((item) => item.id === message.id)) return current;
          return { ...current, ...(summary || {}), messages: [...(current.messages || []), message] };
        });
        setConversations((current) => {
          const existing = current.find((item) => item.id === conversationId);
          const updated = { ...(existing || {}), ...(summary || {}), id: conversationId, last_message_preview: message.body, last_message_sender: 'customer', last_message_at: message.created_at };
          return [updated, ...current.filter((item) => item.id !== conversationId)];
        });
      }
      await load(conversationId, { quiet: true });
      refreshOrg?.(true);
    } catch (err) {
      if (err?.status === 401) { authRef.current?.(); return; }
      if (err?.status === 404) {
        setSendError('This conversation no longer exists. Refresh the page to see your latest conversations.');
        load('', { quiet: true });
      } else {
        setSendError(err?.message || 'Your message could not be sent. Please try again.');
      }
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }

  function handleComposerKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault();
      if (draft.trim() && !sending) sendMessage();
    }
  }

  const threadOpen = Boolean(activeId);

  return (
    <section className="dash-panel support-schat-panel">
      <SectionHeader
        eyebrow="Chat support"
        title="Talk to the Scoutdesk team."
        subtitle="Start a conversation and chat directly with our Super Admin team. Replies appear here in your portal — keep passwords, licence keys and customer data out of chat."
        onRefresh={() => { setRefreshing(true); load(activeIdRef.current, { quiet: true }); refreshOrg?.(true); }}
        busy={refreshing}
      />

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(activeIdRef.current, { quiet: false })}>Try again</button></Notice> : null}

      <div className={`schat-shell ${threadOpen ? 'has-thread' : ''}`}>
        <aside className="schat-side" aria-label="Conversations">
          <div className="schat-side-head">
            <div>
              <b>Conversations</b>
              <small>{conversations.length === 0 ? 'No chats yet' : `${conversations.length} conversation${conversations.length === 1 ? '' : 's'}`}</small>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setShowNew((open) => !open); setNewError(''); }}>
              <Icon name="plus" size={14} /> New
            </button>
          </div>

          {showNew ? (
            <form className="schat-new-form" onSubmit={startConversation}>
              <label htmlFor="schat-new-subject">Topic <span>(optional)</span></label>
              <input
                id="schat-new-subject"
                ref={subjectRef}
                type="text"
                value={newSubject}
                onChange={(event) => { setNewSubject(event.target.value); setNewError(''); }}
                placeholder="e.g. Licence activation"
                maxLength={180}
              />
              {newError ? <span className="field-error">{newError}</span> : null}
              <div className="schat-new-actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={creating}>{creating ? 'Starting.' : 'Start chat'}</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setShowNew(false); setNewError(''); setNewSubject(''); }}>Cancel</button>
              </div>
            </form>
          ) : null}

          <div className="schat-thread-list">
            {loading && conversations.length === 0 ? (
              <p className="schat-side-empty">Loading conversations.</p>
            ) : conversations.length === 0 ? (
              <div className="schat-side-empty">
                <span className="schat-side-empty-icon"><Icon name="message" size={20} /></span>
                <b>No conversations yet</b>
                <p>Start a chat and our team will reply here.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => { setShowNew(true); setNewError(''); }}><Icon name="plus" size={14} /> New conversation</button>
              </div>
            ) : conversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                className={`schat-thread-item ${activeId === conversation.id ? 'is-active' : ''}`}
                onClick={() => selectConversation(conversation.id)}
                aria-current={activeId === conversation.id ? 'true' : undefined}
              >
                <span className="schat-thread-top">
                  <b>{conversation.subject || 'Support chat'}</b>
                  {conversation.unread_count > 0 ? <em className="schat-unread">{conversation.unread_count}</em> : null}
                </span>
                <span className="schat-thread-preview">{conversation.last_message_preview || 'No messages yet — say hello.'}</span>
                <span className="schat-thread-meta">
                  <span className={`schat-state ${conversation.status === 'closed' ? 'is-closed' : ''}`}>{conversation.status === 'closed' ? 'Closed' : 'Open'}</span>
                  <time dateTime={conversation.last_message_at || conversation.created_at}>{relativeTime(conversation.last_message_at || conversation.created_at)}</time>
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section className="schat-main" aria-label="Conversation">
          {activeId ? (active ? (
            <>
              <header className="schat-head">
                <button type="button" className="schat-back" onClick={backToList} aria-label="Back to conversations"><Icon name="chevronLeft" size={18} /></button>
                <span className="schat-head-avatar" aria-hidden="true"><Icon name="lifeBuoy" size={18} /></span>
                <div className="schat-head-text">
                  <b>{active.subject || 'Support chat'}</b>
                  <small>{active.status === 'closed' ? 'Closed by support — sending a message reopens it' : 'Scoutdesk Support · replies appear in this portal'}</small>
                </div>
                <Pill tone={active.status === 'closed' ? 'neutral' : 'green'}>{active.status === 'closed' ? 'Closed' : 'Open'}</Pill>
              </header>

              <div className="schat-messages" ref={messagesRef} role="log" aria-live="polite" aria-label="Messages">
                {threadLoading && (active.messages || []).length === 0 ? (
                  <p className="schat-messages-empty">Loading messages.</p>
                ) : (active.messages || []).length === 0 ? (
                  <div className="schat-messages-empty">
                    <span className="schat-empty-icon"><Icon name="message" size={22} /></span>
                    <b>No messages yet</b>
                    <p>Write your message below and the Scoutdesk team will reply here.</p>
                  </div>
                ) : (active.messages || []).map((message, index, all) => {
                  const previous = index > 0 ? all[index - 1] : null;
                  const showDay = !previous || dayKey(previous.created_at) !== dayKey(message.created_at);
                  return (
                    <div key={message.id} className={`schat-entry ${message.mine ? 'is-mine' : ''}`}>
                      {showDay ? <div className="schat-day"><span>{dayLabel(message.created_at)}</span></div> : null}
                      <div className="schat-msg">
                        {!message.mine ? (
                          <span className="schat-avatar" aria-hidden="true"><Icon name="lifeBuoy" size={15} /></span>
                        ) : null}
                        <div className="schat-bubble-wrap">
                          <div className="schat-bubble">
                            <p>{message.body}</p>
                          </div>
                          <span className="schat-meta" title={shortTime(message.created_at)}>
                            {message.mine ? 'You' : message.sender_name || 'Scoutdesk Support'} · {relativeTime(message.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {active.status === 'closed' ? (
                <div className="schat-closed-note"><Icon name="lock" size={15} /> This conversation was closed. Send a message to reopen it, or start a new conversation.</div>
              ) : null}
              {sendError ? <div className="schat-inline-error"><Notice tone="danger">{sendError}</Notice></div> : null}

              <form className="schat-composer" onSubmit={sendMessage}>
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(event) => { setDraft(event.target.value); if (sendError) setSendError(''); }}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Write a message..."
                  maxLength={4000}
                  aria-label="Message"
                  disabled={sending}
                />
                <button type="submit" className="btn btn-primary schat-send" disabled={sending || !draft.trim()}>
                  <Icon name="send" size={16} /><span>{sending ? 'Sending' : 'Send'}</span>
                </button>
              </form>
              <p className="schat-hint">Enter to send · Shift + Enter for a new line · {4000 - draft.length} characters left</p>
            </>
          ) : (
            <div className="schat-empty">
              <p>Loading messages.</p>
            </div>
          )) : (
            <div className="schat-empty">
              <span className="schat-empty-icon"><Icon name="message" size={24} /></span>
              <h2>How can we help?</h2>
              <p>Start a conversation with the Scoutdesk team. Replies appear here in your portal and are handled by our Super Admin team.</p>
              <button type="button" className="btn btn-primary" onClick={() => { setShowNew(true); setNewError(''); }}><Icon name="plus" size={16} /> New conversation</button>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
