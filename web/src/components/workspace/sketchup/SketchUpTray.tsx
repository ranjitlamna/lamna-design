import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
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
import { TRAY_TABS, type SketchUpTraySection } from './SketchUpToolbar';

import { ModuleInspector, type ModuleSection } from '../inspector/ModuleInspector';
import { resolveModuleInDesign } from '../../../lib/resolveModuleSelection';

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
      {bookmarks.map((b, i) =>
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

/**
 * SketchUp-style "Default Tray": stacked collapsible sections (Entity Info,
 * Materials, Tags, Scenes, …) rather than tabs. Multiple sections can be
 * open at once, exactly like SketchUp's tray.
 */
export function SketchUpTray() {
  const trayOpenSections = useWorkspace((s) => s.trayOpenSections);
  const toggleTraySection = useWorkspaceStore((s) => s.toggleTraySection);
  const open = useMemo(
    () => new Set<SketchUpTraySection>(trayOpenSections as SketchUpTraySection[]),
    [trayOpenSections]
  );
  const trayWidth = useWorkspace((s) => s.trayWidth);
  const trayCollapsed = useWorkspace((s) => s.trayCollapsed);
  const toggleTrayCollapsed = useWorkspaceStore((s) => s.toggleTrayCollapsed);

  const selection = useWorkspace(s => s.selection);
  const multiple = useWorkspace(s => s.selectionMulti.length > 1);
  const cabinet = useDesignStore(s => {
    if (multiple || !['none', 'module', 'module-face', 'module-panel', 'module-door-leaf', 'wardrobe-internal'].includes(selection.kind)) return;
    return resolveModuleInDesign(s.state, selection.kind === 'module' ? selection.id : s.selectedModuleId)?.module;
  });
  const tabs = TRAY_TABS.filter(t => cabinet || !['construction', 'fronts', 'geometry'].includes(t.id));
  const summaries: Partial<Record<SketchUpTraySection, string>> = cabinet ? {
    entity: [cabinet.width, cabinet.height, cabinet.depth].join(' × ') + ' mm',
    construction: cabinet.shelves + ' shelves · ' + cabinet.drawers + ' drawers',
    materials: cabinet.materialRule?.carcassCore || cabinet.material,
    fronts: cabinet.catalogAccessoryRefs?.find(ref => ref.hardwareSku)?.hardwareSku,
    geometry: 'X ' + cabinet.x + ' · Y ' + cabinet.y + ' mm',
  } : {};
  const toggleSection = (id: SketchUpTraySection) => toggleTraySection(id);

  return (
    <aside
      className="relative flex flex-col border-l border-[color:var(--border)] bg-[color:var(--card)]"
      style={{ width: trayCollapsed ? 36 : trayWidth }}
    >
      <button
        type="button"
        onClick={toggleTrayCollapsed}
        className="absolute -left-3 top-1/2 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-full border border-[color:var(--border)] bg-[color:var(--card)] shadow-sm"
        title={trayCollapsed ? 'Expand tray' : 'Collapse tray'}
      >
        {trayCollapsed ? <ChevronLeftIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
      </button>
      {trayCollapsed ? (
        <div className="flex flex-col items-center gap-1 pt-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              title={t.label}
              onClick={() => {
                toggleTrayCollapsed();
                if (!open.has(t.id)) toggleTraySection(t.id);
              }}
              className="rounded p-1.5 text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]"
            >
              <t.Icon className="size-4" />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="border-b border-[color:var(--border)] px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
            Default Tray
          </div>
          {tabs.map((t) => {
            const isOpen = open.has(t.id);
            const panelId = SECTION_PANEL[t.id];
            const panel = panelRegistry.get(panelId);
            if (!panel) return null;
            return (
              <section key={t.id} className="border-b border-[color:var(--border)]">
                <button
                  type="button"
                  data-testid={`sketchup-tray-${t.id}`}
                  onClick={() => toggleSection(t.id)}
                  className="flex w-full items-center gap-1.5 bg-[color:var(--muted)]/60 px-2 py-1.5 text-left text-[11px] font-semibold hover:bg-[color:var(--muted)]"
                  aria-expanded={isOpen}
                >
                  {isOpen ? (
                    <ChevronDownIcon className="size-3 shrink-0" />
                  ) : (
                    <ChevronRightIcon className="size-3 shrink-0" />
                  )}
                  <t.Icon className="size-3.5 shrink-0 text-[color:var(--muted-foreground)]" />
                  {t.label}{!isOpen && summaries[t.id] && <span className="ml-auto truncate text-[10px] font-normal">{summaries[t.id]}</span>}
                </button>
                {isOpen ? (
                  <div className="design-tray-body max-h-[340px] overflow-y-auto bg-[color:var(--background)]">
                    {cabinet && panelId === 'inspector' ? <ModuleInspector key={cabinet.id} section={t.id as ModuleSection} /> : <PanelBody id={panelId} />}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </aside>
  );
}
