import { toast } from 'sonner';
import { LockClosedIcon } from '@heroicons/react/24/outline';
import { useAuthStore } from '../../stores/auth.store';
import { useDesignStore } from '../../stores/design.store';
import {
  useClearWorkflowLock,
  useDesignLock,
  useSetWorkflowLock,
  type WorkflowLockReason,
} from '../../hooks/useDesignLock';

function errorMessage(err: unknown, fallback: string): string {
  const ax = err as { response?: { data?: { error?: { message?: string } | string } } };
  const body = ax.response?.data?.error;
  if (typeof body === 'string') return body;
  if (body && typeof body === 'object' && body.message) return body.message;
  return fallback;
}

/**
 * Review/print freeze. Separate from {@link DesignLockBadge}, which only
 * shows who the advisory primary saver is.
 */
export function WorkflowLockButton({ designId }: { designId: string }) {
  const lockQ = useDesignLock(designId);
  const setLock = useSetWorkflowLock();
  const clearLock = useClearWorkflowLock();
  const isAdmin = useAuthStore((s) => s.hasRole('admin'));
  const workflowLock = lockQ.data?.workflowLock ?? null;
  const canUnlock = Boolean(lockQ.data?.workflowLockIsMine || isAdmin);
  const pending = setLock.isPending || clearLock.isPending;

  const lock = (reason: WorkflowLockReason) => {
    const ds = useDesignStore.getState();
    if (ds.revision !== ds.lastSavedRevision) {
      toast.error('Save the design before locking it.');
      return;
    }
    setLock.mutate(
      { designId, reason },
      { onError: (err) => toast.error(errorMessage(err, 'Could not lock the file')) }
    );
  };

  if (workflowLock) {
    const label = workflowLock === 'print' ? 'Print lock' : 'Review lock';
    return (
      <span className="inline-flex items-center gap-1">
        <span
          className="inline-flex items-center gap-1 rounded-full border border-sky-600/40 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-800"
          title={
            lockQ.data?.workflowLockedByUserId
              ? `Locked by ${lockQ.data.workflowLockedByUserId}`
              : label
          }
        >
          <LockClosedIcon className="size-3" />
          {label}
        </span>
        {canUnlock ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              clearLock.mutate(designId, {
                onError: (err) => toast.error(errorMessage(err, 'Could not unlock the file')),
              })
            }
            className="inline-flex items-center rounded-full border border-[color:var(--border)] bg-[color:var(--muted)] px-2 py-0.5 text-[10px] text-[color:var(--foreground)] hover:bg-[color:var(--muted)] disabled:opacity-50"
            title="Allow edits again"
          >
            Unlock
          </button>
        ) : null}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => lock('review')}
        className="inline-flex items-center rounded-full border border-[color:var(--border)] bg-[color:var(--muted)] px-2 py-0.5 text-[10px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] disabled:opacity-50"
        title="Freeze the file while it is being reviewed"
      >
        Lock for review
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => lock('print')}
        className="inline-flex items-center rounded-full border border-[color:var(--border)] bg-[color:var(--muted)] px-2 py-0.5 text-[10px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] disabled:opacity-50"
        title="Freeze the file while sheets are printed"
      >
        Lock for print
      </button>
    </span>
  );
}
