import type { Column, DesignState, Module, Space, Wall, WindowOpening } from '@lamna/types';
import { wallLength, wallPointAtDistance } from './arcs.js';
import { isLCornerModule, lCornerExtents, slidingWardrobeLayout, splitBackJoint } from './carcassConstruction.js';
import { catalogCommitBlock, controlPrintMm, faceChange, manufacturingContentKey, wardrobeExportBlocks } from './parityPilot.js';
import { planDrawScale } from './planDrawScale.js';
import { collectFloorRollouts } from './floorRollouts.js';

const wall = (id: string, x1: number, y1: number, x2: number, y2: number, thickness = 150): Wall => ({
  id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, height: 2700,
});

/** Two floors, one skew wall, one door, one window, and one column. Units are millimetres. */
export function measuredApartment(): DesignState {
  const kitchen: Space = {
    id: 'kitchen',
    name: 'Kitchen',
    walls: [
      wall('south', 0, 0, 4200, 0),
      wall('east', 4200, 0, 4000, 3600),
      wall('north', 4000, 3600, 0, 3600),
      wall('west', 0, 3600, 0, 0),
    ],
    modules: [],
    doors: [{ id: 'door-south', wallId: 'south', position: 900, width: 900, height: 2100 }],
    windows: [{ id: 'win-north', wallId: 'north', position: 400, width: 1200, height: 1200, sillHeight: 900 }],
    columns: [{ id: 'col-1', x: 2800, y: 1600, width: 300, depth: 300, height: 2700 }],
  };
  const bedroom: Space = {
    id: 'bedroom',
    name: 'Bedroom',
    walls: [
      wall('b-south', 0, 0, 3000, 0),
      wall('b-east', 3000, 0, 3000, 3000),
      wall('b-north', 3000, 3000, 0, 3000),
      wall('b-west', 0, 3000, 0, 0),
    ],
    modules: [],
  };
  return {
    designName: 'Measured apartment',
    activeFloorId: 'f1',
    rooms: [kitchen],
    floors: [
      { id: 'f1', name: 'Ground', elevation: 0, height: 3000, rooms: [] },
      { id: 'f2', name: 'First', elevation: 3000, height: 3000, rooms: [bedroom] },
    ],
  };
}

export function withWindowPosition(state: DesignState, position: number): DesignState {
  return {
    ...state,
    rooms: state.rooms.map(room => ({
      ...room,
      windows: room.windows?.map(win => win.id === 'win-north' ? { ...win, position } : win),
    })),
  };
}

export interface NamedEndpoint {
  floorId: string;
  name: string;
  x: number;
  y: number;
}

function openingEnds(host: Wall, opening: { position: number; width: number }) {
  return {
    start: wallPointAtDistance(host, opening.position),
    end: wallPointAtDistance(host, opening.position + opening.width),
  };
}

/** The same named points the plan, the 3D boxes, and the DXF lines have to share. */
export function apartmentEndpoints(state: DesignState): NamedEndpoint[] {
  const points: NamedEndpoint[] = [];
  for (const floor of collectFloorRollouts(state)) {
    const floorId = floor.floorId ?? floor.exportTag;
    for (const room of floor.rooms) {
      for (const host of room.walls) {
        points.push(
          { floorId, name: `${room.id}:${host.id}:start`, x: host.start.x, y: host.start.y },
          { floorId, name: `${room.id}:${host.id}:end`, x: host.end.x, y: host.end.y },
        );
      }
      for (const opening of [...(room.doors ?? []), ...(room.windows ?? [])]) {
        const host = room.walls.find(item => item.id === opening.wallId);
        if (!host) continue;
        const ends = openingEnds(host, opening);
        points.push(
          { floorId, name: `${opening.id}:start`, x: ends.start.x, y: ends.start.y },
          { floorId, name: `${opening.id}:end`, x: ends.end.x, y: ends.end.y },
        );
      }
      for (const column of room.columns ?? []) {
        points.push(
          { floorId, name: `${column.id}:sw`, x: column.x, y: column.y },
          { floorId, name: `${column.id}:se`, x: column.x + column.width, y: column.y },
          { floorId, name: `${column.id}:ne`, x: column.x + column.width, y: column.y + column.depth },
          { floorId, name: `${column.id}:nw`, x: column.x, y: column.y + column.depth },
        );
      }
    }
  }
  return points;
}

/** Move a straight wall along its left normal. Length stays the same. */
export function offsetWall(wallIn: Wall, mm: number): Pick<Wall, 'start' | 'end'> {
  const dx = wallIn.end.x - wallIn.start.x;
  const dy = wallIn.end.y - wallIn.start.y;
  const len = Math.hypot(dx, dy) || 1;
  const shift = (x: number, y: number) => ({ x: x + (-dy / len) * mm, y: y + (dx / len) * mm });
  return { start: shift(wallIn.start.x, wallIn.start.y), end: shift(wallIn.end.x, wallIn.end.y) };
}

