'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { relativeTime } from '../lib/format';

/**
 * Header notification bell + dropdown shared by the Customer Portal and Super Admin console.
 */
export default function NotificationBell({
  items = [],
  unread = 0,
  loading = false,
  dark = false,
  onOpen,
  onSelectItem,
  onMarkAllRead,
  onViewAll,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) onOpen?.();
  }

  return (
    <div ref={wrapRef} className={`notif-bell-wrap ${dark ? 'is-dark' : ''}`}>
      <button
        type="button"
        className="notif-bell-btn"
        onClick={toggle}
        aria-label={unread > 0 ? `Notifications (${unread} unread)` : 'Notifications'}
        aria-expanded={open}
        title="Notifications"
      >
        <Icon name="bell" size={18} />
        {unread > 0 ? <span className="notif-badge">{unread > 99 ? '99+' : unread}</span> : null}
      </button>

      {open ? (
        <div className="notif-dropdown" role="dialog" aria-label="Notifications">
          <div className="notif-dropdown-head">
            <b>Notifications {unread > 0 ? `(${unread})` : ''}</b>
            {unread > 0 && onMarkAllRead ? (
              <button type="button" className="link-btn" onClick={() => onMarkAllRead()}>
                Mark all read
              </button>
            ) : null}
          </div>

          {loading && items.length === 0 ? (
            <div className="notif-dropdown-empty">Loading notifications…</div>
          ) : items.length === 0 ? (
            <div className="notif-dropdown-empty">You&apos;re all caught up.</div>
          ) : (
            <ul className="notif-dropdown-list">
              {items.slice(0, 12).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`notif-dropdown-item ${item.read ? '' : 'is-unread'}`}
                    onClick={() => {
                      setOpen(false);
                      onSelectItem?.(item);
                    }}
                  >
                    <span className="notif-dropdown-dot" aria-hidden="true" />
                    <span className="notif-dropdown-text">
                      <b>{item.title}</b>
                      <p>{item.body}</p>
                      {item.created_at ? <small>{relativeTime(item.created_at)}</small> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {onViewAll ? (
            <div className="notif-dropdown-foot">
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setOpen(false);
                  onViewAll();
                }}
              >
                View all notifications
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
