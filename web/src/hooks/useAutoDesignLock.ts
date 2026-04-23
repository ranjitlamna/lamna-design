import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { env } from '../env';
import {
  useAcquireDesignLock,
  useDesignLock,
  useReleaseDesignLock,
  useTakeoverDesignLock,
} from './useDesignLock';

/**
 * Acquires an edit-lock on the design when the workspace mounts and
 * releases it on unmount / tab close. Surfaces a toast when the lock is
 * already held by someone else so the second user knows to either ask
 * for a hand-off or open the design read-only.
 *
 * The hook is a no-op when `designId` is `null` (e.g. the design hasn't
 * been hydrated yet). Auto-acquire is also skipped when the lock query
 * reports `isMine` already — typical on a soft reload of the workspace.
 *
 * Server-side, the design.service `update()` returns 423 to non-holders,
 * so even if the toast is dismissed the user can't accidentally clobber
 * someone else's work.
 */
export function useAutoDesignLock(designId: string | null | undefined): {
  lockedByOther: boolean;
  takeOver: () => void;
} {
  const lockQ = useDesignLock(designId);
  const acquire = useAcquireDesignLock();
  const takeover = useTakeoverDesignLock();
  const release = useReleaseDesignLock();
  const acquired = useRef(false);

  // Acquire on mount / when the lock is free.
  useEffect(() => {
    if (!designId) return;
    if (lockQ.isLoading) return;
    const data = lockQ.data;
    if (!data) return;
    if (data.isMine) {
      acquired.current = true;
      return;
    }
    if (data.lockedByUserId) {
      toast.warning('This design is locked by another user. Edits will be rejected until released.', {
        id: `lock-${designId}`,
        duration: 8000,
      });
      return;
    }
    acquire
      .mutateAsync(designId)
      .then(() => {
        acquired.current = true;
      })
      .catch(() => {
        toast.error('Failed to acquire edit lock — opening read-only.', {
          id: `lock-${designId}`,
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, lockQ.data?.isMine, lockQ.data?.lockedByUserId, lockQ.isLoading]);

  // Keep `lockedAt` fresh on the server so "stale take-over" means "tab gone
  // quiet", not "five minutes since open". Re-POST every 2 min while we hold
  // the lock (idempotent refresh).
  useEffect(() => {
    if (!designId || !lockQ.data?.isMine) return;
    const t = setInterval(() => {
      void acquire.mutateAsync(designId).catch(() => undefined);
    }, 120_000);
    return () => clearInterval(t);
  }, [designId, lockQ.data?.isMine, acquire]);

  // Release on unmount.
  useEffect(() => {
    return () => {
      if (!designId) return;
      if (!acquired.current) return;
      void release.mutateAsync(designId).catch(() => undefined);
      acquired.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId]);

  // Best-effort release on tab close. `sendBeacon` keeps the call alive
  // past page-unload.
  useEffect(() => {
    if (!designId) return;
    const handler = () => {
      if (!acquired.current) return;
      try {
        const base = env.designApiUrl.replace(/\/$/, '');
        const url = `${base}/designs/${designId}/lock`;
        const blob = new Blob([JSON.stringify({ _method: 'DELETE' })], { type: 'application/json' });
        navigator.sendBeacon?.(url, blob);
      } catch {
        // ignore — the server will time the lock out eventually
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [designId]);

  const lockedByOther =
    !!lockQ.data?.lockedByUserId && !lockQ.data.isMine;

  const takeOver = () => {
    if (!designId) return;
    takeover
      .mutateAsync(designId)
      .then(() => {
        acquired.current = true;
        toast.success('Lock acquired — you are now the editor.');
      })
      .catch((err: unknown) => {
        const ax = err as { response?: { data?: { error?: string }; status?: number } };
        const msg =
          ax?.response?.status === 423
            ? ax.response.data?.error ?? 'Lock still active — wait for stale period or ask an admin'
            : ax instanceof Error
              ? ax.message
              : 'Take-over rejected';
        toast.error(msg);
      });
  };

  return { lockedByOther, takeOver };
}
