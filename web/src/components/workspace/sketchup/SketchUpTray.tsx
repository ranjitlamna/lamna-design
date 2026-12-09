import { Activity, useEffect, useRef, useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon, InformationCircleIcon, ArrowsPointingOutIcon, WrenchScrewdriverIcon, ListBulletIcon, SwatchIcon, TagIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace, useWorkspaceStore } from '../../../stores/workspace.store';
import { panelRegistry } from '../dock/PanelRegistry';
import { PanelBody } from '../dock/PanelRegistry';
import type { PanelId } from '../../../stores/workspace.store';
import {
  applyCameraBookmark,
  saveSceneOrToast,
  updateSceneFromCurrentView,
} from '../../../lib/previewCameraBookmark';
import type { SketchUpTraySection } from './SketchUpToolbar';
import { SuComponent } from './sketchupIcons';

import { ModuleInspector, type ModuleSection } from '../inspector/ModuleInspector';
import { resolveModuleInDesign } from '../../../lib/resolveModuleSelection';

const TRAY_TABS: { id: SketchUpTraySection; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'entity', label: 'Entity Info', Icon: InformationCircleIcon },
  { id: 'construction', label: 'Construction', Icon: SuComponent },
  { id: 'fronts', label: 'Fronts & Hardware', Icon: WrenchScrewdriverIcon },
  { id: 'materials', label: 'Materials', Icon: SwatchIcon },
  { id: 'geometry', label: 'Geometry & Position', Icon: ArrowsPointingOutIcon },
  { id: 'tags', label: 'Tags', Icon: TagIcon },
  { id: 'scenes', label: 'Scenes', Icon: PhotoIcon },
  { id: 'outliner', label: 'Outliner', Icon: ListBulletIcon },
  { id: 'components', label: 'Components', Icon: SuComponent },
];

const SECTION_PANEL: Record<SketchUpTraySection, PanelId> = {
  entity: 'inspector',
  construction: 'inspector',
  fronts: 'inspector',
  geometry: 'inspector',
  materials: 'materials',
  tags: 'layers',
  scenes: 'scenes',
  outliner: 'outliner',
  components: 'catalog',
};

