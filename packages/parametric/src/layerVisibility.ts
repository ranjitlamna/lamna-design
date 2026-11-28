import { productionRoom } from './workscope.js';
import type { DesignState, Layer, LayerSet, Space } from '@lamna/types';

/**
 * Effective per-layer state after applying the active layer set's overrides
 * on top of each layer's own visibility/lock defaults.
 */
export interface ResolvedLayer {
  id: string;
  visible: boolean;
  locked: boolean;
  color: string;
  lineWidth: number;
  name: string;
}

export type LayerStateMap = Map<string, ResolvedLayer>;

export function resolveLayerStates(
  layers: Layer[] | undefined,
  layerSets: LayerSet[] | undefined,
  activeLayerSetId: string | undefined
): LayerStateMap {
  const map: LayerStateMap = new Map();
  if (!layers) return map;
  const set = activeLayerSetId
    ? layerSets?.find((s) => s.id === activeLayerSetId)
    : undefined;
  for (const l of layers) {
    const ov = set?.overrides?.[l.id];
    map.set(l.id, {
      id: l.id,
      name: l.name,
      color: l.color,
      lineWidth: l.lineWidth,
      visible: ov?.visible ?? l.visible,
      locked: ov?.locked ?? l.locked,
    });
  }
  return map;
}

/**
 * Returns true when a primitive tagged with `layerId` should be drawn.
 * Untagged primitives (no layerId) and unknown layer ids default to visible
 * so legacy designs render unchanged.
 */
export function isLayerVisible(
  layerId: string | undefined,
  states: LayerStateMap
): boolean {
  if (!layerId) return true;
  const s = states.get(layerId);
  if (!s) return true;
  return s.visible;
}

export function isLayerLocked(
  layerId: string | undefined,
  states: LayerStateMap
): boolean {
  if (!layerId) return false;
  const s = states.get(layerId);
  if (!s) return false;
  return s.locked;
}

export function drawingRoomsWithVisibleDrafts(rooms: Space[], state: DesignState): Space[] {
  const states = resolveLayerStates(state.layers, state.layerSets, state.activeLayerSetId);
  return rooms.map(productionRoom).map(room => {
    if (!room.drafts?.length && !room.leaders?.length) return room;
    const visible = (item: { hidden?: boolean; layerId?: string }) => !item.hidden && isLayerVisible(item.layerId, states);
    return { ...room, drafts: room.drafts?.filter(visible), leaders: room.leaders?.filter(visible) };
  });
}
