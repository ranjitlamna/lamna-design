import type { Building, DesignState, Floor, Sheet, SheetViewport, Space } from '@lamna/types';
import { newId } from './ids.js';

const PAPER_MM: Record<NonNullable<Sheet['paper']>, [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
  'ARCH-D': [914, 610],
  'ARCH-E': [1219, 914],
};

export interface WorkingDrawingGenOptions {
  /** Display name for title blocks. */
  designName: string;
  paper: Sheet['paper'];
  orientation: Sheet['orientation'];
  /** Plan / elevation / section scale denominator (e.g. 50 → 1:50). */
  planScale: number;
  /** Current design revision for the title block (optional). */
  currentRevision?: number;
}

export interface FloorRollout {
  buildingCode: string;
  floorCode: string;
  floorName: string;
  exportTag: string;
  rooms: Space[];
}

/**
 * Flattens buildings → floors → rooms (or legacy `rooms` / `floors` only).
 * `exportTag` groups sheets for per-floor ZIP packaging (T-W9c).
 */
export function collectFloorRollouts(state: DesignState): FloorRollout[] {
  const buildings = state.buildings?.length ? state.buildings : null;
  if (buildings) {
    const out: FloorRollout[] = [];
    buildings.forEach((b: Building, bi) => {
      const buildingCode = `B${bi + 1}`;
      b.floors.forEach((f: Floor, fi) => {
        const floorCode = `F${fi + 1}`;
        const rooms = roomsForBuildingFloor(state, b.id, f.id, f.rooms);
        out.push({
          buildingCode,
          floorCode,
          floorName: f.name,
          exportTag: `${buildingCode}-${floorCode}`,
          rooms,
        });
      });
    });
    return out;
  }

  const floors = state.floors?.length ? state.floors : null;
  if (floors) {
    return floors.map((f: Floor, fi) => ({
      buildingCode: 'B1',
      floorCode: `F${fi + 1}`,
      floorName: f.name,
      exportTag: `B1-F${fi + 1}`,
      rooms: f.id === state.activeFloorId ? state.rooms : f.rooms,
    }));
  }

  return [
    {
      buildingCode: 'B1',
      floorCode: 'F1',
      floorName: 'Ground',
      exportTag: 'B1-F1',
      rooms: state.rooms,
    },
  ];
}

function roomsForBuildingFloor(
  state: DesignState,
  buildingId: string,
  floorId: string,
  floorRooms: Space[]
): Space[] {
  if (state.activeBuildingId === buildingId && state.activeFloorId === floorId) {
    return state.rooms;
  }
  return floorRooms;
}

function pageViewportFrame(paper: Sheet['paper'], orientation: Sheet['orientation']) {
  const [w, h] = PAPER_MM[paper];
  const [pw, ph] = orientation === 'landscape' ? [w, h] : [h, w];
  const tbH = 16;
  const margin = 4;
  const vpX = margin + 1;
  const vpY = margin + 1;
  const vpW = pw - 2 * margin - 2;
  const vpH = ph - 2 * margin - 2 - tbH;
  return { pw, ph, vpX, vpY, vpW, vpH };
}

function sheetNumberPrefix(roll: FloorRollout): string {
  return `${roll.buildingCode}-${roll.floorCode}`;
}

/**
 * Auto-build a working drawing sheet set: plans → elevations → sections →
 * schedules, with Infurnia-style sheet ids (`B1-F2-A01`).
 */
