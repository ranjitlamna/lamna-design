import { expect, it } from 'vitest';
import type { DecorInstance, Module, Space } from '@lamna/types';
import { worktopMountedDecorElevations } from './decorPlacement.js';
import { buildWorktopFromModules, worktopCabinetClearance } from './worktop.js';

const cabinet: Module = { id: 'a', type: 'base', x: 0, y: 0, height: 720, width: 600,
  depth: 580, thick: 18, shelves: 0, drawers: 0, material: 'white' };
const generated = { ...buildWorktopFromModules([cabinet], { thickness: 40 })!, id: 'slab', sourceModuleIds: ['a'] };
const room: Space = { id: 'r', name: 'Kitchen', walls: [], modules: [cabinet], worktops: [generated] };
const low = { ...generated, topZ: 800, sourceModuleIds: undefined };

it('diagnoses a low slab but excludes hidden slabs and unlinked thick millwork', () => {
  expect(worktopCabinetClearance(low, room)).toEqual({ fitTopZ: 872, overlapMm: 72 });
  expect(worktopCabinetClearance({ ...low, hidden: true }, room)).toBeUndefined();
  expect(worktopCabinetClearance({ ...low, thickness: 254 }, room)).toBeUndefined();
});

it('detects partial slab contact and excludes edge-only contact', () => {
  const shifted = (x: number) => ({ ...low, polygon: low.polygon.map(p => ({ ...p, x: p.x + x })) });
  expect(worktopCabinetClearance(shifted(560), room)).toEqual({ fitTopZ: 872, overlapMm: 72 });
  expect(worktopCabinetClearance(shifted(620), room)).toBeUndefined();
});

it('ignores empty openings and links to cabinets that have moved away', () => {
  const larger = buildWorktopFromModules([cabinet], { overhang: 100 })!;
  expect(worktopCabinetClearance({ ...low, polygon: larger.polygon, cutouts: [low.polygon] }, room)).toBeUndefined();
  expect(worktopCabinetClearance(generated, { ...room, modules: [{ ...cabinet, x: 2000 }] })).toBeUndefined();
  const sinkOpening = [[{ x: 80, y: 80 }, { x: 520, y: 80 }, { x: 520, y: 500 }, { x: 80, y: 500 }]];
  expect(worktopCabinetClearance({ ...low, cutouts: sinkOpening }, room)?.overlapMm).toBe(72);
});

it('moves seated props and appliances only, with no guessing between two supports', () => {
  const bowl: DecorInstance = { id: 'bowl', catalogItemId: 'built-in:decor:acc-bowl',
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
