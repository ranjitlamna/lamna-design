import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useDesignStore } from '../stores/design.store';
import { useUpdateDesign } from './useDesigns';
import { useDesignLock } from './useDesignLock';
import { applyWorkflowLockBlock } from '../lib/applyWorkflowLock';
import { commitActiveDrafts } from '../lib/commitDrafts';

const AUTOSAVE_DELAY_MS = 6_000;

/**
 * Debounced autosave loop. Subscribes to the design store's revision counter
 * and PATCHes the design when it stabilises for {@link AUTOSAVE_DELAY_MS} ms.
 *
 * - Skips when the design hasn't changed since last save (`revision === lastSavedRevision`)
 * - Skips while another save is in-flight
 * - Skips when another user is the primary saver (D8 — Yjs is live; they persist REST)
 * - Surfaces 412 conflicts as a soft warning instead of toast spam — the
 *   manual Save button in the ribbon stays the recovery path.
 */
export function useAutosave(designId: string | null | undefined) {
  const update = useUpdateDesign();
  const lockQ = useDesignLock(designId);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  const warned = useRef(false);
  const lockRef = useRef(lockQ.data);
  lockRef.current = lockQ.data;

  useEffect(() => {
    if (!designId) return;
    const unsubscribe = useDesignStore.subscribe((s, prev) => {
      if (s.revision === prev.revision) return;
      if (s.revision === s.lastSavedRevision) return;
      const lock = lockRef.current;
      if (lock?.workflowLock) return;
      if (useDesignStore.getState().workflowLocked) return;
      if (lock?.lockedByUserId && !lock.isMine) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(async () => {
        if (inFlight.current) return;
        commitActiveDrafts();
        const ds = useDesignStore.getState();
        if (ds.revision === ds.lastSavedRevision) return;
        const latestLock = lockRef.current;
        if (latestLock?.workflowLock) return;
        if (useDesignStore.getState().workflowLocked) return;
        if (latestLock?.lockedByUserId && !latestLock.isMine) return;
        inFlight.current = true;
        try {
          const updated = await update.mutateAsync({
            id: designId,
            state: ds.state,
            expectedRevision: ds.serverRevision,
          });
          useDesignStore.getState().markSaved(updated.currentRevision);
          warned.current = false;
        } catch (err) {
           
          const status = (err as any)?.response?.status;
          if (status === 423) {
            await applyWorkflowLockBlock(designId);
          } else if (status === 412 && !warned.current) {
            warned.current = true;
            toast.warning('Autosave paused — refresh to resolve a conflict, then Save manually.');
          }
        } finally {
          inFlight.current = false;
        }
      }, AUTOSAVE_DELAY_MS);
    });
    return () => {
      unsubscribe();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [designId, update]);
}
