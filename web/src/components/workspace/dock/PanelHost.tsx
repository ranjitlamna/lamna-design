import { useState, useRef, useEffect, type ReactNode } from 'react';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  XMarkIcon,
  EllipsisHorizontalIcon,
} from '@heroicons/react/24/outline';
import {
  useWorkspace,
  useWorkspaceStore,
  WIDE_PANEL_IDS,
  type DockZone,
  type PanelId,
} from '../../../stores/workspace.store';
import { panelRegistry } from './PanelRegistry';

interface PanelHostProps {
  panelId: PanelId;
  /** Optional override — if provided, this body is rendered instead of the
   *  registry component. Useful when a panel is pulled out of the registry
   *  for the popout window. */
  children?: ReactNode;
  /** Hide collapse / popout / move buttons. */
  minimal?: boolean;
  /** A dedicated rail supplies the toggle and replaces the generic dock menu. */
  onDismiss?: () => void;
}

/**
 * The chrome around every dockable panel. Owns header (drag handle, title,
 * collapse, popout, move-zone menu, hide), and the scrolling body.
 *
 * Reads the dock slot from the workspace store so the same panel can be
 * collapsed/popped-out without prop-drilling.
 */
export function PanelHost({ panelId, children, minimal = false, onDismiss }: PanelHostProps) {
  const slot = useWorkspace((s) => s.layout.slots[panelId]);
  const setCollapsed = useWorkspaceStore((s) => s.setPanelCollapsed);
  const setVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const setZone = useWorkspaceStore((s) => s.setPanelZone);
  const descriptor = panelRegistry.get(panelId);

  const [menuOpen, setMenuOpen] = useState(false);
  const [popout, setPopout] = useState<Window | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [menuOpen]);

  // Cleanup popout when panel unmounts.
  useEffect(() => {
    return () => {
      if (popout && !popout.closed) popout.close();
    };
  }, [popout]);

  if (!descriptor) {
    return (
      <div className="ws-panel">
        <header className="ws-panel-header">
          <span>Unknown panel: {panelId}</span>
        </header>
      </div>
    );
  }

  const { title, icon: Icon } = descriptor;
  const collapsed = !onDismiss && slot?.collapsed;
  const Body = descriptor.Component;
  const inhabitedZones: DockZone[] = ['left', 'right', 'bottom', 'floating'];

  return (
    <div className="ws-panel" data-panel-id={panelId} data-tour={panelId}>
      <header className="ws-panel-header" data-panel-handle="true">
        <Icon className="size-3.5 opacity-70 shrink-0" />
        <span className="flex-1 truncate" title={title}>
          {title}
        </span>
        {onDismiss ? (
          <button type="button" aria-label={`Close ${title} tray`} onClick={onDismiss}
            className="rounded p-1 hover:bg-[color:var(--muted)]">
            <XMarkIcon className="size-4" />
          </button>
        ) : !minimal && (
          <div className="flex items-center gap-0.5 text-[color:var(--muted-foreground)]">
            <button
              type="button"
              onClick={() => setCollapsed(panelId, !collapsed)}
              title={collapsed ? 'Expand' : 'Collapse'}
              aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
              className="rounded p-1 hover:bg-[color:var(--muted)]"
            >
              {collapsed ? (
                <ChevronUpIcon className="size-3.5" />
              ) : (
                <ChevronDownIcon className="size-3.5" />
              )}
            </button>
            {WIDE_PANEL_IDS.has(panelId) && slot?.zone === 'right' && slot?.visible && (
              <button
                type="button"
                onClick={() => useWorkspaceStore.getState().setWidePanelPresentation(panelId, 'dialog')}
                title="Open as centered sheet"
                aria-label="Open as centered sheet"
                className="rounded p-1 hover:bg-[color:var(--muted)]"
              >
                <ArrowsPointingInIcon className="size-3.5" />
              </button>
            )}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                title="Move / pop out"
                aria-label="Panel actions"
                className="rounded p-1 hover:bg-[color:var(--muted)]"
              >
                <EllipsisHorizontalIcon className="size-3.5" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 z-40 min-w-[160px] rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] py-1 text-xs shadow-lg">
                  <p className="px-3 pt-1 pb-1 text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
                    Move to
                  </p>
                  {inhabitedZones.map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => {
                        setZone(panelId, z);
                        setMenuOpen(false);
                      }}
                      className={`block w-full text-left px-3 py-1.5 hover:bg-[color:var(--muted)] capitalize ${
                        slot?.zone === z ? 'text-[color:var(--primary)]' : ''
                      }`}
                    >
                      {z}
                      {slot?.zone === z ? ' (current)' : ''}
                    </button>
                  ))}
                  <div className="my-1 border-t border-[color:var(--border)]" />
                  <button
                    type="button"
                    onClick={() => {
                      const win = window.open(
                        '',
                        `lamna-panel-${panelId}`,
                        'width=420,height=600,resizable=yes'
                      );
                      if (win) {
                        win.document.title = `Lamna · ${title}`;
                        win.document.body.style.margin = '0';
                        // Mirror parent stylesheets so the popout matches the app theme.
                        Array.from(document.styleSheets).forEach((sheet) => {
                          try {
                            const href = sheet.href;
                            if (href) {
                              const link = win.document.createElement('link');
                              link.rel = 'stylesheet';
                              link.href = href;
                              win.document.head.appendChild(link);
                            }
                          } catch {
                            /* CORS-blocked sheet — skip. */
                          }
                        });
                        setPopout(win);
                        setVisible(panelId, false);
                      }
                      setMenuOpen(false);
                    }}
                    className="block w-full text-left px-3 py-1.5 hover:bg-[color:var(--muted)]"
                  >
                    <ArrowsPointingOutIcon className="inline size-3.5 mr-1.5 -mt-0.5" />
                    Pop out window
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setVisible(panelId, false)}
              title="Hide"
              aria-label="Hide panel"
              className="rounded p-1 hover:bg-[color:var(--muted)]"
            >
              <XMarkIcon className="size-3.5" />
            </button>
          </div>
        )}
      </header>
      {!collapsed && <div className="ws-panel-body">{children ?? <Body panelId={panelId} />}</div>}
    </div>
  );
}
