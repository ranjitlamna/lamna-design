import { useCallback, useEffect, useRef } from 'react';
import { temporalStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';

/**
 * Pause zundo during a drag gesture; resume + commit once on release.
 * Mirrors ModuleTransformGizmo / SweepTransformGizmo behaviour.
 */
export function useTemporalDrag(opts: {
  onLive?: () => void;
  onCommit: () => void;
  onCancel?: () => void;
}) {
  const dragging = useRef(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    return () => {
      if (dragging.current) {
        temporalStore.getState().resume();
        useWorkspaceStore.getState().setGizmoDragging(false);
      }
    };
  }, []);

  const onDragStart = useCallback(() => {
    if (dragging.current) return;
    dragging.current = true;
    temporalStore.getState().pause();
    useWorkspaceStore.getState().setGizmoDragging(true);
  }, []);

  const onDragMove = useCallback(() => {
    if (!dragging.current) return;
    optsRef.current.onLive?.();
  }, []);

  const onDragEnd = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    temporalStore.getState().resume();
    useWorkspaceStore.getState().setGizmoDragging(false);
    optsRef.current.onCommit();
  }, []);

  const onDragCancel = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    temporalStore.getState().resume();
    useWorkspaceStore.getState().setGizmoDragging(false);
    optsRef.current.onCancel?.();
  }, []);

  return { onDragStart, onDragMove, onDragEnd, onDragCancel, isDragging: () => dragging.current };
}
