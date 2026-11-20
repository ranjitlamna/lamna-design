import type { Building, DesignState, Floor, Sheet, SheetIndexRow, SheetViewport, Space } from '@lamna/types';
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
  /** Title block extras (client, author, project code). */
  clientName?: string;
  drawnBy?: string;
  projectCode?: string;
  /** Fixed ISO date for tests / benchmark reproducibility. */
  fixedDate?: string;
}

export interface WorkingDrawingSheetSummary {
  count: number;
  names: string[];
  sheetNumbers: string[];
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
  const { paper, orientation, designName, planScale, currentRevision, clientName, drawnBy, projectCode, fixedDate } =
    opts;
  const { vpX, vpY, vpW, vpH } = pageViewportFrame(paper, orientation);
  const revStamp =
    currentRevision !== undefined && currentRevision > 0 ? `r${currentRevision}` : undefined;
  const today = fixedDate ?? new Date().toISOString().slice(0, 10);

  const baseTitle = (partial: Partial<NonNullable<Sheet['titleBlock']>>): NonNullable<Sheet['titleBlock']> => ({
    projectName: designName,
    projectCode,
    clientName,
    drawnBy,
    date: today,
    revisionStamp: revStamp,
    ...partial,
  });

  const drawingSheets: Sheet[] = [];
  let seq = 0;
  const nextNum = () => {
    seq += 1;
    return seq.toString().padStart(3, '0');
  };

