import { useEffect } from 'react';
import { ArrowsPointingOutIcon, XMarkIcon } from '@heroicons/react/24/outline';
import {
  useWorkspace,
  useWorkspaceStore,
  resolveWidePanelPresentation,
  WIDE_PANEL_IDS as STORE_WIDE_PANEL_IDS,
} from '../../stores/workspace.store';
import { panelRegistry, PanelBody } from './dock/PanelRegistry';

/**
 * Centered modal-style host for "wide" panels. Used by data-dense panels
 * (Catalog, Cutlist, Quote, Materials, Hardware, Floors) that don't fit
 * comfortably in a 22%-wide right dock — the dock would force horizontal
 * scrolling on tables and cramped chip grids.
 *
 * The dialog is non-blocking: it sits above the canvas but the user can
 * still see the design behind it (so dropping a catalog item still feels
 * connected to the room). Clicking the backdrop, hitting Esc, or clicking
 * the rail icon a second time closes it.
 */
export function WidePanelDialog() {
  const dialogPanelId = useWorkspace((s) => {
    const w = s.widePanel;
    if (!w) return null;
    return resolveWidePanelPresentation(s.widePanelPresentation, w, s.activeStage) === 'dialog' ? w : null;
  });
  const close = useWorkspaceStore((s) => s.closeWidePanel);
  const setWidePanelPresentation = useWorkspaceStore((s) => s.setWidePanelPresentation);

  useEffect(() => {
    if (!dialogPanelId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogPanelId, close]);

  if (!dialogPanelId) return null;
  const id = dialogPanelId;
  const desc = panelRegistry.get(id);
  if (!desc) return null;
  const Icon = desc.icon;

  return (
    <div
      className="fixed inset-0 z-40 flex items-stretch justify-center pointer-events-none"
      aria-hidden={false}
    >
      {/* Soft backdrop — blocks pointer events for the dialog only, leaving
          the rails / topbar live so the user can switch panels in one click. */}
      <button
        type="button"
        onClick={close}
        aria-label="Close panel"
        className="absolute inset-0 bg-black/30 backdrop-blur-[1px] pointer-events-auto"
        // Carve out the left tool rail (52px), right panel rail (52px) and
        // the top ribbon (~44px) so the user can re-trigger another panel
        // without first dismissing this one.
        style={{ top: 44, left: 52, right: 52 }}
      />

      <div
        role="dialog"
        aria-modal="false"
        aria-label={desc.title}
        className="
          pointer-events-auto absolute
          bg-[color:var(--card)] text-[color:var(--foreground)]
          border border-[color:var(--border)] rounded-lg shadow-2xl
          flex flex-col overflow-hidden
        "
        style={{
          // Sized to comfortably show wide tables/grids without horizontal
          // scroll while still letting the user see the canvas underneath.
          top: 60,
          bottom: 28,
          left: 76,
          right: 76,
          maxWidth: 1280,
          margin: '0 auto',
        }}
      >
        <header className="flex items-center justify-between px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--muted)]/40">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Icon className="size-4 opacity-80" />
            <span>{desc.title}</span>
            {desc.description && (
              <span className="text-xs text-[color:var(--muted-foreground)] hidden sm:inline">
                · {desc.description}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setWidePanelPresentation(id, 'tray')}
              className="rounded p-1 text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]"
              aria-label="Dock to sidebar"
              title="Dock to sidebar"
            >
              <ArrowsPointingOutIcon className="size-4" />
            </button>
            <button
              type="button"
              onClick={close}
              className="rounded p-1 text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]"
              aria-label="Close"
              title="Close (Esc)"
            >
              <XMarkIcon className="size-4" />
            </button>
          </div>
        </header>
        <div className="flex-1 min-h-0 overflow-auto">
          <PanelBody id={id} />
        </div>
      </div>
    </div>
  );
}

/** Wide-capable panel ids — re-exported from `workspace.store.ts`. */
export const WIDE_PANEL_IDS = STORE_WIDE_PANEL_IDS;
