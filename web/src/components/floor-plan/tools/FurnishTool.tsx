import { create } from 'zustand';
import { Line, Rect, Group } from 'react-konva';
import { PlanText as Text } from '../PlanText';
import { useEffect, useState } from 'react';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import { buildDoorStyleMap, placeModule, placementWarningsField, type PlacementResult } from '../../../lib/modulePlacement';
import {
  applyCatalogModuleDefaults,
  applyKwPrefs,
  catalogDropModuleStyle,
  categoryForCatalogItem,
  getKwPrefs,
  placementDepthMm,
  placeCatalogDecor,
  catalogFurnitureOutline,
} from '@lamna/parametric';
import type { CatalogItem, Module, Space } from '@lamna/types';
import { dispatchOpenKwWizard } from '../../../lib/kwWizardPrompt';
import { catalogPlacementRefusal } from '../../../lib/catalogPlacement';
import { catalogueLightAt } from '../../../lib/placeCatalogLight';
import { toast } from 'sonner';
import type { ToolHandler } from './types';

/**
 * Lightweight pending-furnish state. The Catalog panel calls
 * `setPendingFurnish(item)` when the user clicks "Place" on a catalog card;
 * the user then clicks once on the canvas to drop it. ESC clears the queue.
 */
interface FurnishStore {
  pending: CatalogItem | null;
  setPending: (item: CatalogItem | null) => void;
}

export const useFurnishQueue = create<FurnishStore>((set) => ({
  pending: null,
  setPending: (item) => set({ pending: item }),
}));

