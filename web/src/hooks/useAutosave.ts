import { useEffect, useRef } from 'react';
import { recoveryGap } from '@lamna/parametric';
import { toast } from 'sonner';
import { useDesignStore } from '../stores/design.store';
import { useUpdateDesign } from './useDesigns';
import { useDesignLock } from './useDesignLock';
import { applyWorkflowLockBlock } from '../lib/applyWorkflowLock';
import { commitActiveDrafts } from '../lib/commitDrafts';
import { clearLocalDraft, readLocalDraft, writeLocalDraft } from '../lib/localDesignDraft';

const AUTOSAVE_DELAY_MS = 6_000;

/**
 * Debounced autosave loop. Subscribes to the design store's revision counter
 * and PATCHes the design when it stabilises for {@link AUTOSAVE_DELAY_MS} ms.
 *
 * A response acknowledges only the client revision that was sent. Edits made
 * while that request is in flight stay dirty and are queued. Every dirty
 * revision is also written to a local draft so a tab close or crash can be
 * reopened.
 */
export function useAutosave(designId: string | null | undefined) {
  const { mutateAsync: updateDesign } = useUpdateDesign();
  const lockQ = useDesignLock(designId);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lockRef = useRef(lockQ.data);
  lockRef.current = lockQ.data;

  useEffect(() => {
    if (!designId) return;
    let mounted = true;
    let inFlight = false;
    let writtenAt: string | undefined;
    let warned = false;
    let ackWarned = false;
    const persistDraft = () => {
      const ds = useDesignStore.getState();
      if (ds.revision === ds.lastSavedRevision) {
        if (writtenAt && readLocalDraft(designId)?.savedAt === writtenAt) clearLocalDraft(designId);
        return;
      }
      writtenAt = new Date().toISOString();
      const persisted = writeLocalDraft({
        designId,
        serverRevision: ds.serverRevision,
        clientRevision: ds.revision,
        state: ds.state,
        savedAt: writtenAt,
      });
      if (!persisted) toast.warning('Browser storage is full or unavailable. Keep this tab open until the server confirms your save.', { id: 'draft-storage-full' });
    };
    const run = async () => {
      if (inFlight) {
        timer.current = setTimeout(() => void run(), AUTOSAVE_DELAY_MS);
        return;
      }
      commitActiveDrafts();
      const ds = useDesignStore.getState();
      if (ds.revision === ds.lastSavedRevision) return;
      const latestLock = lockRef.current;
      if (latestLock?.workflowLock) return;
      if (useDesignStore.getState().workflowLocked) return;
      if (latestLock?.lockedByUserId && !latestLock.isMine) return;
      const sentRevision = ds.revision;
      const sentState = ds.state;
      inFlight = true;
      try {
        const updated = await updateDesign({
          id: designId,
          state: sentState,
          expectedRevision: ds.serverRevision,
        });
        if (!mounted) return;
        useDesignStore.getState().markSaved(updated.currentRevision, sentRevision);
        warned = false;
      } catch (err) {
        if (!mounted) return;
        const status = (err as { response?: { status?: number } })?.response?.status;
        const gap = recoveryGap(useDesignStore.getState().lastSavedRevision, sentRevision);
        if (status === 423) {
          await applyWorkflowLockBlock(designId);
        } else if (status === 412 && !warned) {
          warned = true;
          toast.warning(`Autosave paused. ${gap.laterLocalEdits} local edit(s) stay on this computer. Refresh to resolve the conflict, then Save.`);
        } else if (!ackWarned && gap.laterLocalEdits > 0) {
          ackWarned = true;
          toast.warning(`Save was not acknowledged. ${gap.laterLocalEdits} local edit(s) stay on this computer.`);
        }
      } finally {
        inFlight = false;
        if (!mounted) return;
        persistDraft();
        const after = useDesignStore.getState();
        if (after.revision !== after.lastSavedRevision) {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => void run(), AUTOSAVE_DELAY_MS);
        }
      }
    };

    const unsubscribe = useDesignStore.subscribe((s, prev) => {
      if (s.revision === s.lastSavedRevision && prev.revision !== prev.lastSavedRevision) {
        persistDraft();
        return;
      }
      if (s.revision === prev.revision) return;
      if (s.revision === s.lastSavedRevision) return;
      const lock = lockRef.current;
      if (lock?.workflowLock) return;
      if (useDesignStore.getState().workflowLocked) return;
      if (lock?.lockedByUserId && !lock.isMine) return;
      persistDraft();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(), AUTOSAVE_DELAY_MS);
    });
    return () => {
      mounted = false;
      unsubscribe();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [designId, updateDesign]);
}
