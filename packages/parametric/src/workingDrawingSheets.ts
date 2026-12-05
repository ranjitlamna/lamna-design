import { drawingRoomsWithVisibleDrafts } from './layerVisibility.js';
import { drawingWallIndices, wallLetter } from './openingSetout.js';
import type { DesignState, Sheet, SheetIndexRow, SheetViewport, Space } from '@lamna/types';
import { collectFloorRollouts, type FloorRollout } from './floorRollouts.js';
import { newId } from './ids.js';
import { workingViewScale } from './workingViewScale.js';
import { buildApplianceSchedule, buildSchedule, drawingUnitLabel, schedulePageCapacity, type ScheduleRequest } from './schedules.js';
import { drawingUnitNumbers, numberDrawingSheets, recordDrawingReferences } from './drawingRegister.js';
import { resolveActiveWorkscope, roomsInWorkscope } from './workscope.js';
import { panelsOf } from './panelsOf.js';
import { unresolvedHardwareMessages } from './parityPilot.js';

function localIssueDate() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return [date.getFullYear(), month, day].join('-');
}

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
  revisionStamp?: string;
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

export { collectFloorRollouts, type FloorRollout } from './floorRollouts.js';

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

/** Plans, elevations, and schedules for the active workscope. An unset scope keeps every room. */
function rolloutsInWorkscope(state: DesignState): FloorRollout[] {
  const allowed = new Set(roomsInWorkscope(state, resolveActiveWorkscope(state)).map((r) => r.id));
  return collectFloorRollouts(state)
    .map((roll) => ({ ...roll, rooms: roll.rooms.filter((r) => allowed.has(r.id)) }))
    .filter((roll) => roll.rooms.length > 0);
}

/**
 * Auto-build a working drawing sheet set: plans → elevations → sections →
 * schedules, with Infurnia-style sheet ids (`B1-F2-A01`).
 */