  const pushSheet = (
    roll: FloorRollout,
    name: string,
    viewports: SheetViewport[],
    scaleNote: string
  ) => {
    const n = nextNum();
    const sn = `${sheetNumberPrefix(roll)}-A${n}`;
    drawingSheets.push({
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

  // --- Elevations (2×2 grid per room — up to 4 walls per sheet) ---
  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      const walls = room.walls;
      if (walls.length === 0) continue;
      for (let i = 0; i < walls.length; i += 4) {
        const batch = walls.slice(i, i + 4);
        const halfW = vpW / 2 - 2;
        const halfH = vpH / 2 - 2;
        const vps: SheetViewport[] = batch.map((wall, j) => {
          const col = j % 2;
          const row = Math.floor(j / 2);
          return {
            id: newId('vp'),
            kind: 'elevation',
            sourceId: room.id,
            wallId: wall.id,
            position: { x: vpX + col * (halfW + 4), y: vpY + row * (halfH + 4) },
            width: halfW,
            height: halfH,
            scale: planScale,
            title: `Elevation — ${room.name} — wall ${i + j + 1}`,
          };
        });
        pushSheet(
          roll,
          `Elev — ${room.name} (${i + 1}–${i + batch.length})`,
          vps,
          `1:${planScale}`
        );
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
    'boq',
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

  return prependCoverAndIndex(drawingSheets, roll0, { paper, orientation, exportTag: roll0.exportTag }, baseTitle);
}

/** Cover + index pages prepended to auto-generated drawing sheets (T5.2). */
function prependCoverAndIndex(
  drawingSheets: Sheet[],
  roll: FloorRollout,
  page: Pick<Sheet, 'paper' | 'orientation' | 'exportTag'>,
  baseTitle: (partial: Partial<NonNullable<Sheet['titleBlock']>>) => NonNullable<Sheet['titleBlock']>
): Sheet[] {
  const prefix = sheetNumberPrefix(roll);
  const coverNumber = `${prefix}-G001`;
  const indexNumber = `${prefix}-G002`;

  const coverSheet: Sheet = {
    id: newId('sheet'),
    name: 'Cover',
    sheetKind: 'cover',
    paper: page.paper,
    orientation: page.orientation,
    exportTag: page.exportTag,
    titleBlock: baseTitle({ sheetNumber: coverNumber, scale: 'as noted' }),
    viewports: [],
  };

  const indexRows: SheetIndexRow[] = [
    { sheetNumber: coverNumber, title: 'Cover sheet' },
    { sheetNumber: indexNumber, title: 'Sheet index' },
    ...drawingSheets.map((s) => ({
      sheetNumber: s.titleBlock?.sheetNumber ?? s.name,
      title: s.name,
    })),
  ];

  const indexSheet: Sheet = {
    id: newId('sheet'),
    name: 'Sheet index',
    sheetKind: 'index',
    paper: page.paper,
    orientation: page.orientation,
    exportTag: page.exportTag,
    titleBlock: baseTitle({ sheetNumber: indexNumber, scale: '—' }),
    indexRows,
    viewports: [],
  };

  return [coverSheet, indexSheet, ...drawingSheets];
}

/**
 * LayOut benchmark subset: kitchen plan + 4 elevations + module schedule (T5.1).
 * Uses A3 landscape by default for side-by-side LayOut comparison.
 */
export function buildLayoutBenchmarkSheets(
  state: DesignState,
  opts: WorkingDrawingGenOptions
): Sheet[] {
  const rollouts = collectFloorRollouts(state);
  const roll0 = rollouts[0] ?? {
    buildingCode: 'B1',
    floorCode: 'F1',
    floorName: 'Ground',
    exportTag: 'B1-F1',
    rooms: state.rooms,
  };
  const kitchen =
    state.rooms.find((r) => r.category === 'kitchen' || r.name.toLowerCase().includes('kitchen')) ??
    state.rooms.find((r) => r.walls.length >= 4) ??
    state.rooms[0];
  if (!kitchen || kitchen.walls.length === 0) return [];

  const paper: Sheet['paper'] = opts.paper ?? 'A3';
  const orientation: Sheet['orientation'] = opts.orientation ?? 'landscape';
  const planScale = opts.planScale ?? 50;
  const { vpX, vpY, vpW, vpH } = pageViewportFrame(paper, orientation);
  const revStamp =
    opts.currentRevision !== undefined && opts.currentRevision > 0
      ? `r${opts.currentRevision}`
      : undefined;
  const today = opts.fixedDate ?? new Date().toISOString().slice(0, 10);
  const baseTitle = (partial: Partial<NonNullable<Sheet['titleBlock']>>): NonNullable<Sheet['titleBlock']> => ({
    projectName: opts.designName,
    projectCode: opts.projectCode,
    clientName: opts.clientName,
    drawnBy: opts.drawnBy,
    date: today,
    revisionStamp: revStamp,
    ...partial,
  });
  const prefix = sheetNumberPrefix(roll0);

  const planSheet: Sheet = {
    id: newId('sheet'),
    name: `Plan — ${kitchen.name}`,
    paper,
    orientation,
    exportTag: roll0.exportTag,
    titleBlock: baseTitle({ sheetNumber: `${prefix}-A001`, scale: `1:${planScale}` }),
    viewports: [
      {
        id: newId('vp'),
        kind: 'plan',
        sourceId: kitchen.id,
        position: { x: vpX, y: vpY },
        width: vpW,
        height: vpH,
        scale: planScale,
        title: `Floor plan — ${kitchen.name}`,
      },
    ],
  };

  const walls = kitchen.walls.slice(0, 4);
  const halfW = vpW / 2 - 2;
  const halfH = vpH / 2 - 2;
  const elevSheet: Sheet = {
    id: newId('sheet'),
    name: `Elev — ${kitchen.name} (1–${walls.length})`,
    paper,
    orientation,
    exportTag: roll0.exportTag,
    titleBlock: baseTitle({ sheetNumber: `${prefix}-A002`, scale: `1:${planScale}` }),
    viewports: walls.map((wall, j) => {
      const col = j % 2;
      const row = Math.floor(j / 2);
      return {
        id: newId('vp'),
        kind: 'elevation' as const,
        sourceId: kitchen.id,
        wallId: wall.id,
        position: { x: vpX + col * (halfW + 4), y: vpY + row * (halfH + 4) },
        width: halfW,
        height: halfH,
        scale: planScale,
        title: `Elevation — ${kitchen.name} — wall ${j + 1}`,
      };
    }),
  };

  const moduleSheet: Sheet = {
    id: newId('sheet'),
    name: 'Schedule — module',
    paper,
    orientation,
    exportTag: roll0.exportTag,
    titleBlock: baseTitle({ sheetNumber: `${prefix}-A003`, scale: 'n.t.s.' }),
    viewports: [
      {
        id: newId('vp'),
        kind: 'schedule',
        scheduleKind: 'module',
        sourceId: kitchen.id,
        position: { x: vpX, y: vpY },
        width: vpW,
        height: vpH,
        scale: 1,
        title: 'module schedule',
      },
    ],
  };

  return [planSheet, elevSheet, moduleSheet];
}

/** Stable names + sheet numbers for golden tests (ignores random ids). */
export function summarizeWorkingDrawingSheets(sheets: Sheet[]): WorkingDrawingSheetSummary {
  return {
    count: sheets.length,
    names: sheets.map((s) => s.name),
    sheetNumbers: sheets.map((s) => s.titleBlock?.sheetNumber ?? ''),
  };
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
