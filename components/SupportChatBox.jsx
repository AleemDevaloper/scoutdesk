'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { EmptyState, Notice, Pill } from './ui';
import { apiRequest } from '../lib/api';
import { relativeTime, titleCase } from '../lib/format';

/**
 * Shared two-way live support chatbox for Customer Portal and Super Admin Console.
 */
export default function SupportChatBox({
  mode = 'customer',
  orgId = '',
  onUnauthorized,
  flash,
  canManageStatus = true,
  initialSubject = '',
  onConsumedInitialSubject,
}) {
  const isAdmin = mode === 'admin';
  const basePath = isAdmin ? '/admin/support/chat' : '/portal/support/chat';
  const reqOpts = isAdmin ? {} : { organizationId: orgId };

  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [activeConv, setActiveConv] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [creating, setCreating] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [createBusy, setCreateBusy] = useState(false);

  const endRef = useRef(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (initialSubject && !isAdmin) {
      setCreating(true);
      setNewSubject(initialSubject);
      onConsumedInitialSubject?.();
    }
  }, [initialSubject, isAdmin, onConsumedInitialSubject]);

  const loadChat = useCallback(async (targetId = activeId, quiet = false) => {
    if (!isAdmin && !orgId) return;
    if (!quiet) setLoading(true);
    setError('');
    try {
      const qs = targetId ? `?conversation=${encodeURIComponent(targetId)}` : '';
      const res = await apiRequest(`${basePath}${qs}`, reqOpts);
      if (!mounted.current) return;
      const list = res?.data?.conversations || [];
      setConversations(list);
      const selected = res?.data?.conversation || null;
      if (selected) {
        setActiveConv(selected);
        setActiveId(selected.id);
      } else if (list.length > 0 && !targetId) {
        // Auto-select the most recent conversation on initial load.
        const firstId = list[0].id;
        setActiveId(firstId);
        const detail = await apiRequest(`${basePath}?conversation=${encodeURIComponent(firstId)}`, reqOpts);
        if (!mounted.current) return;
        setConversations(detail?.data?.conversations || list);
        setActiveConv(detail?.data?.conversation || null);
      } else if (!targetId) {
        setActiveConv(null);
      }
    } catch (err) {
      if (err?.status === 401) { onUnauthorized?.(); return; }
      if (mounted.current) setError(err.message || 'Could not load support chat.');
    } finally {
      if (mounted.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePath, orgId, isAdmin, activeId, onUnauthorized]);

  useEffect(() => {
    loadChat(activeId, false);
  }, [orgId, loadChat]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadChat(activeId, true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [activeId, loadChat]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConv?.messages?.length]);

  async function selectConversation(id) {
    setCreating(false);
    setActiveId(id);
    await loadChat(id, false);
  }

  async function sendMessage(event) {
    event?.preventDefault();
    const body = draft.trim();
    if (!body || !activeConv?.id || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await apiRequest(`${basePath}/conversations/${activeConv.id}/messages`, {
        method: 'POST',
        ...reqOpts,
        body: { body },
      });
      setDraft('');
      const msg = res?.data?.message;
      const conv = res?.data?.conversation;
      if (msg) {
        setActiveConv((prev) => (prev ? { ...prev, ...(conv || {}), messages: [...(prev.messages || []), msg] } : prev));
      }
      if (conv) {
        setConversations((prev) => {
          const rest = prev.filter((item) => item.id !== conv.id);
          return [conv, ...rest];
        });
      }
    } catch (err) {
      if (err?.status === 401) { onUnauthorized?.(); return; }
      setError(err.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  async function createConversation(event) {
    event.preventDefault();
    if (createBusy) return;
    setCreateBusy(true);
    setError('');
    try {
      const res = await apiRequest(`${basePath}/conversations`, {
        method: 'POST',
        ...reqOpts,
        body: { subject: newSubject.trim() || null, message: newMessage.trim() || null },
      });
      const created = res?.data;
      setNewSubject('');
      setNewMessage('');
      setCreating(false);
      if (created?.id) {
        setActiveId(created.id);
        setActiveConv(created);
        setConversations((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      }
    } catch (err) {
      if (err?.status === 401) { onUnauthorized?.(); return; }
      setError(err.message || 'Could not start conversation.');
    } finally {
      setCreateBusy(false);
    }
  }

  async function toggleStatus() {
    if (!isAdmin || !activeConv) return;
    const next = activeConv.status === 'open' ? 'closed' : 'open';
    try {
      const res = await apiRequest(`${basePath}/conversations/${activeConv.id}`, {
        method: 'PATCH',
        body: { status: next },
      });
      const updated = res?.data;
      if (updated) {
        setActiveConv((prev) => (prev ? { ...prev, ...updated } : prev));
        setConversations((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        flash?.('success', `Conversation marked ${next}.`);
      }
    } catch (err) {
      if (err?.status === 401) { onUnauthorized?.(); return; }
      setError(err.message || 'Could not update conversation status.');
    }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <div className="chatbox-shell">
        <aside className="chatbox-sidebar">
          <div className="chatbox-sidebar-head">
            <b>{isAdmin ? 'Customer chats' : 'Your chats'}</b>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadChat(activeId, true)} title="Refresh chats">
                <Icon name="refresh" size={14} />
              </button>
              {!isAdmin ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
                  <Icon name="plus" size={14} /> New
                </button>
              ) : null}
            </div>
          </div>

          {loading && conversations.length === 0 ? (
            <div className="chatbox-empty"><p>Loading chats…</p></div>
          ) : conversations.length === 0 ? (
            <div className="chatbox-empty">
              <p>{isAdmin ? 'No customer conversations yet.' : 'No conversations yet. Click New to chat with Scoutdesk support.'}</p>
            </div>
          ) : (
            <ul className="chatbox-list">
              {conversations.map((conv) => (
                <li key={conv.id}>
                  <button
                    type="button"
                    className={`chatbox-thread-btn ${activeConv?.id === conv.id && !creating ? 'is-active' : ''}`}
                    onClick={() => selectConversation(conv.id)}
                  >
                    <div className="chatbox-thread-top">
                      <b>{isAdmin ? (conv.organization?.name || conv.user?.name || 'Customer') : conv.subject}</b>
                      {conv.unread_count > 0 ? <span className="chatbox-unread">{conv.unread_count}</span> : null}
                    </div>
                    {isAdmin ? <span className="chatbox-thread-preview">{conv.subject}</span> : null}
                    <span className="chatbox-thread-preview">{conv.last_message_preview || 'No messages yet'}</span>
                    <div className="chatbox-thread-meta">
                      <span>{titleCase(conv.status)}</span>
                      <span>{conv.last_message_at ? relativeTime(conv.last_message_at) : relativeTime(conv.created_at)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <div className="chatbox-main">
          {creating && !isAdmin ? (
            <form onSubmit={createConversation} style={{ padding: 20, display: 'grid', gap: 14 }}>
              <div>
                <h3 style={{ marginBottom: 4 }}>Start a live support chat</h3>
                <p className="fine">Message Scoutdesk administrators directly. Never share passwords, API keys, or local CRM/WhatsApp records.</p>
              </div>
              <label className="field">
                <span className="field-label">Subject</span>
                <input type="text" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} placeholder="e.g. Help with desktop activation or billing" maxLength={180} />
              </label>
              <label className="field">
                <span className="field-label">Message</span>
                <textarea rows={4} value={newMessage} onChange={(e) => setNewMessage(e.target.value)} placeholder="Write your message…" maxLength={4000} />
              </label>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-primary" disabled={createBusy}>{createBusy ? 'Starting…' : 'Start chat'} <Icon name="send" size={15} /></button>
                <button type="button" className="btn btn-secondary" onClick={() => setCreating(false)} disabled={createBusy}>Cancel</button>
              </div>
            </form>
          ) : !activeConv ? (
            <div className="chatbox-empty">
              <EmptyState icon="message" title={isAdmin ? 'Select a conversation' : 'Start a conversation'}>
                {isAdmin ? 'Choose a customer chat on the left to read and reply.' : 'Start a live chat with Scoutdesk support or use the AI Software Assistant tab for instant answers.'}
              </EmptyState>
            </div>
          ) : (
            <>
              <div className="chatbox-head">
                <div>
                  <b>{activeConv.subject}</b>
                  <small>
                    {isAdmin
                      ? `${activeConv.organization?.name || 'Customer'} · ${activeConv.user?.name || ''} (${activeConv.user?.email || ''})`
                      : `Scoutdesk Live Support · ${titleCase(activeConv.status)}`}
                  </small>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Pill tone={activeConv.status === 'open' ? 'green' : 'neutral'}>{titleCase(activeConv.status)}</Pill>
                  {isAdmin && canManageStatus ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={toggleStatus}>
                      {activeConv.status === 'open' ? 'Close chat' : 'Reopen'}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="chatbox-messages">
                {(activeConv.messages || []).length === 0 ? (
                  <p className="muted" style={{ margin: 'auto' }}>No messages yet. Send the first message below.</p>
                ) : (
                  activeConv.messages.map((msg) => (
                    <div key={msg.id} className={`chat-bubble-row ${msg.mine ? 'is-mine' : 'is-other'}`}>
                      <div className="chat-bubble">{msg.body}</div>
                      <span className="chat-bubble-meta">{msg.sender_name} · {msg.created_at ? relativeTime(msg.created_at) : 'just now'}</span>
                    </div>
                  ))
                )}
                <div ref={endRef} />
              </div>

              <form className="chatbox-composer" onSubmit={sendMessage}>
                <textarea
                  rows={2}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder={activeConv.status === 'closed' && !isAdmin ? 'Send a message to reopen this chat…' : 'Type a message… (Enter to send, Shift+Enter for new line)'}
                  maxLength={4000}
                />
                <button type="submit" className="btn btn-primary" disabled={sending || !draft.trim()}>
                  <Icon name="send" size={16} /> {sending ? 'Sending…' : 'Send'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