export function buildWorkingDrawingSheets(
  state: DesignState,
  opts: WorkingDrawingGenOptions
): Sheet[] {
  state = recordDrawingReferences(state);
  const rollouts = rolloutsInWorkscope(state).map(roll => ({ ...roll, rooms: drawingRoomsWithVisibleDrafts(roll.rooms, state) }));
  const allRooms = rollouts.flatMap((r) => r.rooms);
  const uniqRooms = dedupeSpacesById(allRooms);
  const { paper, orientation, designName, planScale, currentRevision, drawnBy, fixedDate } = opts;
  const clientName = opts.clientName === 'Client name' ? undefined : opts.clientName;
  const projectCode =
    opts.projectCode === 'PROJ-001' || opts.projectCode === 'RES-001' || opts.projectCode === 'COM-001'
      ? undefined
      : opts.projectCode;
  const { vpX, vpY, vpW, vpH } = pageViewportFrame(paper, orientation);
  const revStamp =
    opts.revisionStamp ?? (currentRevision !== undefined && currentRevision > 0 ? `r${currentRevision}` : undefined);
  const today = fixedDate ?? localIssueDate();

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

  const pushSheet = (
    roll: FloorRollout,
    name: string,
    viewports: SheetViewport[],
    scaleNote: string
  ) => {
    drawingSheets.push({
      id: newId('sheet'),
      name,
      paper,
      orientation,
      exportTag: roll.exportTag,
      titleBlock: baseTitle({ scale: scaleNote }),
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
      pushSheet(
        roll,
        `Plan — ${room.name}`,
        [vp],
        workingViewScale(vp, room)!
      );
    }
  }

  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      if (!room.walls.length || !room.lights?.some(f => !f.hidden)) continue;
      const title = ('Lighting setout - ' + room.name).slice(0, 120);
      const vp: SheetViewport = { id: newId('vp'), kind: 'plan', lightingPlan: true,
        sourceId: room.id, position: { x: vpX, y: vpY }, width: vpW, height: vpH, scale: planScale, title };
      pushSheet(roll, title, [vp], workingViewScale(vp, room)!);
    }
  }

  // --- Elevations (one wall per sheet so leaders stay readable) ---
  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      const indices = drawingWallIndices(room.walls);
      [...room.walls].sort((a, b) => indices.get(a.id)! - indices.get(b.id)!).forEach(wall => {
        const letter = wallLetter(indices.get(wall.id)!);
        const vp: SheetViewport = {
          id: newId('vp'),
          kind: 'elevation',
          sourceId: room.id,
          wallId: wall.id,
          position: { x: vpX, y: vpY },
          width: vpW,
          height: vpH,
          scale: planScale,
          title: `Elevation — ${room.name} — Wall ${letter}`,
        };
        pushSheet(roll, `Elevation — ${room.name} — Wall ${letter}`, [vp], workingViewScale(vp, room)!);
      });
    }
  }

  // --- Sections (per SectionPlane; one schematic sheet if none defined) ---
  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      const planes = room.sectionPlanes?.filter(plane => !plane.hidden) ?? [];
      const hasCabinet = (room.modules?.length ?? 0) > 0;
      if (planes.length === 0 && !hasCabinet) continue;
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
          workingViewScale(vp, room)!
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
  const schedKinds: Array<Exclude<ScheduleRequest['kind'], 'unified-boq'>> = [
    'door',
    'window',
    ...(uniqRooms.some(r => r.doors?.length || r.windows?.length) ? ['opening-setout' as const] : []),
    'light',
    'module',
    'finish',
    'board-stock',
    'filler',
    'worktop',
    'hardware',
    'appliance',
    'furniture-order',
    'boq',
  ];
  const roll0 = rollouts[0] ?? {
    buildingCode: 'B1',
    floorCode: 'F1',
    floorName: 'Ground',
    exportTag: 'B1-F1',
    rooms: state.rooms,
  };
  const omitted: string[] = [];
  const unitsAwaitingFixing = uniqRooms.flatMap(room => room.modules)
    .filter(mod => mod.type !== 'massing' && !mod.installationDetail?.trim() && !mod.installationImage);
  if (unitsAwaitingFixing.length) {
    omitted.push(`Fixing detail unspecified for ${unitsAwaitingFixing.length} units. See assembly sheets.`);
  }
  const hardwareHolds = uniqRooms.flatMap(room => room.modules.filter(mod =>
    mod.type !== 'massing' && unresolvedHardwareMessages(mod).length));
  if (hardwareHolds.length) {
    omitted.push('Hardware drilling unresolved for ' + hardwareHolds.length + ' units. See the machining holds on their assembly sheets.');
  }
  const unitsAwaitingFinishes = uniqRooms.reduce((total, room) => total + room.modules.filter(mod => {
    if (mod.type === 'massing') return false;
    const style = room.moduleStyles?.find(s => s.moduleId === mod.id);
    return panelsOf(mod, undefined, { style }).some(({ panelMaterials: spec }) =>
      (!spec?.inner?.name || !spec.outer?.name || !spec.edgeBandCode));
  }).length, 0);
  if (unitsAwaitingFinishes) {
    omitted.push(`Review panel finishes for ${unitsAwaitingFinishes} units. An inner laminate, outer laminate or edge-band code is unspecified. Confirm any intentionally bare faces.`);
  }
  for (const sk of schedKinds) {
    const scheduleRows = buildSchedule({ kind: sk, rooms: uniqRooms, stockSelections: state.stockSelections, methodSettings: state });
    if (scheduleRows.length === 0) {
      const optional = sk === 'finish' || sk === 'board-stock' || sk === 'light' || sk === 'filler' || sk === 'worktop' || sk === 'appliance' || sk === 'furniture-order';
      omitted.push(
        optional
          ? `Omitted ${sk} schedule — nothing of that kind is in the model.`
          : `Missing ${sk} schedule — no rows were generated for the issued model.`
      );
      continue;
    }
    const sections = sk === 'appliance' ? new Set(buildApplianceSchedule(uniqRooms).map(row => row.section)) : undefined;
    const label = sk === 'furniture-order' ? 'furniture procurement' : sections?.has('Furniture') ? (sections.has('Appliance') ? 'furniture and appliances' : 'furniture') : sk;
    const vp: SheetViewport = {
      id: newId('vp'),
      kind: 'schedule',
      scheduleKind: sk,
      ...(state.productionMethods?.methods.length && ['board-stock', 'hardware', 'finish', 'boq', 'unified-boq'].includes(sk)
        ? { scheduleMethodSettings: { productionMethods: state.productionMethods, constructionMethodId: state.constructionMethodId } } : {}),
      ...(sk === 'board-stock' && { scheduleStockSelections: state.stockSelections }),
      sourceId: uniqRooms[0]?.id,
      position: { x: vpX, y: vpY },
      width: vpW,
      height: vpH,
      scale: 1,
      title: `${label} schedule (all floors)`,
    };
    const capacity = schedulePageCapacity(vpH);
    const pages = Math.ceil(scheduleRows.length / capacity);
    const roomIds = uniqRooms.map(room => room.id);
    for (let page = 0; page < pages; page++) {
      const suffix = pages > 1 ? ` (${page + 1}/${pages})` : '';
      const title = sk === 'opening-setout' ? 'Opening set-out (mm)' : sk === 'board-stock' ? 'Board procurement schedule' : `Schedule — ${label}`;
      const name = title + suffix;
      pushSheet(roll0, name, [{ ...vp, id: newId('vp'), title: name,
        scheduleRowOffset: page * capacity, scheduleRoomIds: roomIds }], 'n.t.s.');
    }
  }
  if (omitted.length > 0) {
    drawingSheets.push({
      id: newId('sheet'),
      name: 'Exception register',
      sheetKind: 'exceptions',
      paper,
      orientation,
      exportTag: roll0.exportTag,
      titleBlock: baseTitle({ scale: '—' }),
      indexRows: omitted.map((title, i) => ({
        sheetNumber: String(i + 1).padStart(2, '0'),
        title,
      })),
      viewports: [],
    });
  }

  for (const roll of rollouts) {
    for (const room of roll.rooms) {
      const numbers = drawingUnitNumbers(room);
      for (const mod of room.modules) {
        if (mod.type === 'massing') continue;
        const tag = drawingUnitLabel(numbers.get(mod.id)!);
        const minimum = Math.max((mod.width + mod.depth) / Math.max(1, vpW * 0.62 - 43), mod.height / Math.max(1, vpH * 0.66 - 26));
        const scale = [5, 10, 15, 20, 25, 50, 100, 200, 500, 1000].find(value => value >= minimum) ?? Math.ceil(minimum);
        const title = 'Assembly - ' + room.name.slice(0, 106 - tag.length) + ' - ' + tag;
        pushSheet(roll, title, [{
          id: newId('vp'), kind: 'assembly', sourceId: room.id, moduleId: mod.id, drawingUnitNumber: numbers.get(mod.id),
          position: { x: vpX, y: vpY }, width: vpW, height: vpH, scale, title,
        }], '1:' + scale);
      }
    }
  }
  numberDrawingSheets(drawingSheets, state);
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

  // At the smallest paper size the PDF reserves margins and the title block.
  const { ph } = pageViewportFrame(page.paper, page.orientation);
  const capacity = Math.min(180, Math.max(1, Math.floor((ph - 53) / 4.5)));
  const pageCount = Math.max(1, Math.ceil((drawingSheets.length + 1) / (capacity - 1)));
  const indexTitles = Array.from({ length: pageCount }, (_, i) => ({
    sheetNumber: prefix + '-G' + String(2 + i).padStart(3, '0'),
    title: i === 0 ? 'Sheet index' : 'Sheet index continued ' + (i + 1),
  }));
  const indexRows: SheetIndexRow[] = [
    { sheetNumber: coverNumber, title: 'Cover sheet' },
    ...indexTitles,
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

  const indices = indexTitles.map((entry, i) => ({
    ...indexSheet, id: i ? newId('sheet') : indexSheet.id, name: entry.title,
    titleBlock: baseTitle({ sheetNumber: entry.sheetNumber, scale: '—' }),
    indexRows: indexRows.slice(i * capacity, (i + 1) * capacity),
  }));
  return [coverSheet, ...indices, ...drawingSheets];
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
  const today = opts.fixedDate ?? localIssueDate();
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

  const indices = drawingWallIndices(kitchen.walls);
  const walls = [...kitchen.walls].sort((a, b) => indices.get(a.id)! - indices.get(b.id)!).slice(0, 4);
  const elevSheets: Sheet[] = walls.map((wall, j) => {
    const letter = wallLetter(indices.get(wall.id)!);
    return {
      id: newId('sheet'),
      name: `Elevation — ${kitchen.name} — Wall ${letter}`,
      paper,
      orientation,
      exportTag: roll0.exportTag,
      titleBlock: baseTitle({ sheetNumber: `${prefix}-A${String(j + 2).padStart(3, '0')}`, scale: `1:${planScale}` }),
      viewports: [
        {
          id: newId('vp'),
          kind: 'elevation' as const,
          sourceId: kitchen.id,
          wallId: wall.id,
          position: { x: vpX, y: vpY },
          width: vpW,
          height: vpH,
          scale: planScale,
          title: `Elevation — ${kitchen.name} — Wall ${letter}`,
        },
      ],
    };
  });

  const moduleSheet: Sheet = {
    id: newId('sheet'),
    name: 'Schedule — module',
    paper,
    orientation,
    exportTag: roll0.exportTag,
    titleBlock: baseTitle({
      sheetNumber: `${prefix}-A${String(walls.length + 2).padStart(3, '0')}`,
      scale: 'n.t.s.',
    }),
    viewports: [
      {
        id: newId('vp'),
        kind: 'schedule',
        scheduleKind: 'module',
        scheduleRoomIds: [kitchen.id],
        sourceId: kitchen.id,
        position: { x: vpX, y: vpY },
        width: vpW,
        height: vpH,
        scale: 1,
        title: 'module schedule',
      },
    ],
  };

  return [planSheet, ...elevSheets, moduleSheet];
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
  return drawingRoomsWithVisibleDrafts(dedupeSpacesById(collectFloorRollouts(state).flatMap(r => r.rooms)), state);
}