export function SceneTabs() {
  const rooms = useDesignStore((s) => s.state.rooms);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const selectRoom = useDesignStore((s) => s.selectRoom);
  const select = useWorkspaceStore((s) => s.select);
  const bookmarks = useDesignStore((s) => s.state.cameraBookmarks) ?? [];
  const removeBookmark = useDesignStore((s) => s.removeCameraBookmark);
  const updateBookmark = useDesignStore((s) => s.updateCameraBookmark);
  const moveBookmark = useDesignStore((s) => s.moveCameraBookmark);
  const [menu, setMenu] = useState<{ id: string; x: number } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [menu]);

  const commitRename = () => {
    if (renaming && renaming.draft.trim()) {
      updateBookmark(renaming.id, { name: renaming.draft.trim().slice(0, 60) });
    }
    setRenaming(null);
  };

  return (
    <div
      ref={barRef}
      className="relative flex items-center gap-1 border-b border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 overflow-x-auto"
    >
      {rooms.length > 1 && <select
        aria-label="Active room"
        value={selectedRoomId ?? rooms[0].id}
        onChange={event => {
          selectRoom(event.target.value);
          select({ kind: 'room', id: event.target.value });
        }}
        className="ws-input max-w-48 shrink-0 text-xs"
      >
        {rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select>}
      {bookmarks.map(b =>
        renaming?.id === b.id ? (
          <input
            key={b.id}
            autoFocus
            value={renaming.draft}
            onChange={(e) => setRenaming({ id: b.id, draft: e.target.value })}
            onBlur={commitRename}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') setRenaming(null);
            }}
            className="w-28 shrink-0 rounded border border-[color:var(--primary)] bg-[color:var(--background)] px-2 py-0.5 text-[11px]"
            aria-label="Rename scene"
          />
        ) : (
          <button
            key={b.id}
            type="button"
            onClick={() => applyCameraBookmark(b)}
            onDoubleClick={() => setRenaming({ id: b.id, draft: b.name })}
            onContextMenu={(e) => {
              e.preventDefault();
              const rect = barRef.current?.getBoundingClientRect();
              setMenu({ id: b.id, x: e.clientX - (rect?.left ?? 0) });
            }}
            className="shrink-0 rounded border border-[color:var(--border)] px-2 py-0.5 text-[11px] hover:bg-[color:var(--muted)]"
            title={`Click: restore · Double-click: rename · Right-click: menu${b.renderCompareUrl ? ' · render overlay' : ''}`}
          >
            {b.renderCompareUrl ? '🎨 ' : ''}
            {b.name}
          </button>
        )
      )}
      <button
        type="button"
        onClick={() => saveSceneOrToast()}
        className="shrink-0 rounded border border-dashed border-[color:var(--border)] px-2 py-0.5 text-[11px] text-[color:var(--muted-foreground)]"
      >
        + Scene
      </button>
      {menu ? (
        <div
          className="absolute top-full z-50 mt-0.5 min-w-[170px] rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-1 text-[11px] shadow-lg"
          style={{ left: Math.max(4, menu.x - 60) }}
        >
          <SceneMenuItem
            label="Update from current view"
            onClick={() => {
              updateSceneFromCurrentView(menu.id);
              setMenu(null);
            }}
          />
          <SceneMenuItem
            label="Rename"
            onClick={() => {
              const b = bookmarks.find((x) => x.id === menu.id);
              if (b) setRenaming({ id: b.id, draft: b.name });
              setMenu(null);
            }}
          />
          <SceneMenuItem
            label="Move left"
            disabled={bookmarks.findIndex((x) => x.id === menu.id) === 0}
            onClick={() => moveBookmark(menu.id, -1)}
          />
          <SceneMenuItem
            label="Move right"
            disabled={bookmarks.findIndex((x) => x.id === menu.id) === bookmarks.length - 1}
            onClick={() => moveBookmark(menu.id, 1)}
          />
          <SceneMenuItem
            label="Delete"
            destructive
            onClick={() => {
              removeBookmark(menu.id);
              setMenu(null);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function SceneMenuItem({
  label,
  onClick,
  disabled,
  destructive,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`block w-full rounded px-2 py-1 text-left hover:bg-[color:var(--muted)] disabled:opacity-40 ${
        destructive ? 'text-red-600' : ''
      }`}
    >
      {label}
    </button>
  );
}

/** Expand in place so keyboard and visual order stay fixed. */
export function SketchUpTray() {
  const requested = useWorkspace(s => s.trayOpenSections[0]);
  const setSections = useWorkspaceStore(s => s.setTrayOpenSections);
  const trayWidth = useWorkspace(s => s.trayWidth);
  const trayCollapsed = useWorkspace(s => s.trayCollapsed);
  const selection = useWorkspace(s => s.selection);
  const multiple = useWorkspace(s => s.selectionMulti.length > 1);
  const cabinet = useDesignStore(s => {
    if (multiple || !['none', 'module', 'module-face', 'module-panel', 'module-door-leaf', 'wardrobe-internal'].includes(selection.kind)) return;
    return resolveModuleInDesign(s.state, selection.kind === 'module' ? selection.id : s.selectedModuleId)?.module;
  });
  const tabs = TRAY_TABS.filter(t => cabinet || !['construction', 'fronts', 'geometry'].includes(t.id));
  const summaries: Partial<Record<SketchUpTraySection, string>> = cabinet ? {
    entity: [cabinet.width, cabinet.height, cabinet.depth].join(' × ') + ' mm',
    construction: cabinet.shelves + (cabinet.shelves === 1 ? ' shelf' : ' shelves') + ' · ' + cabinet.drawers + (cabinet.drawers === 1 ? ' drawer' : ' drawers'),
    materials: cabinet.materialRule?.carcassCore || cabinet.material,
    fronts: cabinet.catalogAccessoryRefs?.find(ref => ref.hardwareSku)?.hardwareSku,
    geometry: 'X ' + cabinet.x + ' · Y ' + cabinet.y,
  } : {};
  const active = requested && !tabs.some(t => t.id === requested) ? 'entity' : requested;
  useEffect(() => {
    // A room or multi-selection has no cabinet-only controls.
    if (active !== requested && active) setSections([active]);
  }, [active, requested, setSections]);

  if (trayCollapsed) return null;

  return (
    <aside id="lamna-inspector-panel" className="lamna-inspector" aria-label="Inspector panel" style={{ '--lamna-tray-width': `${trayWidth}px` } as React.CSSProperties}>
      {tabs.map(({ id, label, Icon }) => {
        const isOpen = id === active;
        const panelId = SECTION_PANEL[id];
        const draftKey = panelId === 'inspector' || id === 'materials' ? cabinet?.id : undefined;
        if (!panelRegistry.get(panelId)) return null;
        const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon;
        const summary = summaries[id];
        return (
          <section key={id} className={isOpen ? 'flex min-h-36 flex-1 flex-col' : 'shrink-0'}>
            <button
              type="button"
              id={`inspector-heading-${id}`}
              data-testid={`sketchup-tray-${id}`}
              onClick={() => setSections(isOpen ? [] : [id])}
              className="lamna-section-heading"
              aria-expanded={isOpen}
              aria-controls={isOpen ? `inspector-body-${id}` : undefined}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="shrink-0">{label}</span>
              {!isOpen && summary && <span className="lamna-section-summary truncate text-[10px] font-normal text-[color:var(--muted-foreground)]" title={summary}>{summary}</span>}
              <Chevron className="ml-auto size-3.5 shrink-0" />
            </button>
            <SectionContent key={draftKey} open={isOpen} keepDraft={!!draftKey}>
              <div
                id={`inspector-body-${id}`}
                role="region"
                aria-labelledby={`inspector-heading-${id}`}
                className="design-tray-body min-h-0 flex-1 overflow-auto overscroll-contain"
              >
                {cabinet && panelId === 'inspector' ? <ModuleInspector section={id as ModuleSection} /> : <PanelBody id={panelId} />}
              </div>
            </SectionContent>
          </section>
        );
      })}
    </aside>
  );
}

/** Preserve an in-progress fitting or finish while checking cabinet dimensions. */
function SectionContent({ open, keepDraft, children }: { open: boolean; keepDraft: boolean; children: React.ReactNode }) {
  const [visited, setVisited] = useState(false);
  if (open && !visited) setVisited(true);
  if (!open && !(visited && keepDraft)) return null;
  return <Activity mode={open ? 'visible' : 'hidden'}>{children}</Activity>;
}