export function buildWorkingDrawingSheets(
  state: DesignState,
  opts: WorkingDrawingGenOptions
): Sheet[] {
  const rollouts = collectFloorRollouts(state);
  const allRooms = rollouts.flatMap((r) => r.rooms);
  const uniqRooms = dedupeSpacesById(allRooms);
  const { paper, orientation, designName, planScale, currentRevision } = opts;
  const { vpX, vpY, vpW, vpH } = pageViewportFrame(paper, orientation);
  const revStamp =
    currentRevision !== undefined && currentRevision > 0 ? `r${currentRevision}` : undefined;
  const today = new Date().toISOString().slice(0, 10);

  const sheets: Sheet[] = [];
  let seq = 0;
  const nextNum = () => {
    seq += 1;
    return seq.toString().padStart(3, '0');
  };

  const baseTitle = (partial: Partial<NonNullable<Sheet['titleBlock']>>): NonNullable<Sheet['titleBlock']> => ({
    projectName: designName,
    date: today,
    revisionStamp: revStamp,
    ...partial,
  });

  const pushSheet = (
    roll: FloorRollout,
    name: string,
    viewports: SheetViewport[],
    scaleNote: string
  ) => {
    const n = nextNum();
    const sn = `${sheetNumberPrefix(roll)}-A${n}`;
    sheets.push({
      id: newId('sheet'),
      name,
      paper,
      orientation,
      exportTag: roll.exportTag,
      titleBlock: baseTitle({ sheetNumber: sn, scale: scaleNote }),
      viewports,
    });
  };

  // --- Plans (per room) ---
  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      if (room.walls.length === 0) continue;
      const vp: SheetViewport = {
        id: newId('vp'),
        kind: 'plan',
        sourceId: room.id,
        position: { x: vpX, y: vpY },
        width: vpW,
        height: vpH,
        scale: planScale,
        title: `Floor plan — ${room.name} — ${sheetNumberPrefix(roll)}`,
      };
      pushSheet(roll, `Plan — ${room.name}`, [vp], `1:${planScale}`);
    }
  }

  // --- Elevations (per wall) ---
  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      for (const wall of room.walls) {
        const vp: SheetViewport = {
          id: newId('vp'),
          kind: 'elevation',
          sourceId: room.id,
          wallId: wall.id,
          position: { x: vpX, y: vpY },
          width: vpW,
          height: vpH,
          scale: planScale,
          title: `Elevation — ${room.name} — wall`,
        };
        pushSheet(roll, `Elev — ${room.name} — ${wall.id.slice(0, 8)}`, [vp], `1:${planScale}`);
      }
    }
  }

  // --- Sections (per SectionPlane; one schematic sheet if none defined) ---
  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      const planes = room.sectionPlanes?.length ? room.sectionPlanes : [];
      const emitSection = (sectionPlaneId: string | undefined, label: string) => {
        const vp: SheetViewport = {
          id: newId('vp'),
          kind: 'section',
          sourceId: room.id,
          sectionPlaneId,
          position: { x: vpX, y: vpY },
          width: vpW,
          height: vpH,
          scale: planScale,
          title: `Section — ${room.name}${label ? ` — ${label}` : ''}`,
        };
        pushSheet(
          roll,
          `Section — ${room.name}${label ? ` — ${label}` : ''}`,
          [vp],
          `1:${planScale}`
        );
      };
      if (planes.length > 0) {
        for (const plane of planes) {
          emitSection(plane.id, plane.name ?? plane.label ?? '');
        }
      } else {
        emitSection(undefined, '');
      }
    }
  }

  // --- Schedules (aggregate all rooms once) ---
  const schedKinds: SheetViewport['scheduleKind'][] = [
    'door',
    'window',
    'light',
    'module',
    'filler',
    'worktop',
    'hardware',
    'appliance',
  ];
  const roll0 = rollouts[0] ?? {
    buildingCode: 'B1',
    floorCode: 'F1',
    floorName: 'Ground',
    exportTag: 'B1-F1',
    rooms: state.rooms,
  };
  for (const sk of schedKinds) {
    const vp: SheetViewport = {
      id: newId('vp'),
      kind: 'schedule',
      scheduleKind: sk,
      sourceId: uniqRooms[0]?.id,
      position: { x: vpX, y: vpY },
      width: vpW,
      height: vpH,
      scale: 1,
      title: `${sk} schedule (all floors)`,
    };
    pushSheet(roll0, `Schedule — ${sk}`, [vp], 'n.t.s.');
  }

  return sheets;
}

function dedupeSpacesById(rooms: Space[]): Space[] {
  const seen = new Set<string>();
  const out: Space[] = [];
  for (const r of rooms) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

/** All rooms across buildings/floors for PDF schedule + viewport lookup. */
export function collectAllUniqueRooms(state: DesignState): Space[] {
  return dedupeSpacesById(collectFloorRollouts(state).flatMap((r) => r.rooms));
}
