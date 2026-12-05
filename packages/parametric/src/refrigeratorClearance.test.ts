import { expect, it } from 'vitest';
import type { DecorInstance, Space } from '@lamna/types';
import { refrigeratorWorktopConflicts } from './refrigeratorClearance.js';

const rect = (x: number, y: number, u: number, v: number) =>
  [{x,y},{x:u,y},{x:u,y:v},{x,y:v}];
const slab: NonNullable<Space['worktops']>[number] = {
  id:'counter', polygon:rect(0,0,1500,700), material:'Quartz', topZ:900,
  thickness:40, edgeProfile:'square', overhang:20,
};
const room: Space = {id:'r', name:'Kitchen', walls:[], modules:[], worktops:[slab]};
const fridge: DecorInstance = {id:'f',catalogItemId:'built-in:decor:app-fridge-2d',position:{x:900,y:410},z:0,scale:1,orientation:0};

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
