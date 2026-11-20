import { useEffect, useMemo, useRef, useState } from 'react';
import { BellIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import { useNavigate } from 'react-router-dom';
import { useMarkNotificationsRead, useNotifications, type NotificationItem } from '../../hooks/useNotifications';
import { useWebPush } from '../../hooks/useWebPush';

function noticeKindLabel(kind: string): string {
  if (kind.startsWith('render.')) return 'Renders';
  if (kind.includes('lock')) return 'Design locks';
  if (kind.includes('quote')) return 'Quotes';
  if (kind === 'design.handoff') return 'Production handoff';
  // Phase 0.6 — factory events pushed from LamnaPlus.
  if (kind === 'plus.jobwork.status') return 'Factory · jobworks';
  if (kind === 'plus.label.scan') return 'Factory · scans';
  if (kind === 'plus.stock.change') return 'Factory · stock';
  if (kind === 'factory.comment') return 'Factory · panel notes';
  if (kind.includes('wo') || kind.toLowerCase().includes('work-order')) return 'Production';
  return kind.replace(/\./g, ' ');
}

/**
 * T-W12a — polled bell + flyout: unread grouped by `kind`, mark-all / per-row
 * mark read, row opens `href` when present.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { data } = useNotifications({ limit: 60 });
  const markRead = useMarkNotificationsRead();
  const push = useWebPush();
  const unread = data?.unread ?? 0;
  const feedItems = data?.items;

  const { unreadByKind, readItems } = useMemo(() => {
    const items = feedItems ?? [];
    const unreadList = items.filter((n) => !n.readAt);
    const readList = items.filter((n) => n.readAt);
    const map = new Map<string, NotificationItem[]>();
    for (const n of unreadList) {
      const k = n.kind || 'other';
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(n);
    }
    const unreadByKind = Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    return { unreadByKind, readItems: readList };
  }, [feedItems]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const onRowOpen = (n: NotificationItem) => {
    if (!n.readAt) markRead.mutate([n.id]);
    if (n.href) {
      setOpen(false);
      navigate(n.href);
    }
  };

  const onMarkReadOnly = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    markRead.mutate([id]);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-testid="notification-bell"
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
        <div
          data-testid="notification-panel"
          className="absolute right-0 mt-1 w-80 max-h-[420px] overflow-auto bg-[color:var(--background)] border border-[color:var(--border)] rounded-md shadow-lg z-50"
        >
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
          {(feedItems ?? []).length === 0 ? (
            <p className="px-3 py-6 text-xs text-center text-[color:var(--muted-foreground)]">
              You&apos;re all caught up.
            </p>
          ) : (
            <div className="pb-2">
              {unreadByKind.map(([kind, rows]) => (
                <div key={kind} className="border-b border-[color:var(--border)] last:border-0">
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
                    {noticeKindLabel(kind)}
                  </div>
                  <ul>
                    {rows.map((n) => (
                      <NotificationRow
                        key={n.id}
                        n={n}
                        onOpen={() => onRowOpen(n)}
                        onMarkRead={(e) => onMarkReadOnly(e, n.id)}
                      />
                    ))}
                  </ul>
                </div>
              ))}
              {readItems.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
                    Read
                  </div>
                  <ul>
                    {readItems.map((n) => (
                      <NotificationRow key={n.id} n={n} onOpen={() => onRowOpen(n)} onMarkRead={undefined} />
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NotificationRow({
  n,
  onOpen,
  onMarkRead,
}: {
  n: NotificationItem;
  onOpen: () => void;
  onMarkRead: ((e: React.MouseEvent) => void) | undefined;
}) {
  return (
    <li
      className={`border-b border-[color:var(--border)] last:border-0 ${
        !n.readAt ? 'bg-[color:var(--muted)]/40' : ''
      }`}
    >
      <div className="flex items-stretch gap-0.5">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 px-3 py-2 text-left hover:bg-[color:var(--muted)] cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium leading-tight flex-1">
              {n.title}
              {!n.readAt && (
                <span className="ml-1 inline-block size-1.5 rounded-full bg-[color:var(--primary)] align-middle" />
              )}
            </span>
            <span className="text-[10px] text-[color:var(--muted-foreground)] shrink-0">{formatTime(n.createdAt)}</span>
          </div>
          {n.body && (
            <p className="text-[11px] text-[color:var(--muted-foreground)] mt-0.5 line-clamp-2">{n.body}</p>
          )}
        </button>
        {!n.readAt && onMarkRead && (
          <button
            type="button"
            title="Mark read"
            onClick={onMarkRead}
            className="shrink-0 px-2 text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] hover:bg-[color:var(--muted)]"
          >
            <CheckCircleIcon className="size-4" />
          </button>
        )}
      </div>
    </li>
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
