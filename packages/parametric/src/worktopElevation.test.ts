import { expect, it } from 'vitest';
import type { DecorInstance, Module, Space } from '@lamna/types';
import { placeCatalogDecor, worktopMountedDecorElevations, worktopPlumbingElevation } from './decorPlacement.js';
import { automaticWorktopWithCutout, buildWorktopFromModules, refitLinkedWorktopElevations, worktopCabinetClearance, worktopReplacesAutomaticTop } from './worktop.js';
import { DECOR_SEED } from './decorCatalog.js';
import { studioPropById } from './studioProps.js';

const cabinet: Module = { id: 'a', type: 'base', x: 0, y: 0, height: 720, width: 600,
  depth: 580, thick: 18, shelves: 0, drawers: 0, material: 'white' };
const generated = { ...buildWorktopFromModules([cabinet], { thickness: 40 })!, id: 'slab', sourceModuleIds: ['a'] };
const room: Space = { id: 'r', name: 'Kitchen', walls: [], modules: [cabinet], worktops: [generated] };
const low = { ...generated, topZ: 800, sourceModuleIds: undefined };

it('seats a builtin sink through the template and a mixer on solid stock', () => {
  const sink = DECOR_SEED.find(item => item.id === 'built-in:decor:acc-inset-sink')!;
  const mixerId = 'built-in:decor:studio-arched-mixer';
  const mixer = { ...sink, id: mixerId, defaultWidth: 84, defaultDepth: 251, defaultHeight: 409 };
  expect(studioPropById.get(mixerId)?.mount).toBe('surface');
  const opening = { ...cabinet, worktopCutout: {
    reference: 'Inset bowl', leftMm: 70, backMm: 60, width: 460, depth: 460, radiusMm: 230,
  } };
  const auto = automaticWorktopWithCutout(opening)!;
  const centre = { x: 300, y: 290 };
  const solid = { x: 300, y: 30 };
  const automaticRoom = { ...room, modules: [opening], worktops: [] };
  const placed = placeCatalogDecor(sink, automaticRoom, centre, 'sink');
  expect(placed).toMatchObject({ z: auto.topZ, position: centre });
  expect(worktopPlumbingElevation(automaticRoom, { ...placed, position: solid })).toBeUndefined();
  const tap = placeCatalogDecor(mixer, automaticRoom, { x: 300, y: 125 }, 'mixer');
  expect(tap.z).toBe(auto.topZ);
  expect(worktopPlumbingElevation(automaticRoom, { ...tap, position: centre })).toBeUndefined();
  expect(worktopPlumbingElevation(automaticRoom, { ...tap, position: { x: 300, y: 455 }, orientation: 180 })).toBe(auto.topZ);

  const authored = { ...generated, cutouts: auto.cutouts, topZ: 930 };
  const authoredRoom = { ...automaticRoom, worktops: [authored] };
  const mounted = placeCatalogDecor(sink, authoredRoom, centre, 'sink');
  expect(mounted.z).toBe(930);
  expect(worktopMountedDecorElevations({ ...authoredRoom, decor: [mounted, { ...mounted, id: 'offset', z: 950 }] },
    [{ ...authored, topZ: 940 }])).toEqual(new Map([['sink', 940]]));
  expect(worktopPlumbingElevation({ ...authoredRoom, worktops: [{ ...authored, cutouts: [] }] }, mounted)).toBeUndefined();
});

it('diagnoses a low slab but excludes hidden slabs and unlinked thick millwork', () => {
  expect(worktopCabinetClearance(low, room)).toEqual({ fitTopZ: 872, overlapMm: 72, gapMm: 0 });
  expect(worktopCabinetClearance({ ...low, hidden: true }, room)).toBeUndefined();
  expect(worktopCabinetClearance({ ...low, thickness: 254 }, room)).toBeUndefined();
});

it('only follows cabinet height for generated linked elevations', () => {
  const taller = { ...cabinet, height: 780 };
  expect(refitLinkedWorktopElevations(room, 'a', taller)).toEqual([{ ...generated, topZ: 932 }]);
  for (const custom of [{ ...generated, topZ: 940 }, { ...generated, outlineLocked: true }, low]) {
    const customRoom = { ...room, worktops: [custom] };
    expect(refitLinkedWorktopElevations(customRoom, 'a', taller)).toBe(customRoom.worktops);
  }
});

it('detects partial slab contact and excludes edge-only contact', () => {
  const shifted = (x: number) => ({ ...low, polygon: low.polygon.map(p => ({ ...p, x: p.x + x })) });
  expect(worktopCabinetClearance(shifted(560), room)).toEqual({ fitTopZ: 872, overlapMm: 72, gapMm: 0 });
  expect(worktopCabinetClearance(shifted(620), room)).toBeUndefined();
});

