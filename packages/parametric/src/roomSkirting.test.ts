import type { Space } from '@lamna/types';
import { expect, it } from 'vitest';
import { roomSkirting } from './roomSkirting.js';

it('runs along the inside face and stops on both sides of a door, including on a reversed wall', () => {
  const vertices = [{x:0,y:0},{x:4200,y:0},{x:4200,y:3200},{x:0,y:3200}];
  const walls = vertices.map((start,i) => ({id:'wall'+i, start, end:vertices[(i+1)%4]!, thickness:150, height:2700}));
  const doors = [{ id:'door', wallId:'wall0', position:900, width:800, height:2100 }] as Space['doors'];
  expect(roomSkirting({ walls, doors })).toEqual([]);
  const setting = {heightMm:100,color:'#e8ded4'};
  const strips = roomSkirting({ walls, doors, wallSkirting:setting });
  const low = strips.filter(strip => strip.key.startsWith('skirting-wall0-') && strip.depth === 12);
  expect(low.map(s => [s.x, s.x+s.width, s.z])).toEqual([[0,900,75],[1700,4200,75]]);
  const otherWay = walls.map(w => ({...w, start:w.end, end:w.start}));
  const reversed = roomSkirting({walls:otherWay, wallSkirting:setting});
  expect(reversed.find(s => s.key.startsWith('skirting-wall0-'))!.z).toBeCloseTo(75);
});

it('keeps a continuous strip below raised windows and leaves the door opening clear', () => {
  const vertices = [{x:0,y:0},{x:4200,y:0},{x:4200,y:3200},{x:0,y:3200}];
  const walls = vertices.map((start,i) => ({id:'wall'+i, start, end:vertices[(i+1)%4]!, thickness:150, height:2700}));
  const windows = [
    { id:'raised', wallId:'wall0', position:400, width:1000, height:1300, sillHeight:900 },
    { id:'low', wallId:'wall0', position:2800, width:1000, height:1300, sillHeight:50 },
  ] as Space['windows'];
  const doors = [{ id:'door', wallId:'wall0', position:1600, width:900, height:2100 }] as Space['doors'];
  const strips = roomSkirting({ walls, windows, doors, wallSkirting:{heightMm:100,color:'#e8ded4'} });
  const low = strips.filter(strip => strip.key.startsWith('skirting-wall0-') && strip.depth === 12);
  expect(low.map(strip => [strip.x, strip.x + strip.width, strip.height])).toEqual([
    [0,1600,97], [2500,2800,97], [2800,3800,47], [3800,4200,97],
  ]);
});
