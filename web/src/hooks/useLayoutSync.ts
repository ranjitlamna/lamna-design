import { useEffect, useRef } from 'react';
import { designApi } from '../lib/api';
import { useWorkspaceStore } from '../stores/workspace.store';
import type { WorkspaceLayout } from '../stores/workspace.store';

/**
 * Hydrate the workspace layout from the server on mount, then push changes
 * back (debounced) any time the user moves a panel. We intentionally only
 * persist `layout` - tool/view preferences are local to the device.
 */
export function useLayoutSync() {
  const setLayout = useWorkspaceStore((s) => s.setLayout);
  const hydrated = useRef(false);
  const lastSent = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    designApi
      .get<{ layout: WorkspaceLayout | null }>('/me/layout')
      .then(({ data }) => {
        if (cancelled) return;
        if (data.layout) {
          setLayout(data.layout);
          lastSent.current = JSON.stringify(data.layout);
        }
        hydrated.current = true;
      })
      .catch(() => {
        // Best-effort - if the user is offline we just keep the local default.
        hydrated.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [setLayout]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useWorkspaceStore.subscribe((state, prev) => {
      if (!hydrated.current || state.presentMode || prev.presentMode) return;
      if (state.layout === prev.layout) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const serialized = JSON.stringify(state.layout);
        if (serialized === lastSent.current) return;
        lastSent.current = serialized;
        designApi
          .patch('/me/layout', { layout: state.layout })
          .catch(() => {
            // ignore - we'll retry on the next change
          });
      }, 800);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, []);
}
