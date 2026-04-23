import { LockClosedIcon, LockOpenIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useDesignLock, useRequestLockRelease } from '../../hooks/useDesignLock';

interface Props {
  designId: string | null | undefined;
  onTakeOver?: () => void;
}

/**
 * Small status pill showing whether *I* hold the edit lock or someone
 * else does. Sits in the top ribbon next to the design name. When held
 * by another user the pill becomes a "Take over" button.
 */
export function DesignLockBadge({ designId, onTakeOver }: Props) {
  const lockQ = useDesignLock(designId);
  const requestRelease = useRequestLockRelease();
  if (!designId || !lockQ.data) return null;
  const { isMine, lockedByUserId } = lockQ.data;

  if (isMine) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-700"
        title="You hold the edit lock — others see this design read-only."
      >
        <LockClosedIcon className="size-3" />
        Editing
      </span>
    );
  }

  if (lockedByUserId) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={onTakeOver}
          className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-800 hover:bg-amber-500/20"
          title={`Locked by ${lockedByUserId}. Take over when the lock is stale or if you are an admin.`}
        >
          <LockClosedIcon className="size-3" />
          Locked · take over
        </button>
        <button
          type="button"
          disabled={requestRelease.isPending}
          onClick={() => {
            requestRelease.mutate(
              { designId },
              {
                onSuccess: () => toast.success('We notified the editor (check their bell).'),
                onError: (err: unknown) => {
                  const ax = err as {
                    response?: { data?: { error?: { message?: string } | string }; status?: number };
                  };
                  const e = ax?.response?.data?.error;
                  const msg =
                    typeof e === 'object' && e && 'message' in e
                      ? e.message
                      : typeof e === 'string'
                        ? e
                        : 'Could not notify the editor';
                  toast.error(msg ?? 'Could not notify the editor');
                },
              }
            );
          }}
          className="inline-flex items-center rounded-full border border-[color:var(--border)] bg-[color:var(--muted)] px-2 py-0.5 text-[10px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] disabled:opacity-50"
          title="Send the lock holder an in-app notification to wrap up"
        >
          Ask to release
        </button>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-[color:var(--border)] bg-[color:var(--muted)] px-2 py-0.5 text-[10px] text-[color:var(--muted-foreground)]"
      title="No edit lock held — read-only."
    >
      <LockOpenIcon className="size-3" />
      Unlocked
    </span>
  );
}
