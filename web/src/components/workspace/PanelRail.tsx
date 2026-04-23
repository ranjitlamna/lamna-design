import { useMemo } from 'react';
import {
  AdjustmentsHorizontalIcon,
  ArchiveBoxIcon,
  ChatBubbleLeftEllipsisIcon,
  ClockIcon,
  CloudArrowUpIcon,
  CurrencyRupeeIcon,
  HomeIcon,
  PaintBrushIcon,
  PhotoIcon,
  QrCodeIcon,
  SparklesIcon,
  Squares2X2Icon,
  SwatchIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { useWorkspace, useWorkspaceStore, type PanelId } from '../../stores/workspace.store';
import { WIDE_PANEL_IDS } from './WidePanelDialog';

/**
 * The right-edge "panel rail" — a vertical icon strip that mirrors the
 * left-edge ToolRail. Clicking an icon makes that panel the *single*
 * visible panel in the right zone (Figma / Sketch / Photoshop pattern).
 * Clicking the active icon hides the panel entirely so the canvas stretches
 * full-width.
 *
 * This replaces the previous "stack of 11 collapsed cards" layout, which
 * was both crowded and forced every panel to render at once.
 */

interface RailItem {
  id: PanelId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  /** Optional shortcut hint for the tooltip. */
  shortcut?: string;
}

// Order matters — primary editing panels at the top, more occasional tools
// (sharing, pricing, integrations) lower down.
const PRIMARY: RailItem[] = [
  { id: 'inspector', label: 'Inspector', Icon: AdjustmentsHorizontalIcon, shortcut: 'I' },
  { id: 'catalog', label: 'Catalog', Icon: Squares2X2Icon, shortcut: 'C' },
  { id: 'rooms', label: 'Rooms', Icon: HomeIcon },
  { id: 'materials', label: 'Materials', Icon: SwatchIcon },
  { id: 'stylepacks', label: 'Stylepacks', Icon: SparklesIcon },
  { id: 'tracing', label: 'Tracing', Icon: PhotoIcon },
];

const SECONDARY: RailItem[] = [
  { id: 'cutlist', label: 'Cutlist', Icon: ArchiveBoxIcon },
  { id: 'render', label: 'Render', Icon: PaintBrushIcon },
  { id: 'hardware', label: 'Hardware', Icon: WrenchScrewdriverIcon },
  { id: 'quote', label: 'Quote', Icon: CurrencyRupeeIcon },
];

const COLLAB: RailItem[] = [
  { id: 'comments', label: 'Comments', Icon: ChatBubbleLeftEllipsisIcon },
  { id: 'history', label: 'History', Icon: ClockIcon },
  { id: 'lamnaplus', label: 'LamnaPlus', Icon: CloudArrowUpIcon },
  { id: 'share', label: 'Share', Icon: QrCodeIcon },
];

const ALL_RAIL_PANELS: PanelId[] = [...PRIMARY, ...SECONDARY, ...COLLAB].map((i) => i.id);

export function PanelRail() {
  const slots = useWorkspace((s) => s.layout.slots);
  const widePanel = useWorkspace((s) => s.widePanel);
  const setPanelVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const setPanelZone = useWorkspaceStore((s) => s.setPanelZone);
  const toggleWidePanel = useWorkspaceStore((s) => s.toggleWidePanel);
  const closeWidePanel = useWorkspaceStore((s) => s.closeWidePanel);

  // Derive the currently-active right-zone panel (if any) so the rail can
  // highlight it and the toggle works as "click again to hide".
  const activeDockId = useMemo<PanelId | null>(() => {
    for (const id of ALL_RAIL_PANELS) {
      const slot = slots[id];
      if (slot?.visible && slot.zone === 'right') return id;
    }
    return null;
  }, [slots]);

  const isActive = (id: PanelId): boolean =>
    WIDE_PANEL_IDS.has(id) ? widePanel === id : activeDockId === id;

  const open = (id: PanelId) => {
    // Wide panels open as a centered sheet so big tables / chip grids
    // never need horizontal scroll. We close any docked rail panel that
    // would otherwise sit half-hidden behind the dialog.
    if (WIDE_PANEL_IDS.has(id)) {
      toggleWidePanel(id);
      return;
    }
    // Opening a dock panel implicitly dismisses any open wide dialog so
    // focus / context don't get muddled.
    if (widePanel) closeWidePanel();
    if (activeDockId === id) {
      setPanelVisible(id, false);
      return;
    }
    for (const p of ALL_RAIL_PANELS) {
      if (p !== id && slots[p]?.visible && slots[p]?.zone === 'right') {
        setPanelVisible(p, false);
      }
    }
    setPanelZone(id, 'right');
    setPanelVisible(id, true);
  };

  return (
    <aside
      className="flex flex-col items-center py-2 px-1.5 gap-0.5 border-l border-[color:var(--border)] bg-[color:var(--ws-rail)]"
      style={{ width: 52 }}
      aria-label="Workspace panels"
      data-tour="panel-rail"
    >
      {PRIMARY.map((it) => (
        <RailButton key={it.id} item={it} active={isActive(it.id)} onClick={() => open(it.id)} />
      ))}
      <Divider />
      {SECONDARY.map((it) => (
        <RailButton key={it.id} item={it} active={isActive(it.id)} onClick={() => open(it.id)} />
      ))}
      <Divider />
      {COLLAB.map((it) => (
        <RailButton key={it.id} item={it} active={isActive(it.id)} onClick={() => open(it.id)} />
      ))}
    </aside>
  );
}

function Divider() {
  return <div className="my-1 h-px w-7 bg-[color:var(--border)]" />;
}

function RailButton({
  item,
  active,
  onClick,
}: {
  item: RailItem;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ws-tool-btn group relative"
      data-active={active}
      onClick={onClick}
      title={`${item.label}${item.shortcut ? ` (${item.shortcut})` : ''}`}
      aria-label={`Toggle ${item.label} panel`}
      aria-pressed={active}
    >
      <item.Icon className="size-5" />
      <span
        className="
          pointer-events-none absolute right-full mr-3 z-30
          rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap
          bg-[color:var(--card)] text-[color:var(--foreground)]
          border border-[color:var(--border)] shadow-md
          opacity-0 translate-x-1 transition-all duration-100
          group-hover:opacity-100 group-hover:translate-x-0
        "
      >
        {item.label}
        {item.shortcut && (
          <kbd className="ml-2 rounded bg-[color:var(--muted)] px-1 py-0.5 text-[10px]">
            {item.shortcut}
          </kbd>
        )}
      </span>
    </button>
  );
}

/** Exposed so other parts of the app (palette, keyboard shortcuts) can use
 *  the same single-active toggle behaviour. */
export const RAIL_PANEL_IDS = ALL_RAIL_PANELS;
