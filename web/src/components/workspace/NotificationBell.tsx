import { useEffect, useRef, useState } from 'react';
import { BellIcon } from '@heroicons/react/24/outline';
import { useNavigate } from 'react-router-dom';
import { useMarkNotificationsRead, useNotifications, type NotificationItem } from '../../hooks/useNotifications';
import { useWebPush } from '../../hooks/useWebPush';

/**
 * Notification bell — polled. Click to open a flyout listing the most recent
 * 30 notifications; clicking an item navigates to its href and marks it read.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { data } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const push = useWebPush();
  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const handleClick = (n: NotificationItem) => {
    if (!n.readAt) markRead.mutate([n.id]);
    if (n.href) {
      setOpen(false);
      navigate(n.href);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        className="rounded-md p-1.5 text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] hover:bg-[color:var(--muted)] relative"
        title={unread > 0 ? `${unread} new notifications` : 'Notifications'}
      >
        <BellIcon className="size-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-red-500 text-white text-[9px] font-medium flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-80 max-h-[420px] overflow-auto bg-[color:var(--background)] border border-[color:var(--border)] rounded-md shadow-lg z-50">
          <div className="flex items-center justify-between px-3 py-2 border-b border-[color:var(--border)]">
            <span className="text-xs font-medium">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markRead.mutate('all')}
                className="text-[10px] text-[color:var(--primary)] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          {/* WS-D-26 — browser push toggle. Hidden when the platform / server lacks support. */}
          {push.isSupported && push.state !== 'unsupported' && push.state !== 'not-configured' && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[color:var(--border)] text-[11px]">
              <div className="flex flex-col">
                <span className="font-medium">Browser push</span>
                <span className="text-[10px] text-[color:var(--muted-foreground)]">
                  {push.state === 'subscribed' && 'On — this device will get push alerts.'}
                  {push.state === 'idle' && 'Off — turn on to get alerts when the tab is closed.'}
                  {push.state === 'denied' && 'Blocked in browser settings.'}
                  {push.state === 'pending' && 'Updating…'}
                  {push.state === 'error' && (push.error ?? 'Could not subscribe.')}
                </span>
              </div>
              {push.state === 'subscribed' ? (
                <button
                  type="button"
                  onClick={() => void push.unsubscribe()}
                  className="text-[10px] text-[color:var(--primary)] hover:underline"
                >
                  Turn off
                </button>
              ) : push.state === 'idle' || push.state === 'error' ? (
                <button
                  type="button"
                  onClick={() => void push.subscribe()}
                  className="text-[10px] text-[color:var(--primary)] hover:underline"
                >
                  Turn on
                </button>
              ) : null}
            </div>
          )}
          {items.length === 0 ? (
            <p className="px-3 py-6 text-xs text-center text-[color:var(--muted-foreground)]">
              You're all caught up.
            </p>
          ) : (
            <ul>
              {items.map((n) => (
                <li
                  key={n.id}
                  className={`px-3 py-2 border-b border-[color:var(--border)] last:border-0 cursor-pointer hover:bg-[color:var(--muted)] ${
                    !n.readAt ? 'bg-[color:var(--muted)]/40' : ''
                  }`}
                  onClick={() => handleClick(n)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium leading-tight flex-1">
                      {n.title}
                      {!n.readAt && <span className="ml-1 inline-block size-1.5 rounded-full bg-[color:var(--primary)] align-middle" />}
                    </span>
                    <span className="text-[10px] text-[color:var(--muted-foreground)] shrink-0">{formatTime(n.createdAt)}</span>
                  </div>
                  {n.body && (
                    <p className="text-[11px] text-[color:var(--muted-foreground)] mt-0.5 line-clamp-2">{n.body}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h`;
  return d.toLocaleDateString();
}
