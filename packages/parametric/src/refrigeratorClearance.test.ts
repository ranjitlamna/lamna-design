import { expect, it } from 'vitest';
import type { DecorInstance, Module, Space } from '@lamna/types';
import { refrigeratorWorktopConflicts } from './refrigeratorClearance.js';
import { modulePlanPoint } from './planDrawScale.js';

const rect = (x: number, y: number, u: number, v: number) =>
  [{x,y},{x:u,y},{x:u,y:v},{x,y:v}];
const slab: NonNullable<Space['worktops']>[number] = {
  id:'counter', polygon:rect(0,0,1500,700), material:'Quartz', topZ:900,
  thickness:40, edgeProfile:'square', overhang:20,
};
const room: Space = {id:'r', name:'Kitchen', walls:[], modules:[], worktops:[slab]};
const fridge: DecorInstance = {id:'f',catalogItemId:'built-in:decor:app-fridge-2d',position:{x:900,y:410},z:0,scale:1,orientation:0};
const base: Module = { id: 'base', type: 'base', x: 1000, y: 1000, width: 600,
  depth: 580, height: 720, thick: 18, shelves: 0, drawers: 0, material: 'white' };

it('finds a real crossing at the slab height, including a rotated appliance', () => {
  expect(refrigeratorWorktopConflicts(room, fridge)).toEqual(['counter']);
  expect(refrigeratorWorktopConflicts(room, {...fridge, orientation:90})).toEqual(['counter']);
  expect(refrigeratorWorktopConflicts(room, {...fridge, position:{x:2000,y:410}})).toEqual([]);
});

it('allows an actual through-cut, hidden stock, and vertical clearance', () => {
  const cut = {...slab, polygon:rect(0,0,1900,1100),cutouts:[rect(520,10,1280,865)]};
  expect(refrigeratorWorktopConflicts({...room,worktops:[cut]},fridge)).toEqual([]);
  expect(refrigeratorWorktopConflicts({...room,worktops:[{...slab,hidden:true}]},fridge)).toEqual([]);
  expect(refrigeratorWorktopConflicts(room,{...fridge,z:900})).toEqual([]);
  expect(refrigeratorWorktopConflicts(room,{...fridge,catalogItemId:'built-in:decor:app-hob-4'})).toEqual([]);
});

it.each([0, 90])('uses solid automatic stock at %i degrees, including profiles and cutouts', orientation => {
  const crossing = { ...fridge, position: modulePlanPoint({ ...base, orientation }, 300, 290), orientation };
  for (const edgeProfile of [undefined, 'bullnose'] as const) {
    const module = { ...base, orientation, countertopSpec: { material: 'Quartz', thickness: 40, edgeProfile } };
    const automatic = { ...room, modules: [module], worktops: [] };
    expect(refrigeratorWorktopConflicts(automatic, crossing)).toEqual(['automatic-countertop-base']);
    expect(refrigeratorWorktopConflicts(automatic, { ...crossing, z: 872 })).toEqual([]);
    expect(refrigeratorWorktopConflicts({ ...automatic, modules: [{ ...module, hidden: true }] }, crossing)).toEqual([]);
    expect(refrigeratorWorktopConflicts({ ...automatic, modules: [{ ...module, excludedFromProduction: true }] }, crossing)).toEqual([]);
    const opening = { ...module, worktopCutout: {
      reference: 'Opening', leftMm: 70, backMm: 60, width: 460, depth: 460, radiusMm: 0,
    } };
    const small = { ...crossing, scale: .4, z: 600 };
    expect(refrigeratorWorktopConflicts(automatic, small)).toEqual(['automatic-countertop-base']);
    expect(refrigeratorWorktopConflicts({ ...automatic, modules: [opening] }, small)).toEqual([]);
  }
});

it('keeps both automatic corner legs and leaves the notch clear', () => {
  const corner: Module = { ...base, width: 900, depth: 900, orientation: 90,
    catalogItemId: 'built-in:cab:kcorn-base-magic-900x720x900-magic' };
  const cornerRoom = { ...room, modules: [corner], worktops: [] };
  const at = (x: number, y: number) => refrigeratorWorktopConflicts(cornerRoom, {
    ...fridge, position: modulePlanPoint(corner, x, y), scale: .25, z: 650, orientation: 90,
  });
  expect(at(745, 300)).toEqual(['automatic-countertop-base']);
  expect(at(300, 745)).toEqual(['automatic-countertop-base']);
  expect(at(745, 745)).toEqual([]);
});
