'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, initials, relativeTime } from '../../lib/format';
import { TabHeader } from './shared';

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
 * Super Admin support inbox. Lists every organisation conversation with unread
 * counts and lets the administrator reply or close/reopen the thread. Opening a
 * conversation marks the customer's messages as read.
 */
export default function SupportChatTab({ notify, onUnauthorized, onUnreadChange }) {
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
  const [statusBusy, setStatusBusy] = useState(false);

  const activeIdRef = useRef('');
  const autoPickRef = useRef(true);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const messagesRef = useRef(null);
  const authRef = useRef(onUnauthorized);
  const unreadRef = useRef(onUnreadChange);
  const notifyRef = useRef(notify);
  authRef.current = onUnauthorized;
  unreadRef.current = onUnreadChange;
  notifyRef.current = notify;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const load = useCallback(async (conversationId = '', { quiet = true } = {}) => {
    const seq = ++seqRef.current;
    try {
      const query = conversationId ? `?conversation=${encodeURIComponent(conversationId)}` : '';
      const result = await apiRequest(`/admin/support/chat${query}`);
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
      // Desktop opens the latest conversation automatically; narrow screens start on the inbox list.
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
        setError('That conversation no longer exists. The inbox has been refreshed.');
      } else {
        setError(err?.message || 'Support chat could not be loaded right now.');
      }
      return null;
    }
  }, []);

  useEffect(() => {
    activeIdRef.current = '';
    autoPickRef.current = true;
    setConversations([]);
    setActiveId('');
    setActive(null);
    setDraft('');
    setSendError('');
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
  }, [load]);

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

  async function sendReply(event) {
    event?.preventDefault?.();
    const body = draft.trim();
    if (!body || sending || !activeIdRef.current) return;
    const conversationId = activeIdRef.current;
    setSending(true);
    setSendError('');
    try {
      const result = await apiRequest(`/admin/support/chat/conversations/${conversationId}/messages`, {
        method: 'POST', body: { body },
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
          const updated = { ...(existing || {}), ...(summary || {}), id: conversationId };
          return [updated, ...current.filter((item) => item.id !== conversationId)];
        });
      }
      await load(conversationId, { quiet: true });
    } catch (err) {
      if (err?.status === 401) { authRef.current?.(); return; }
      if (err?.status === 404) {
        setSendError('This conversation no longer exists.');
        load('', { quiet: true });
      } else {
        setSendError(err?.message || 'Your reply could not be sent. Please try again.');
      }
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }

  async function toggleStatus() {
    if (!active || statusBusy) return;
    const next = active.status === 'closed' ? 'open' : 'closed';
    setStatusBusy(true);
    setSendError('');
    try {
      const result = await apiRequest(`/admin/support/chat/conversations/${active.id}`, {
        method: 'PATCH', body: { status: next },
      });
      if (!mountedRef.current) return;
      const updated = result?.data;
      setActive((current) => (current && current.id === active.id ? { ...current, ...(updated || {}), status: next, messages: current.messages } : current));
      setConversations((current) => current.map((item) => (item.id === active.id ? { ...item, status: next } : item)));
      notifyRef.current?.('success', next === 'closed' ? 'Conversation closed.' : 'Conversation reopened.');
      await load(active.id, { quiet: true });
    } catch (err) {
      if (err?.status === 401) { authRef.current?.(); return; }
      setSendError(err?.message || 'The conversation status could not be updated.');
    } finally {
      if (mountedRef.current) setStatusBusy(false);
    }
  }

  function handleComposerKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault();
      if (draft.trim() && !sending) sendReply();
    }
  }

  const unreadTotal = conversations.reduce((sum, item) => sum + (Number(item.unread_count) || 0), 0);
  const threadOpen = Boolean(activeId);

  return (
    <div className="admin-tab support-schat-panel">
      <TabHeader
        eyebrow="Chat support"
        title="Customer conversations"
        subtitle="Live chats started from the customer portal. Replies appear in the customer's Chat support tab; opening a conversation marks their messages as read."
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setRefreshing(true); load(activeIdRef.current, { quiet: true }); }} disabled={refreshing}>
          <Icon name="refresh" size={15} /> {refreshing ? 'Refreshing.' : 'Refresh'}
        </button>
      </TabHeader>

      {error ? <Notice tone="danger">{error} <button type="button" className="link-btn" onClick={() => load(activeIdRef.current, { quiet: false })}>Try again</button></Notice> : null}

      <div className={`schat-shell admin-schat-shell ${threadOpen ? 'has-thread' : ''}`}>
        <aside className="schat-side" aria-label="Support inbox">
          <div className="schat-side-head">
            <div>
              <b>Inbox</b>
              <small>{conversations.length} conversation{conversations.length === 1 ? '' : 's'}{unreadTotal > 0 ? ` · ${unreadTotal} unread` : ''}</small>
            </div>
          </div>

          <div className="schat-thread-list">
            {loading && conversations.length === 0 ? (
              <p className="schat-side-empty">Loading conversations.</p>
            ) : conversations.length === 0 ? (
              <div className="schat-side-empty">
                <span className="schat-side-empty-icon"><Icon name="message" size={20} /></span>
                <b>No conversations yet</b>
                <p>When a customer starts a chat in the portal, it appears here with an unread badge.</p>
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
                  <b>{conversation.organization?.name || 'Unknown organisation'}</b>
                  {conversation.unread_count > 0 ? <em className="schat-unread">{conversation.unread_count}</em> : null}
                </span>
                <span className="schat-thread-subject">{conversation.subject || 'Support chat'}</span>
                <span className="schat-thread-preview">
                  {conversation.last_message_sender === 'admin' ? 'You: ' : conversation.user?.name ? `${conversation.user.name}: ` : ''}
                  {conversation.last_message_preview || 'No messages yet'}
                </span>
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
              <header className="schat-head admin-schat-head">
                <button type="button" className="schat-back" onClick={backToList} aria-label="Back to inbox"><Icon name="chevronLeft" size={18} /></button>
                <span className="schat-head-avatar" aria-hidden="true">{initials(active.organization?.name || 'Support')}</span>
                <div className="schat-head-text">
                  <b>{active.organization?.name || 'Unknown organisation'}</b>
                  <small>{active.subject || 'Support chat'} · {active.user ? `${active.user.name} (${active.user.email})` : 'Customer'}</small>
                </div>
                <div className="schat-head-actions">
                  <Pill tone={active.status === 'closed' ? 'neutral' : 'green'}>{active.status === 'closed' ? 'Closed' : 'Open'}</Pill>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={toggleStatus} disabled={statusBusy}>
                    {statusBusy ? 'Saving.' : active.status === 'closed' ? 'Reopen' : 'Close'}
                  </button>
                </div>
              </header>

              <div className="schat-messages" ref={messagesRef} role="log" aria-live="polite" aria-label="Messages">
                {(active.messages || []).length === 0 ? (
                  <div className="schat-messages-empty">
                    <span className="schat-empty-icon"><Icon name="message" size={22} /></span>
                    <b>No messages yet</b>
                    <p>The customer opened this conversation but has not written anything.</p>
                  </div>
                ) : (active.messages || []).map((message, index, all) => {
                  const previous = index > 0 ? all[index - 1] : null;
                  const showDay = !previous || dayKey(previous.created_at) !== dayKey(message.created_at);
                  return (
                    <div key={message.id} className={`schat-entry ${message.mine ? 'is-mine' : ''}`}>
                      {showDay ? <div className="schat-day"><span>{dayLabel(message.created_at)}</span></div> : null}
                      <div className="schat-msg">
                        {!message.mine ? (
                          <span className="schat-avatar customer" aria-hidden="true">{initials(message.sender_name)}</span>
                        ) : null}
                        <div className="schat-bubble-wrap">
                          <div className="schat-bubble">
                            <p>{message.body}</p>
                          </div>
                          <span className="schat-meta" title={formatDate(message.created_at, { time: true })}>
                            {message.mine ? 'You' : message.sender_name || 'Customer'} · {relativeTime(message.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {active.status === 'closed' ? (
                <div className="schat-closed-note"><Icon name="lock" size={15} /> This conversation is closed. Sending a reply reopens it for the customer.</div>
              ) : null}
              {sendError ? <div className="schat-inline-error"><Notice tone="danger">{sendError}</Notice></div> : null}

              <form className="schat-composer" onSubmit={sendReply}>
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(event) => { setDraft(event.target.value); if (sendError) setSendError(''); }}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Write a reply..."
                  maxLength={4000}
                  aria-label="Reply"
                  disabled={sending}
                />
                <button type="submit" className="btn btn-primary schat-send" disabled={sending || !draft.trim()}>
                  <Icon name="send" size={16} /><span>{sending ? 'Sending' : 'Send reply'}</span>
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
              <h2>Your support inbox</h2>
              <p>Select a conversation to read the customer&apos;s messages and reply. Unread customer messages are counted on the left.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
