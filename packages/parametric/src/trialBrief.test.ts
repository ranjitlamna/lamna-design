import { describe, expect, it } from 'vitest';
import { snap } from './snap.js';
import {
  apartmentColumn,
  apartmentEndpoints,
  catalogueActions,
  columnBox,
  gfcDetailLine,
  kitchenChecks,
  kitchenWardrobeBrief,
  measuredApartment,
  offsetWall,
  openingsAfterWallRemoval,
  presentationViews,
  referenceDetails,
  referenceSheetScale,
  retryChargesAgain,
  sheetLineBoxes,
  skewRun,
  skewWall,
  unitDrift,
  withWindowPosition,
  wrapSheetLines,
} from './trialBrief.js';
import { describeFieldConflict, recoveryGap } from './parityPilot.js';

describe('measured apartment', () => {
  const home = measuredApartment();

  it('keeps the two floors, the skew wall, the opening, and the column on one millimetre model', () => {
    const points = apartmentEndpoints(home);
    const ground = points.filter(point => point.floorId === 'f1');
    const first = points.filter(point => point.floorId === 'f2');
    expect(ground.some(point => point.name === 'kitchen:east:end')).toBe(true);
    expect(first.some(point => point.name === 'bedroom:b-north:start')).toBe(true);
    expect(skewRun(skewWall(home))).toBeCloseTo(Math.hypot(200, 3600), 6);
    const column = apartmentColumn(home)!;
    expect(columnBox(column)).toMatchObject({ x: 2800, z: 1600, width: 300, depth: 300 });
    const window = points.filter(point => point.name.startsWith('win-north'));
    expect(window).toHaveLength(2);
    const moved = apartmentEndpoints(withWindowPosition(home, 900)).filter(point => point.name === 'win-north:start')[0]!;
    const original = window.find(point => point.name === 'win-north:start')!;
    expect(Math.hypot(moved.x - original.x, moved.y - original.y)).toBeCloseTo(500, 4);
    expect(ground.find(point => point.name === 'kitchen:south:start')).toEqual(original && { floorId: 'f1', name: 'kitchen:south:start', x: 0, y: 0 });
  });

  it('snaps to a wall end and offsets that wall without changing its length', () => {
    const room = home.rooms[0]!;
    const snapped = snap({ x: 12, y: 8 }, { walls: room.walls, modules: [] }, {
      gridMm: 0, pullPx: 20, scale: 1, enabled: { grid: false },
    });
    expect(snapped.kind).toBe('endpoint');
    expect(snapped.point).toEqual({ x: 0, y: 0 });
    const north = room.walls.find(item => item.id === 'north')!;
    const moved = offsetWall(north, 100);
    expect(Math.hypot(moved.end.x - moved.start.x, moved.end.y - moved.start.y)).toBeCloseTo(4000, 4);
    expect(moved.start.y).toBeCloseTo(3500, 4);
  });

  it('flags an inch or metre reading of the same points', () => {
    const xs = apartmentEndpoints(home).map(point => point.x).filter(value => value !== 0);
    expect(unitDrift(xs, xs)).toBeUndefined();
    expect(unitDrift(xs, xs.map(value => value / 25.4))).toBe('inch scale');
    expect(unitDrift(xs, xs.map(value => value / 1000))).toBe('metre scale');
  });
});

describe('kitchen, wardrobe, and catalogue', () => {
  it('keeps the filler, the sink, the split back, and the issued parts', () => {
    const brief = kitchenWardrobeBrief();
    const checks = kitchenChecks(brief);
    expect(checks.corner).toBe(true);
    expect(checks.fillerMm).toBe(50);
    expect(checks.sinkFollowsFiller).toBe(true);
    expect(checks.insideOnly).toBe(true);
    expect(checks.issuedUnchanged).toBe(true);
    expect(checks.trackFits).toBe(true);
    expect(checks.splitBack).toBe(true);
  });

  it('refuses a retired or unresolved variant on place, duplicate, array, and reopen', () => {
    for (const action of catalogueActions('retired')) expect(action.reason).toContain('retired');
    for (const action of catalogueActions('unresolved')) expect(action.reason).toContain('purchasing list');
    for (const action of catalogueActions('qualified')) expect(action.reason).toBeUndefined();
  });
});

describe('reference sheet and presentation pair', () => {
  it('prints 1 m at 1:50 as 20 mm and keeps the four details inside the sheet', () => {
    const scale = referenceSheetScale(4200, 3600);
    expect(scale.controlMm).toBe(20);
    expect(scale.decision.notation).toBe('SCALE 1:50');
    const lines = referenceDetails().flatMap(detail => wrapSheetLines(gfcDetailLine(detail)));
    const laid = sheetLineBoxes(lines);
    expect(lines.join(' ')).toContain('shoe');
    expect(lines.join(' ')).toContain('track');
    expect(lines.join(' ')).toContain('sink');
    expect(lines.join(' ')).toContain('service');
    expect(lines.join(' ')).toContain('Do not sign the fitter line');
    expect(laid.outside).toEqual([]);
  });

  it('places the landmark on the right and charges a retry only after failure', () => {
    const pair = presentationViews({ widthMm: 4200, depthMm: 3600, heightMm: 2700, landmarkXmm: 3000 });
    expect(pair.landmarkSide).toBe('right');
    expect(pair.views.map(view => view.pixels)).toEqual([[1920, 1080], [3840, 2160]]);
    expect(pair.views[0]!.pos[2]).toBe(1500);
    expect(pair.views.map(view => view.finish)).toEqual(['reflective', 'linen']);
    expect(retryChargesAgain('queued')).toBe(false);
    expect(retryChargesAgain('done')).toBe(false);
    expect(retryChargesAgain('failed')).toBe(true);
  });
});

describe('collaboration decisions', () => {
  it('names a same-field conflict, drops an opening with its wall, and records an unacknowledged edit', () => {
    expect(describeFieldConflict('width', 600, 640)).toContain('conflict');
    expect(openingsAfterWallRemoval([{ id: 'win-north', wallId: 'north' }, { id: 'door-south', wallId: 'south' }], 'north'))
      .toEqual([{ id: 'door-south', wallId: 'south' }]);
    expect(recoveryGap(4, 6).laterLocalEdits).toBe(2);
  });
});
