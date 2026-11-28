import { useCallback, useEffect, useRef } from 'react';
import { temporalStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';

/**
 * Let the first edit capture the pre-drag document. Subsequent moves belong
 * to the same undo step, even if the user saves before undoing it.
 */
export function useTemporalDrag(opts: {
  onLive?: () => void;
  onCommit: () => void;
  onCancel?: () => void;
}) {
  const dragging = useRef(false);
  const pausedHere = useRef(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    return () => {
      if (dragging.current) {
        if (pausedHere.current) temporalStore.getState().resume();
        useWorkspaceStore.getState().setGizmoDragging(false);
      }
    };
  }, []);

  const onDragStart = useCallback(() => {
    if (dragging.current) return;
    dragging.current = true;
    useWorkspaceStore.getState().setGizmoDragging(true);
  }, []);

  const onDragMove = useCallback(() => {
    if (!dragging.current) return;
    optsRef.current.onLive?.();
    if (temporalStore.getState().isTracking) {
      temporalStore.getState().pause();
      pausedHere.current = true;
    }
  }, []);

  const onDragEnd = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    if (pausedHere.current) temporalStore.getState().resume();
    pausedHere.current = false;
    useWorkspaceStore.getState().setGizmoDragging(false);
    optsRef.current.onCommit();
  }, []);

  const onDragCancel = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    if (pausedHere.current) temporalStore.getState().resume();
    pausedHere.current = false;
    useWorkspaceStore.getState().setGizmoDragging(false);
    optsRef.current.onCancel?.();
  }, []);

  return { onDragStart, onDragMove, onDragEnd, onDragCancel, isDragging: () => dragging.current };
}
