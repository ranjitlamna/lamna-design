import { describe, expect, it } from 'vitest';
import type { Space, Wall } from '@lamna/types';
import { openingPlacementError, wallPlanBand, wallSetout, windowPositionWithinWall } from './openingSetout.js';
import { drawingPlanExtents } from './planDrawScale.js';
import { rectangleLockTargets } from './surveyBasis.js';

const wall = (id: string, x: number, y: number, u: number, v: number, thickness: number): Wall =>
  ({ id, start: { x, y }, end: { x: u, y: v }, height: 2700, thickness });
const walls = [wall('A', 0,0,4000,0,120), wall('B',4000,0,4000,3000,300),
  wall('C',4000,3000,0,3000,120), wall('D',0,3000,0,0,200)];
describe('opening set-out', () => {
  it('prints actual inside and outside returns and square jambs at the two window stations', () => {
    expect(wallPlanBand(walls[0]!, walls)).toEqual([{x:100,y:60},{x:3850,y:60},{x:4150,y:-60},{x:-100,y:-60}]);
    expect(wallPlanBand(walls[0]!, walls, 2322.5, 3522.5)).toEqual([
      {x:2322.5,y:60},{x:3522.5,y:60},{x:3522.5,y:-60},{x:2322.5,y:-60}]);
    expect(drawingPlanExtents({ walls, modules:[] })).toEqual({ minX:-100,minY:-60,width:4250,height:3120 });
  });
  it('takes the actual return faces, independent of ordering and direction', () => {
    expect(wallSetout(walls[0]!, [walls[2]!,walls[0]!,walls[3]!,walls[1]!])).toEqual({ start: 100, end: 3850, datum: 'Inside faces' });
    const reversed = walls.map(w => ({ ...w, start:w.end, end:w.start }));
    expect(wallSetout(reversed[0]!, reversed)).toEqual({ start: 150, end: 3900, datum: 'Inside faces' });
    expect(rectangleLockTargets(walls)).toMatchObject({ insideWidth:3750, insideDepth:2880 });
  });
  it('intersects oblique return faces and avoids imaginary faces on an open chain', () => {
    const skew = [walls[0]!,walls[1]!,wall('C',4000,3000,-1000,3000,120),wall('D',-1000,3000,0,0,200)];
    expect(wallSetout(skew[0]!,skew).start).toBeCloseTo((100*Math.sqrt(10)-60)/3,6);
    expect(wallSetout(skew[0]!,skew.slice(0,2))).toEqual({ start:0,end:4000,datum:'Wall axis' });
    expect(rectangleLockTargets(skew)).toBeNull();
  });
  it('detects a window intersecting a door and permits a transom above it', () => {
    const door = { id:'entry',wallId:'A',position:300,width:800,height:2000 };
    const room: Space = { id:'r', name:'Kitchen',walls,modules:[],doors:[door] };
    const win={ ...door, id:'upper',height:400,sillHeight:1800 };
    expect(openingPlacementError(room,win,'window')).toContain('overlaps door');
    expect(openingPlacementError(room,{ ...win,sillHeight:2000 },'window')).toBeUndefined();
    expect(openingPlacementError(room,{ ...win,sillHeight:2510 },'window')).toContain('wall height');
    expect(openingPlacementError(room,{ ...win,position:3900 },'window')).toContain('host wall');
  });
  it('moves a clipped window inside the return faces while retaining its full width', () => {
    const window = { id: 'window', wallId: 'A', position: 3300, width: 1200, height: 1100, sillHeight: 1000 };
    const room: Space = { id: 'r', name: 'Kitchen', walls, modules: [], windows: [window] };
    const span = wallSetout(walls[0]!, walls);
    expect(windowPositionWithinWall(room, window, span)).toBe(2650);
    expect(windowPositionWithinWall(room, { ...window, position: 0 }, span)).toBe(100);
    expect(windowPositionWithinWall(room, { ...window, position: 2650 }, span)).toBeUndefined();
    expect(windowPositionWithinWall(room, { ...window, width: 3900 }, span)).toBeUndefined();
    const door = { id: 'door', wallId: 'A', position: 2100, width: 700, height: 2000 };
    expect(windowPositionWithinWall({ ...room, doors: [door] }, window, span)).toBeUndefined();
  });
});