export function columnBox(column: Column) {
  return { x: column.x, z: column.y, width: column.width, depth: column.depth, height: column.height };
}

/** Flag a second reading that is no longer in millimetres. */
export function unitDrift(modelMm: number[], other: number[]): 'inch scale' | 'metre scale' | 'scale' | undefined {
  if (modelMm.length !== other.length || modelMm.length === 0) return 'scale';
  const ratios = modelMm.map((value, index) => {
    const sample = other[index] ?? 0;
    return sample === 0 ? Number.NaN : value / sample;
  });
  const near = (target: number, tol: number) => ratios.every(ratio => Math.abs(ratio - target) <= tol);
  if (near(1, 0.001)) return undefined;
  if (near(25.4, 0.05) || near(1 / 25.4, 0.001)) return 'inch scale';
  if (near(1000, 1) || near(0.001, 0.00001)) return 'metre scale';
  return 'scale';
}

export interface PresentationView {
  name: 'eye-level' | 'wide';
  kind: 'still_fhd' | 'still_4k';
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
  pixels: [number, number];
  finish: 'reflective' | 'linen';
}

/** Eye-level and wide cameras. The landmark sits off the room centre. Positions are millimetres. */
export function presentationViews(room: { widthMm: number; depthMm: number; heightMm: number; landmarkXmm: number }): {
  views: PresentationView[];
  landmarkSide: 'left' | 'right';
} {
  const centreX = room.widthMm / 2;
  const eye: PresentationView = {
    name: 'eye-level',
    kind: 'still_fhd',
    pos: [centreX, -900, 1500],
    target: [centreX, room.depthMm / 2, 1100],
    fovDeg: 50,
    pixels: [1920, 1080],
    finish: 'reflective',
  };
  const wide: PresentationView = {
    name: 'wide',
    kind: 'still_4k',
    pos: [-room.widthMm * 0.15, -room.depthMm * 0.45, 1600],
    target: [centreX, room.depthMm / 2, 900],
    fovDeg: 70,
    pixels: [3840, 2160],
    finish: 'linen',
  };
  return { views: [eye, wide], landmarkSide: room.landmarkXmm > centreX ? 'right' : 'left' };
}

/** A dropped or still-running render is not a second charge. A failed job is. */
export function retryChargesAgain(status: string): boolean {
  return status === 'failed';
}

export interface GfcDetail {
  id: 'shoe' | 'track' | 'sink' | 'service';
  location: string;
  direction: string;
  datum: string;
  finish: string;
  fitting: string;
  relatedDetail: string;
  instruction: string;
}

export function referenceDetails(): GfcDetail[] {
  return [
    {
      id: 'shoe', location: 'Ground kitchen, east of the column', direction: 'Flip shutter opens upward',
      datum: 'Finished floor', finish: 'White laminate', fitting: 'Flip-shutter hinge',
      relatedDetail: 'A-501 shoe section', instruction: 'Leave 3 mm shutter gap. Do not sign the fitter line.',
    },
    {
      id: 'track', location: 'First bedroom wardrobe head', direction: 'Track runs left to right',
      datum: 'Inside head', finish: 'Oak', fitting: 'TRACK-SYN',
      relatedDetail: 'A-502 wardrobe section', instruction: 'Split the back into two bays before the track is fixed.',
    },
    {
      id: 'sink', location: 'Ground kitchen run, after the 50 mm filler', direction: 'Bowl faces the room',
      datum: 'Finished front edge', finish: 'Quartz', fitting: 'Inset bowl',
      relatedDetail: 'A-503 sink section', instruction: 'Keep 40 mm of slab in front of the bowl.',
    },
    {
      id: 'service', location: 'Ground kitchen south wall', direction: 'Face of wall',
      datum: 'Finished floor', finish: 'Paint', fitting: 'Socket',
      relatedDetail: 'A-504 service point', instruction: 'Centre the socket 300 mm above finished floor.',
    },
  ];
}

export function gfcDetailLine(detail: GfcDetail): string {
  return [
    detail.id, `at ${detail.location}`, `Direction ${detail.direction}`, `Datum ${detail.datum}`,
    `Finish ${detail.finish}`, `Fitting ${detail.fitting}`, `See ${detail.relatedDetail}`, detail.instruction,
  ].join('. ');
}

export function wrapSheetLines(text: string, chars = 80): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > chars && current) {
      lines.push(current);
      current = word;
    } else current = next;
  }
  if (current) lines.push(current);
  return lines;
}

