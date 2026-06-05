import { useEffect, useMemo, useRef, useState } from 'react';
import {
  useWorkspace,
  useWorkspaceStore,
  type PanelId,
  type WorkspaceStage,
} from '../../stores/workspace.store';
import { WIDE_PANEL_IDS } from './WidePanelDialog';
import {
  ALL_RAIL_PANEL_IDS,
  STAGE_PANEL_DEFAULT_TAB,
  categoryForPanelOnStage,
  panelCategoriesForStage,
  type PanelCategory,
  type PanelCategoryId,
  type RailItem,
} from './panelRailConfig';

/**
 * The right-edge "panel rail" — a vertical icon strip that mirrors the
 * left-edge ToolRail. Clicking an icon makes that panel the *single*
 * visible panel in the right zone (Figma / Sketch / Photoshop pattern).
 * Clicking the active icon hides the panel entirely so the canvas stretches
 * full-width.
 *
 * Stage-curated tabs (IV-D1): items and three columns come from
 * `panelRailConfig`; each stage remembers its last-selected tab in the workspace store.
 */

function pickTabForStage(
  stage: WorkspaceStage,
  categories: PanelCategory[],
  saved: Partial<Record<WorkspaceStage, PanelCategoryId>>
): PanelCategoryId {
  const validIds = new Set(categories.map((c) => c.id));
  const fromSaved = saved[stage];
  if (fromSaved && validIds.has(fromSaved)) return fromSaved;
  const def = STAGE_PANEL_DEFAULT_TAB[stage];
  if (validIds.has(def)) return def;
  return categories[0]!.id;
}

export function PanelRail() {
  const slots = useWorkspace((s) => s.layout.slots);
  const widePanel = useWorkspace((s) => s.widePanel);
  const activeStage = useWorkspace((s) => s.activeStage);
  const panelRailTabByStage = useWorkspace((s) => s.panelRailTabByStage);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const setPanelRailTabForStage = useWorkspaceStore((s) => s.setPanelRailTabForStage);

  const categories = useMemo(() => panelCategoriesForStage(activeStage), [activeStage]);
  const [category, setCategory] = useState<PanelCategoryId>(() =>
    pickTabForStage(
      activeStage,
      panelCategoriesForStage(activeStage),
      useWorkspaceStore.getState().panelRailTabByStage
    )
  );

  const prevStageRef = useRef(activeStage);
  const prevActivePanelIdRef = useRef<PanelId | null>(null);

  const activeDockId = useMemo<PanelId | null>(() => {
    for (const id of ALL_RAIL_PANEL_IDS) {
      const slot = slots[id];
      if (slot?.visible && slot.zone === 'right') return id;
    }
    return null;
  }, [slots]);

  const isActive = (id: PanelId): boolean => {
    if (!WIDE_PANEL_IDS.has(id)) return activeDockId === id;
    const s = useWorkspaceStore.getState();
    if (s.widePanel === id) return true;
    return activeDockId === id;
  };
  const activePanelId = widePanel ?? activeDockId;

  const activeCategory = useMemo(() => {
    const c = categories.find((x) => x.id === category);
    return c ?? categories[0]!;
  }, [categories, category]);

  useEffect(() => {
    const stageChanged = prevStageRef.current !== activeStage;
    const prevPanel = prevActivePanelIdRef.current;
    const panelChanged = prevPanel !== activePanelId;
    prevStageRef.current = activeStage;
    prevActivePanelIdRef.current = activePanelId;

    const cats = panelCategoriesForStage(activeStage);
    const validIds = new Set(cats.map((c) => c.id));

    if (panelChanged && activePanelId) {
      const tab = categoryForPanelOnStage(activePanelId, activeStage);
      if (tab && validIds.has(tab)) {
        setCategory(tab);
        setPanelRailTabForStage(activeStage, tab);
        return;
      }
    }

    if (stageChanged) {
      const next = pickTabForStage(activeStage, cats, panelRailTabByStage);
      setCategory(next);
    }
  }, [activeStage, activePanelId, panelRailTabByStage, setPanelRailTabForStage]);

  const selectTab = (id: PanelCategoryId) => {
    setCategory(id);
    setPanelRailTabForStage(activeStage, id);
  };

  const open = (id: PanelId) => openPanel(id);

  return (
    <aside
      className="flex flex-col items-center gap-1 border-l border-[color:var(--border)] bg-[color:var(--ws-rail)] px-1.5 py-2"
      style={{ width: 64 }}
      aria-label="Workspace panels"
      data-tour="panel-rail"
    >
      <div className="grid w-full grid-cols-1 gap-1" aria-label="Panel categories">
        {categories.map((c) => (
          <PanelCategoryButton key={c.id} category={c} active={category === c.id} onSelect={() => selectTab(c.id)} />
        ))}
      </div>
      <Divider />
      <div className="w-full px-0.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
        {activeCategory.shortLabel}
      </div>
      <div className="ws-scrollbar-none flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden pr-0.5">
        {activeCategory.items.map((it) => (
          <RailButton key={it.id} item={it} active={isActive(it.id)} onClick={() => open(it.id)} />
        ))}
      </div>
    </aside>
  );
}

function Divider() {
  return <div className="my-1 h-px w-9 bg-[color:var(--border)]" />;
}

function PanelCategoryButton({
  category,
  active,
  onSelect,
}: {
  category: PanelCategory;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`flex h-9 items-center justify-center gap-1 rounded-lg text-[10px] font-semibold transition ${
        active
          ? 'bg-[color:var(--ws-rail-active-bg)] text-[color:var(--ws-rail-active-fg)]'
          : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
      }`}
      onClick={onSelect}
      title={category.label}
      aria-label={`Show ${category.label}`}
      aria-pressed={active}
    >
      <category.Icon className="size-3.5" />
      {category.shortLabel}
    </button>
  );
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
export const RAIL_PANEL_IDS = ALL_RAIL_PANEL_IDS;
