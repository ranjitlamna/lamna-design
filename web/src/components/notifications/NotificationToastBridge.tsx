import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useNotifications, type NotificationItem } from '../../hooks/useNotifications';

function isLockRequest(n: NotificationItem): boolean {
  if (n.kind === 'design.lock.request') return true;
  const m = n.meta as Record<string, unknown> | null | undefined;
  return Boolean(m && m.designLockRequest === true);
}

/**
 * Surfaces high-priority in-app notifications as toasts (bell remains source
 * of truth). Used for edit-lock release requests so the holder notices
 * without staring at the bell badge.
 */
export function NotificationToastBridge() {
  const { data } = useNotifications();
  const seen = useRef(new Set<string>());

  useEffect(() => {
    const items = data?.items;
    if (!items?.length) return;
    for (const n of items) {
      if (n.readAt || seen.current.has(n.id)) continue;
      if (!isLockRequest(n)) continue;
      seen.current.add(n.id);
      toast.info(n.title, { description: n.body ?? undefined, duration: 12_000 });
    }
  }, [data?.items]);

  return null;
}
