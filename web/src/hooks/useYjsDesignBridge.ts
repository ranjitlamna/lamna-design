import { useEffect, useRef } from 'react';
import { useYjsCollab } from './useYjsCollab';
import { useDesignStore } from '../stores/design.store';
import {
  getBuildingsMap,
  getFloorsMap,
  getRoomsMap,
  parseBuilding,
  parseFloor,
  parseRoom,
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

    const applyRemote = () => {
      applying.current = true;
      try {
        const store = useDesignStore.getState();
        roomsMap.forEach((raw, id) => {
          const room = parseRoom(raw);
          if (room && room.id === id) store.applyCollabRoom(room);
        });
        floorsMap.forEach((raw, id) => {
          const floor = parseFloor(raw);
          if (floor && floor.id === id) store.applyCollabFloor(floor);
        });
        buildingsMap.forEach((raw, id) => {
          const building = parseBuilding(raw);
          if (building && building.id === id) store.applyCollabBuilding(building);
        });
      } finally {
        applying.current = false;
      }
    };

    if (!seeded.current) {
      seeded.current = true;
      const state = useDesignStore.getState().state;
      if (roomsMap.size === 0) {
        publishRooms(doc, state.rooms, YJS_LOCAL_ORIGIN);
      }
      if (floorsMap.size === 0 && state.floors?.length) {
        publishFloors(doc, state.floors, YJS_LOCAL_ORIGIN);
      }
      if (buildingsMap.size === 0 && state.buildings?.length) {
        publishBuildings(doc, state.buildings, YJS_LOCAL_ORIGIN);
      }
      if (roomsMap.size > 0 || floorsMap.size > 0 || buildingsMap.size > 0) {
        applyRemote();
      }
    }

    const onUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin === YJS_LOCAL_ORIGIN) return;
      if (applying.current) return;
      applyRemote();
    };
    doc.on('update', onUpdate);

    const unsub = useDesignStore.subscribe((s, prev) => {
      if (applying.current) return;
      if (s.revision === prev.revision) return;
      publishRooms(doc, s.state.rooms, YJS_LOCAL_ORIGIN);
      if (s.state.floors?.length) publishFloors(doc, s.state.floors, YJS_LOCAL_ORIGIN);
      if (s.state.buildings?.length) publishBuildings(doc, s.state.buildings, YJS_LOCAL_ORIGIN);
    });

    return () => {
      doc.off('update', onUpdate);
      unsub();
    };
  }, [doc, hydrated]);

  return { ready: hydrated };
}