let cursorWorld: { x: number; y: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Resolve the room the tool is placing into. Goes through the design store
 * directly so the placement helper sees the *latest* modules, not a stale
 * closure copy (important when the user click-spams to drop multiples).
 */
function resolveRoom(roomId: string): Space | null {
  const rooms = useDesignStore.getState().state.rooms;
  return rooms.find((r) => r.id === roomId) ?? null;
}

export const furnishTool: ToolHandler = {
  cursor: 'copy',
  onPointerDown: (world, ctx) => {
    const item = useFurnishQueue.getState().pending;
    if (!item) return;
    const refusal = catalogPlacementRefusal(item);
    if (refusal) {
      toast.error(refusal);
      useFurnishQueue.getState().setPending(null);
      return;
    }
    const room = resolveRoom(ctx.roomId);
    const p = ctx.snap(world);
    const ds0 = useDesignStore.getState();
    if (item.photometrics) {
      ctx.placeLight(ctx.roomId, catalogueLightAt(item.photometrics, p, room ?? undefined));
      return;
    }
    if (item.decorKind) {
      if (room) ctx.placeDecor(ctx.roomId, placeCatalogDecor(item, room, p, newId('decor')));
      return;
    }
    const cat0 = categoryForCatalogItem(item);
    const kw0 = cat0 ? getKwPrefs(ds0.state.kwPrefs, cat0) : undefined;
    // Run the placement solver before stamping the module — snaps to the
    // closest wall and slides past existing cabinets so we never overlap.
    const usePublishedCutlist =
      item.publishedCustomCutlist && item.publishedCustomCutlist.length > 0;
    const placeDepth = placementDepthMm(item);
    const placed: PlacementResult | { x: number; y: number } = room
      ? placeModule({
          desired: p,
          width: item.defaultWidth,
          depth: placeDepth,
          orientation: 0,
          room,
          gapMm: 0,
          autoRotateNearWall: true,
          candidateType: usePublishedCutlist ? 'custom' : item.type,
          candidateDoorStyle: kw0?.shutterStyle,
          moduleDoorStyles: buildDoorStyleMap(room),
        })
      : { x: p.x, y: p.y };
    const mod: Module = {
      id: newId('mod'),
      type: usePublishedCutlist ? 'custom' : item.type,
      x: placed.x,
      y: placed.y,
      width: item.defaultWidth,
      height: item.defaultHeight,
      depth: placeDepth,
      thick: item.defaultThick,
      shelves: item.defaultShelves,
      drawers: item.defaultDrawers,
      material: 'mdf-18',
      orientation: room && 'footprint' in placed ? (placed.suggestedOrientation ?? 0) : 0,
      ...(item.customModuleId ? { customModuleId: item.customModuleId } : {}),
      ...(item.customPanels ? { customPanels: item.customPanels } : {}),
      ...(usePublishedCutlist ? { customPanels: item.publishedCustomCutlist } : {}),
      ...(item.publishedCustomPanelsRaw && item.publishedCustomPanelsRaw.length > 0
        ? { customPanelsRaw: item.publishedCustomPanelsRaw }
        : {}),
      ...(item.id ? { catalogItemId: item.id } : {}),
      ...(room && 'footprint' in placed ? placementWarningsField(placed) : {}),
    };
    const ds = useDesignStore.getState();
    const cat = categoryForCatalogItem(item);
    const kw = cat ? getKwPrefs(ds.state.kwPrefs, cat) : undefined;
    const applied = applyKwPrefs(mod, kw);
    const placedMod = applyCatalogModuleDefaults(item, applied.module);
    ds.addModule(ctx.roomId, placedMod);
    const styleRow = catalogDropModuleStyle(item, placedMod.id, applied.style);
    if (styleRow) ds.setModuleStyle(ctx.roomId, styleRow);
    const catSlug = categoryForCatalogItem(item);
    if (catSlug === 'kitchen') {
      const after = resolveRoom(ctx.roomId);
      const kitchenMods =
        after?.modules.filter((m) => m.type === 'base' || m.type === 'wall' || m.type === 'corner').length ??
        0;
      if (kitchenMods === 1) dispatchOpenKwWizard({ reason: 'first-kitchen-module' });
    }
    // Keep the queue sticky — power-users want to drop multiples. ESC clears.
  },
  onPointerMove: (world, ctx) => {
    cursorWorld = ctx.snap(world);
    activeRoomId = ctx.roomId;
    emit();
  },
  renderOverlay: () => <FurnishGhost />,
};

let activeRoomId: string | null = null;

export function resetFurnishTool() {
  cursorWorld = null;
  activeRoomId = null;
  useFurnishQueue.getState().setPending(null);
  emit();
}

function FurnishGhost() {
  const [, force] = useState(0);
  const pending = useFurnishQueue((s) => s.pending);
  // Subscribe to the design store so the ghost re-runs the placement solver
  // when modules are added/removed under the cursor (otherwise the preview
  // would lie about where the next click will land).
  const revision = useDesignStore((s) => s.revision);
  useEffect(() => {
    const fn = () => force((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!pending || !cursorWorld) return null;

  const room = activeRoomId ? resolveRoom(activeRoomId) : null;
  if (pending.decorKind && room) {
    const pose = placeCatalogDecor(pending, room, cursorWorld, 'preview');
    const outline = catalogFurnitureOutline(pose);
    return <Group x={pose.position.x} y={pose.position.y} listening={false}>
      {outline.length ? <Line points={outline.flatMap(p => [p.x - pose.position.x, p.y - pose.position.y])}
        closed fill="rgba(245,158,11,0.16)" stroke="#92400e" strokeWidth={8} /> :
        <Rect rotation={-pose.orientation} offsetX={pending.defaultWidth / 2} offsetY={pending.defaultDepth / 2} width={pending.defaultWidth}
          height={pending.defaultDepth} fill="rgba(245,158,11,0.16)" stroke="#92400e" strokeWidth={8} />}
      <Text text={pose.z ? `${pending.name} · ${pose.z} mm above floor` : pending.name} fontSize={60} fill="#92400e" />
    </Group>;
  }
  const dsGhost = useDesignStore.getState();
  const catG = categoryForCatalogItem(pending);
  const kwG = catG ? getKwPrefs(dsGhost.state.kwPrefs, catG) : undefined;
  const ghostCutlist =
    pending.publishedCustomCutlist && pending.publishedCustomCutlist.length > 0;
  const ghostDepth = placementDepthMm(pending);
  const placement = room
    ? placeModule({
        desired: cursorWorld,
        width: pending.defaultWidth,
        depth: ghostDepth,
        orientation: 0,
        room,
        gapMm: 0,
        autoRotateNearWall: true,
        candidateType: ghostCutlist ? 'custom' : pending.type,
        candidateDoorStyle: kwG?.shutterStyle,
        moduleDoorStyles: buildDoorStyleMap(room),
      })
    : {
        x: cursorWorld.x,
        y: cursorWorld.y,
        footprint: { width: pending.defaultWidth, depth: ghostDepth },
        snappedTo: 'none' as const,
      };

  // Tag the ghost with what kind of snap is happening so the user knows
  // *why* the cabinet just jumped 400mm to the left.
  const snapLabel: Record<string, string> = {
    wall: 'snapped to wall',
    'wall+modules': 'snapped to wall · next to neighbour',
    modules: 'snapped next to neighbour',
    aabb: 'inside room',
    none: '',
  };
  const label = snapLabel[placement.snappedTo] ?? '';
  void revision; // re-render dependency

  return (
    <Group x={placement.x} y={placement.y} listening={false} opacity={0.6}>
      <Rect
        width={placement.footprint.width}
        height={placement.footprint.depth}
        fill="#fde68a"
        stroke="#f59e0b"
        strokeWidth={20}
        cornerRadius={20}
        dash={[60, 40]}
      />
      <Text
        x={20}
        y={20}
        text={`+ ${pending.name}`}
        fontSize={90}
        fill="#92400e"
      />
      {label && (
        <Text
          x={20}
          y={120}
          text={label}
          fontSize={60}
          fill="#7c2d12"
        />
      )}
    </Group>
  );
}
