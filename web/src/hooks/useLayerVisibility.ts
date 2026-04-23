import { useMemo } from 'react';
import { useDesignStore } from '../stores/design.store';
import {
  resolveLayerStates,
  isLayerVisible,
  isLayerLocked,
  type LayerStateMap,
} from '../lib/layerVisibility';

/**
 * Reactive resolver for the active design's layer states. Returns the
 * pre-computed state map plus convenience predicates so renderers can
 * cheaply check `visible(layerId)` per primitive.
 */
export function useLayerVisibility(): {
  states: LayerStateMap;
  visible: (layerId: string | undefined) => boolean;
  locked: (layerId: string | undefined) => boolean;
} {
  const layers = useDesignStore((s) => s.state.layers);
  const layerSets = useDesignStore((s) => s.state.layerSets);
  const activeId = useDesignStore((s) => s.state.activeLayerSetId);
  const states = useMemo(
    () => resolveLayerStates(layers, layerSets, activeId),
    [layers, layerSets, activeId]
  );
  return useMemo(
    () => ({
      states,
      visible: (id) => isLayerVisible(id, states),
      locked: (id) => isLayerLocked(id, states),
    }),
    [states]
  );
}
