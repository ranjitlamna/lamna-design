import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DesignState } from '@lamna/types';
import { toast } from 'sonner';
import { CAMERA_BOOKMARK_MAP, CAMERA_ORDER_MAP, cameraBookmarkChanges, mergeCameraBookmarks, DELETED_ROOM_MAP, ROOM_FLOOR_MAP, STOCK_SELECTION_MAP, applyStockSelectionChanges, stockSelectionChanges } from '@lamna/types';
import { drawingUnitLabel, drawingUnitNumbers } from '@lamna/parametric';
import { useYjsCollab } from './useYjsCollab';
import { adoptActiveFloorRooms, receiveSharedEdits, useDesignStore } from '../stores/design.store';
import {
  getBuildingsMap,
  getFloorsMap,
  getRoomsMap,
  parseBuilding,
  parseFloor,
  roomsFromDoc,
  publishRoomEdits,
  publishBuildings,
  publishFloors,
  publishRooms,
  YJS_LOCAL_ORIGIN,
} from '../lib/yjsDesignSync';

/**
 * Bridges Y.Doc maps ↔ design store. Remote LWW per id (D8 rooms, F1 floors/buildings).
 * REST autosave remains source of truth. The server also merges these maps into JSON DesignVersion on a debounce.
 */
export function useYjsDesignBridge(designId: string | null, enabled = true) {
  const queryClient = useQueryClient();
  const { doc, hydrated } = useYjsCollab(designId, enabled && !!designId);
  const applying = useRef(false);
  const seeded = useRef(false);

  useEffect(() => {
    seeded.current = false;
  }, [designId]);

  useEffect(() => {
    if (!doc || !hydrated) return;
    const roomsMap = getRoomsMap(doc);
    const floorsMap = getFloorsMap(doc);
    const buildingsMap = getBuildingsMap(doc);
    const cameras = doc.getMap(CAMERA_BOOKMARK_MAP);
    const cameraOrder = doc.getMap(CAMERA_ORDER_MAP);
    const stockMap = doc.getMap(STOCK_SELECTION_MAP);

    const applyRemote = (notify = false) => receiveSharedEdits(() => {
      applying.current = true;
      try {
        const store = useDesignStore.getState();
        if (cameras.size || cameraOrder.size) store.applyCollabCameraBookmarks(mergeCameraBookmarks(store.state.cameraBookmarks ?? [], cameras, cameraOrder));
        if (stockMap.size) store.applyCollabStockSelections(applyStockSelectionChanges(store.state.stockSelections, stockMap));
        floorsMap.forEach((raw, id) => {
          const floor = parseFloor(raw);
          if (floor && floor.id === id) store.applyCollabFloor(floor);
        });
        for (const id of doc.getMap(DELETED_ROOM_MAP).keys()) store.removeRoom(id);
        for (const room of roomsFromDoc(doc)) {
          const selected = store.selectedModuleId;
          if (notify && selected && room.id === store.selectedRoomId) {
            const before = store.state.rooms.find(r => r.id === room.id)?.modules.find(m => m.id === selected);
            const after = room.modules.find(m => m.id === selected);
            if (before && after) {
              const changed = (['width', 'height', 'depth'] as const).filter(key => before[key] !== after[key]);
              if (changed.length) {
                const unit = drawingUnitLabel(drawingUnitNumbers(room).get(selected)!);
                const dimensions = changed.map(key => `${key} ${before[key]} → ${after[key]} mm`).join(', ');
                toast.info(`${unit} conflict. The shared value replaced this session: ${dimensions}`, { id: 'shared-dimensions-' + selected, duration: 12000 });
              }
            }
          }
          store.applyCollabRoom(room, doc.getMap<string>(ROOM_FLOOR_MAP).get(room.id));
        }
        buildingsMap.forEach((raw, id) => {
          const building = parseBuilding(raw);
          if (building && building.id === id) store.applyCollabBuilding(building);
        });
      } finally {
        applying.current = false;
      }
    });

    const publishChanges = (state: DesignState, prior: DesignState) => {
      const sameFloor = state.activeFloorId === prior.activeFloorId && state.activeBuildingId === prior.activeBuildingId;
      publishRoomEdits(doc, state.rooms, prior.rooms, sameFloor, state.activeFloorId);
      if (state.stockSelections !== prior.stockSelections) {
        const edits = stockSelectionChanges(prior.stockSelections, state.stockSelections);
        if (edits.size) doc.transact(() => edits.forEach((value, key) => stockMap.set(key, value)), YJS_LOCAL_ORIGIN);
      }
      if (state.cameraBookmarks !== prior.cameraBookmarks) {
        const { records, order } = cameraBookmarkChanges(prior.cameraBookmarks, state.cameraBookmarks);
        doc.transact(() => {
          records.forEach((camera, id) => cameras.set(id, camera));
          order.forEach((index, id) => cameraOrder.set(id, index));
        }, YJS_LOCAL_ORIGIN);
      }
    };

    if (!seeded.current) {
      seeded.current = true;
      const store = useDesignStore.getState();
      const state = store.state;
      // A draft can be restored before the socket's first snapshot arrives.
      // Replay its local delta before accepting the peer snapshot.
      const base = queryClient.getQueryData<{ state: DesignState; currentRevision: number }>(['design', designId]);
      if (store.revision > store.lastSavedRevision && base?.currentRevision === store.serverRevision) {
        const prior = adoptActiveFloorRooms(base.state);
        publishChanges(state, prior);
        const changed = <T extends { id: string }>(after: T[] = [], before: T[] = []) =>
          after.filter(item => JSON.stringify(item) !== JSON.stringify(before.find(old => old.id === item.id)));
        publishFloors(doc, changed(state.floors, prior.floors), YJS_LOCAL_ORIGIN);
        publishBuildings(doc, changed(state.buildings, prior.buildings), YJS_LOCAL_ORIGIN);
      }
      if (roomsMap.size === 0) {
        publishRooms(doc, state.rooms, YJS_LOCAL_ORIGIN);
      }
      if (floorsMap.size === 0 && state.floors?.length) {
        publishFloors(doc, state.floors, YJS_LOCAL_ORIGIN);
      }
      if (buildingsMap.size === 0 && state.buildings?.length) {
        publishBuildings(doc, state.buildings, YJS_LOCAL_ORIGIN);
      }
      if (roomsMap.size > 0 || floorsMap.size > 0 || buildingsMap.size > 0 || stockMap.size > 0 || cameras.size || cameraOrder.size) {
        applyRemote();
      }
    }

    const onUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin === YJS_LOCAL_ORIGIN) return;
      if (applying.current) return;
      applyRemote(true);
    };
    doc.on('update', onUpdate);

    let syncedState = useDesignStore.getState().state;
    const unsub = useDesignStore.subscribe((s, prev) => {
      if (applying.current) { syncedState = s.state; return; }
      if (s.revision === prev.revision) return;
      // History restores the document first, then advances its revision.
      publishChanges(s.state, syncedState);
      syncedState = s.state;
      if (s.state.floors?.length) publishFloors(doc, s.state.floors, YJS_LOCAL_ORIGIN);
      if (s.state.buildings?.length) publishBuildings(doc, s.state.buildings, YJS_LOCAL_ORIGIN);
    });

    return () => {
      doc.off('update', onUpdate);
      unsub();
    };
  }, [doc, hydrated, designId, queryClient]);

  return { ready: hydrated };
}
