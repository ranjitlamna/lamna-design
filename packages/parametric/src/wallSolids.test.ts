import { describe, expect, it } from 'vitest';
import type { Door, Wall } from '@lamna/types';
import { cabinetCeilingIssue, cabinetConflicts } from './layoutConflicts.js';
import { computeSection, sectionWallCuts } from './sections.js';
import { wallSolids } from './wallSolids.js';
import { doorSwingGeometry } from './doorSwing.js';
import { autoDimensionWall } from './autoDim.js';
const wall: Wall = { id: 'w', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150, height: 2700 };
const door: Door = { id: 'd', wallId: 'w', position: 100, width: 900, height: 2100 };
describe('opening geometry', () => {
  it('keeps only the traversed layers when an oblique section stops inside the wall', () => {
    const layered = { ...wall, thickness: 120, layers: [
      { material: 'Plaster', thickness: 20 }, { material: 'Brick', thickness: 85 }, { material: 'Skim', thickness: 15 },
    ] };
    const cuts = sectionWallCuts({ x: 400, y: -100 }, { x: 500, y: 0 }, [layered]);
    expect(cuts.map(c => c.layerIndex)).toEqual([0, 1]);
    expect(cuts[0]!.to - cuts[0]!.from).toBeCloseTo(20 * Math.SQRT2);
    expect(cuts[1]!.to - cuts[1]!.from).toBeCloseTo(40 * Math.SQRT2);
  });
  it('cuts an oblique section through sill and lintel and clips at the section endpoint', () => {
    const window = { ...door, sillHeight: 900, height: 1100 };
    const cuts = sectionWallCuts({ x: 300, y: -200 }, { x: 500, y: 0 }, [wall], [], [window]);
    expect(cuts.map(c => [c.bottom, c.top])).toEqual([[0, 900], [2000, 2700]]);
    for (const c of cuts) expect(c.to - c.from).toBeCloseTo(75 * Math.SQRT2);
  });
  it('restores the wall and omits opening dimensions for withdrawn doors and windows', () => {
    const doors = [{ ...door, hidden: true }];
    const windows = [{ ...door, id: 'withdrawn-window', position: 2000, hidden: true }];
    expect(wallSolids(wall, doors, windows)).toEqual(wallSolids(wall, [], []));
    expect(autoDimensionWall(wall, doors, windows)).toEqual(autoDimensionWall(wall));
  });
  it('checks only the modeled bulkhead footprint and allows a flush cabinet', () => {
    const cabinet = { id: 'upper', type: 'wall' as const, x: 500, y: 100, width: 800, depth: 350,
      height: 650, mountBottomMm: 1800, thick: 18, shelves: 1, drawers: 0, material: 'White' };
    const ceiling = { enabled: true, dropMm: 300,
      polygon: [{x:1200,y:0},{x:1800,y:0},{x:1800,y:600},{x:1200,y:600}] };
    const room = { id: 'r', name: 'Kitchen', walls: [wall], modules: [cabinet], falseCeiling: ceiling };
    expect(cabinetCeilingIssue(room,cabinet)).toContain('by 50 mm');
    expect(cabinetCeilingIssue(room,{ ...cabinet, hidden: true })).toContain('by 50 mm');
    expect(cabinetCeilingIssue(room,{ ...cabinet, mountBottomMm: 1750 })).toBeUndefined();
    expect(cabinetCeilingIssue(room,{ ...cabinet, x: 400 })).toBeUndefined();
    expect(cabinetCeilingIssue({ ...room, falseCeiling: { ...ceiling, enabled: false } }, cabinet)).toBeUndefined();
    const section = computeSection({ id: 'cut', start: {x:600,y:200}, end: {x:900,y:200}, viewDirection:'right' },
      [wall], [cabinet]);
    expect(section.moduleSegments).toEqual([{moduleId:'upper', at:{x:750,y:200}, bottom:1800, top:2450, thicknessAlongCut:300}]);
  });
  it('keeps a clerestory and a doorway at the same station open with a solid mullion', () => {
    const spans = wallSolids(wall, [door], [{ ...door, id: 'window', height: 220, sillHeight: 2300 }]);
    expect(spans.filter(s => s.x === 100).map(s => [s.bottom, s.height])).toEqual([[2100,200],[2520,180]]);
  });
  it('flags a cabinet obstructing only the operating sector and honours an outward swing', () => {
    const cabinet = {id:'c', type:'base' as const, x:280, y:200, width:200, depth:200, height:720, thick:18, drawers:0, shelves:0, material:'White'};
    const room = {id:'r',name:'room',walls:[wall],modules:[cabinet],doors:[door]};
    expect(cabinetConflicts(room,cabinet)).toContain('c obstructs door swing d');
    expect(cabinetConflicts({...room,doors:[{...door,swingDirection:'out'}]},cabinet)).toEqual([]);
  });
  it('reverses the leaf with handing and opens outward on request', () => {
    expect(doorSwingGeometry(door, wall, [wall]).tip.y).toBeCloseTo(900);
    expect(doorSwingGeometry({ ...door, swingDirection:'out' }, wall, [wall]).tip.y).toBeCloseTo(-900);
    expect(doorSwingGeometry({ ...door, swingDirection:'right' }, wall, [wall]).hinge.x).toBe(1000);
  });
});