/** Paper boxes for wrapped detail lines. A line that leaves the sheet is reported. */
export function sheetLineBoxes(lines: string[], paper = { w: 420, h: 297 }) {
  const boxes = lines.map((text, index) => ({
    text,
    x: 10,
    y: 12 + index * 4,
    w: Math.min(paper.w - 20, text.length * 1.6),
    h: 3.2,
  }));
  const outside = boxes.filter(box => box.x < 0 || box.y < 0 || box.x + box.w > paper.w + 0.01 || box.y + box.h > paper.h + 0.01);
  return { boxes, outside };
}

export function referenceSheetScale(worldWidthMm: number, worldDepthMm: number) {
  const decision = planDrawScale({
    worldWidthMm, worldHeightMm: worldDepthMm, viewWidthMm: 380, viewHeightMm: 240, requestedScale: 50,
  });
  return { decision, controlMm: controlPrintMm(1000, 50) };
}

const baseModule = {
  type: 'base' as const, height: 720, thick: 18, shelves: 0, drawers: 0, material: 'Oak',
};

/** L-kitchen with a corner, a 50 mm filler and a sink, plus a split-back sliding wardrobe. */
export function kitchenWardrobeBrief(): { kitchen: Module[]; wardrobe: Module; issuedKey: string } {
  const corner: Module = {
    ...baseModule, id: 'corner', catalogItemId: 'built-in:cab:kcorn-base-l-900',
    x: 0, y: 0, width: 900, depth: 900,
  };
  const extents = lCornerExtents(corner);
  const filler: Module = {
    ...baseModule, id: 'filler', x: extents?.spanX ?? 900, y: 0, width: 50, depth: 580,
  };
  const sink: Module = {
    ...baseModule, id: 'sink', catalogItemId: 'built-in:cab:ksink-600',
    x: filler.x + filler.width, y: 0, width: 600, depth: 580, innerFinish: 'White laminate',
  };
  const wardrobe: Module = {
    id: 'wardrobe', type: 'base', catalogItemId: 'built-in:cab:ws-2door',
    x: 0, y: 0, width: 1800, depth: 600, height: 2100, thick: 18, shelves: 1, drawers: 0,
    material: 'Oak', innerFinish: 'White laminate',
    slidingFront: { systemSku: 'TRACK-SYN', doorCount: 2 },
    backJoint: { bays: 2 },
  };
  const issuedKey = manufacturingContentKey([
    { copyId: 'sink#1', material: sink.material, lengthMm: sink.height, widthMm: sink.width },
    { copyId: 'wardrobe#1', material: wardrobe.material, lengthMm: wardrobe.height, widthMm: wardrobe.width },
  ]);
  return { kitchen: [corner, filler, sink], wardrobe, issuedKey };
}

export function kitchenChecks(brief: ReturnType<typeof kitchenWardrobeBrief>) {
  const [corner, filler, sink] = brief.kitchen;
  const extents = corner ? lCornerExtents(corner) : null;
  const changed = sink ? faceChange(sink, { ...sink, innerFinish: 'Grey laminate' }) : [];
  const issuedAfterFinish = manufacturingContentKey([
    { copyId: 'sink#1', material: sink?.material ?? '', lengthMm: sink?.height ?? 0, widthMm: sink?.width ?? 0 },
    { copyId: 'wardrobe#1', material: brief.wardrobe.material, lengthMm: brief.wardrobe.height, widthMm: brief.wardrobe.width },
  ]);
  return {
    corner: Boolean(corner && isLCornerModule(corner) && extents),
    fillerMm: filler && extents && filler.x === extents.spanX ? filler.width : Number.NaN,
    sinkFollowsFiller: Boolean(sink && filler && sink.x === filler.x + filler.width),
    insideOnly: changed.length === 1 && changed[0] === 'inside',
    issuedUnchanged: issuedAfterFinish === brief.issuedKey,
    trackFits: wardrobeExportBlocks(brief.wardrobe).length === 0 && Boolean(slidingWardrobeLayout(brief.wardrobe)),
    splitBack: Boolean(splitBackJoint(brief.wardrobe)),
  };
}

export function catalogueActions(status: 'qualified' | 'unresolved' | 'retired' | undefined) {
  const actions = ['place', 'duplicate', 'array', 'reopen'] as const;
  return actions.map(action => ({
    action,
    reason: catalogCommitBlock({ name: 'Base 600', status }),
  }));
}

export function openingsAfterWallRemoval<T extends { wallId: string }>(openings: T[], wallId: string): T[] {
  return openings.filter(opening => opening.wallId !== wallId);
}

export function apartmentWindow(state: DesignState): WindowOpening | undefined {
  return state.rooms[0]?.windows?.find(win => win.id === 'win-north');
}

export function apartmentColumn(state: DesignState): Column | undefined {
  return state.rooms[0]?.columns?.[0];
}

export function skewWall(state: DesignState): Wall | undefined {
  return state.rooms[0]?.walls.find(item => item.id === 'east');
}

export function skewRun(host: Wall | undefined): number {
  return host ? wallLength(host) : 0;
}