it('replaces an automatic top only where the authored slab has stock over the cabinet', () => {
  const moved = { ...cabinet, x: 2000 };
  expect(worktopReplacesAutomaticTop(generated, cabinet)).toBe(true);
  expect(worktopReplacesAutomaticTop(generated, moved)).toBe(false);
  expect(worktopReplacesAutomaticTop({ ...generated, hidden: true }, cabinet)).toBe(false);
  const larger = buildWorktopFromModules([cabinet], { overhang: 100 })!;
  expect(worktopReplacesAutomaticTop({ ...low, ...larger, cutouts: [low.polygon] }, cabinet)).toBe(false);
  const opening = [{ x: 80, y: 80 }, { x: 520, y: 80 }, { x: 520, y: 500 }, { x: 80, y: 500 }];
  expect(worktopReplacesAutomaticTop({ ...low, cutouts: [opening] }, cabinet)).toBe(true);
  const side = { ...low, polygon: low.polygon.map(p => ({ ...p, x: p.x + 560 })) };
  expect(worktopReplacesAutomaticTop(side, cabinet)).toBe(false);
  expect(worktopReplacesAutomaticTop({ ...side, sourceModuleIds: ['a'] }, cabinet)).toBe(true);
});

it('ignores empty openings and links to cabinets that have moved away', () => {
  const larger = buildWorktopFromModules([cabinet], { overhang: 100 })!;
  expect(worktopCabinetClearance({ ...low, polygon: larger.polygon, cutouts: [low.polygon] }, room)).toBeUndefined();
  expect(worktopCabinetClearance(generated, { ...room, modules: [{ ...cabinet, x: 2000 }] })).toBeUndefined();
  const sinkOpening = [[{ x: 80, y: 80 }, { x: 520, y: 80 }, { x: 520, y: 500 }, { x: 80, y: 500 }]];
  expect(worktopCabinetClearance({ ...low, cutouts: sinkOpening }, room)?.overlapMm).toBe(72);
});

it('fits an authored slab to a shallow buffet while excluding wall cabinets', () => {
  const storage = { ...cabinet, height: 730, depth: 480 };
  const worktop = { ...low, topZ: 865, thickness: 30 };
  const upper: Module = { ...storage, type: 'wall', mountBottomMm: 905 };
  const buffet = { ...room, modules: [storage, upper] };
  expect(worktopCabinetClearance(worktop, buffet)).toEqual({ fitTopZ: 760, overlapMm: 0, gapMm: 105 });
  expect(worktopCabinetClearance({ ...worktop, topZ: 760 }, buffet)).toEqual({ fitTopZ: 760, overlapMm: 0, gapMm: 0 });
  expect(worktopCabinetClearance(worktop, { ...buffet, modules: [upper] })).toBeUndefined();
});

it('fits across a modeled waterfall return before lowering to the cabinets', () => {
  const returnPanel: Module = {
    ...cabinet, id: 'return', type: 'massing', x: -15, width: 25, height: 841,
  };
  const slabLeft = Math.min(...low.polygon.map(point => point.x));
  const island = { ...room, modules: [cabinet, returnPanel] };
  expect(worktopCabinetClearance({ ...low, topZ: 881 }, island)).toEqual({
    fitTopZ: 881, overlapMm: 0, gapMm: 0, modeledSupport: true,
  });
  expect(worktopCabinetClearance({ ...low, topZ: 886 }, island)).toEqual({
    fitTopZ: 881, overlapMm: 0, gapMm: 5, modeledSupport: true,
  });
  expect(worktopCabinetClearance({ ...low, topZ: 886 }, {
    ...room, modules: [cabinet, { ...returnPanel, x: slabLeft - returnPanel.width }],
  })).toEqual({ fitTopZ: 872, overlapMm: 0, gapMm: 14 });
  expect(worktopCabinetClearance({ ...low, topZ: 886 }, {
    ...room, modules: [cabinet, { ...returnPanel, excludedFromProduction: true }],
  })).toEqual({ fitTopZ: 872, overlapMm: 0, gapMm: 14 });
});

it('moves seated props and appliances only, with no guessing between two supports', () => {
  const bowl: DecorInstance = { id: 'bowl', catalogItemId: 'built-in:decor:studio-wooden-bowl-01',
    position: { x: 240, y: 240 }, z: 872, scale: 1, orientation: 0 };
  const hob = { ...bowl, id: 'hob', catalogItemId: 'built-in:decor:app-hob-4' };
  const occupied = { ...generated, cutouts: [[{ x: 200, y: 200 }, { x: 300, y: 200 },
    { x: 300, y: 300 }, { x: 200, y: 300 }]] };
  const decor = [bowl, hob, { ...bowl, id: 'offset', z: 908 },
    { ...bowl, id: 'fridge', catalogItemId: 'built-in:decor:app-fridge-2d' }];
  expect(worktopMountedDecorElevations({ ...room, decor }, [{ ...generated, topZ: 932 }]))
    .toEqual(new Map([['bowl', 932], ['hob', 932]]));
  expect(worktopMountedDecorElevations({ ...room, decor, worktops: [occupied] }, [{ ...occupied, topZ: 932 }]))
    .toEqual(new Map([['hob', 932]]));
  expect(worktopMountedDecorElevations({ ...room, decor, worktops: [generated, { ...generated, id: 'other' }] },
    [{ ...generated, topZ: 932 }]).size).toBe(0);
});
