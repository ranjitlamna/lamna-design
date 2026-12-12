import { describe, expect, it } from 'vitest';
import { WallTreatmentSchema } from '@lamna/types';
import type { Door, Wall } from '@lamna/types';
import { cabinetCeilingIssue, cabinetConflicts } from './layoutConflicts.js';
import { computeSection, sectionWallCuts } from './sections.js';
import { doorPresentationParts, openingArchMasonry, openingInfill, openingTrim, wallFinishSlices, wallJointChords, wallSolidChords, wallSolids } from './wallSolids.js';
import { doorSwingGeometry } from './doorSwing.js';
import { autoDimensionWall } from './autoDim.js';
const wall: Wall = { id: 'w', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150, height: 2700 };
const door: Door = { id: 'd', wallId: 'w', position: 100, width: 900, height: 2100 };

it('preserves saved laminate sheen without changing cladding coverage or sample dimensions', () => {
  const laminate = { id: 150, name: 'Fine Touch 701 SF', sampleWidthMm: 1220, sampleHeightMm: 2440 };
  const source = WallTreatmentSchema.parse({ wallId: wall.id, insideLaminate: laminate });
  const gloss = WallTreatmentSchema.parse({ ...source, insideLaminate: { ...laminate, sheen: 'gloss' } });
  const slices = (treatment: typeof source) => wallSolidChords(wall, [door], [])
    .flatMap(part => wallFinishSlices(part, wall, [treatment]));
  const prior = slices(source);
  expect(prior.length).toBeGreaterThan(1);
  expect(slices(gloss)).toEqual(prior.map(face => ({ ...face, laminate: { ...face.laminate, sheen: 'gloss' } })));
});
it('carries zero plaster colour variation across opening chords and coloured faces', () => {
  const treatment = WallTreatmentSchema.parse({ wallId: wall.id, paintSheen: 'fine-plaster',
    inside: { paintColor: '#e4e1dc' }, plasterVariationPercent: 0 });
  const parts = wallSolidChords(wall, [door], []);
  const surfaces = parts.flatMap(part => wallFinishSlices(part, wall, [treatment]));
  expect(surfaces.length).toBeGreaterThan(1);
  expect(surfaces.every(face => face.plasterVariationPercent === 0)).toBe(true);
  const matte = parts.flatMap(part => wallFinishSlices(part, wall, [{ ...treatment, paintSheen: 'matte' }]));
  expect(matte.every(face => !('plasterVariationPercent' in face))).toBe(true);
});
it('closes a narrow aligned joint without filling a doorway that reaches it', () => {
  const next: Wall = { ...wall, id:'b', end: {x:4001.8,y:0}, start: {x:6000,y:0}, height:2400 };
  const joint = wallJointChords([wall,next],[],[]);
  expect(joint).toHaveLength(1);
  expect(joint[0]).toMatchObject({wallId:'w',jointWithWallId:'b',x:4000,z:0,bottom:0,height:2400,thickness:150});
  expect(joint[0]!.length).toBeCloseTo(1.8);
  const atEnd = {...door,position:3100};
  expect(wallJointChords([wall,next],[atEnd],[])[0]).toMatchObject({bottom:2100,height:300});
  expect(wallJointChords([wall,{...next,hidden:true}],[],[])).toEqual([]);
  expect(wallJointChords([wall,{...next,end:{x:4002.1,y:0}}],[],[])).toEqual([]);
  expect(wallJointChords([wall,{...next,shape:'arc',arc:{bulge:500}}],[],[])).toEqual([]);
  expect(wallJointChords([wall,{...next,start:{x:4001.8,y:1900}}],[],[])).toEqual([]);
});
describe('opening geometry', () => {
  it('keeps the original flush door and fits a recessed field and both levers on a rotated door', () => {
    const host = { ...wall, end: { x: 0, y: 4000 } };
    expect(doorPresentationParts(host, door)).toEqual([openingInfill(host, door, 'door')]);
    const configured: Door = { ...door, presentationStyle: 'recessed-panel', leverFinish: 'brushed-steel',
      presentationColor: '#f0ede6', swingDirection: 'right' };
    const parts = doorPresentationParts(host, configured);
    expect(parts).toHaveLength(11);
    expect(parts.find(p => p.key.endsWith('recessed-field'))).toMatchObject({ depth: 22, color: '#f0ede6' });
    const grips = parts.filter(part => part.key.includes('lever-grip'));
    expect(grips.map(p => p.z + p.depth / 2)).toEqual([232, 232]);
    expect(grips[0]!.x + grips[0]!.width / 2).toBeCloseTo(55);
    expect(grips[1]!.x + grips[1]!.width / 2).toBeCloseTo(-55);
    expect(wallSolids(host, [configured], [])).toEqual(wallSolids(host, [door], []));
  });
  it('applies a chosen door veneer to the leaf without changing the hardware or rough opening', () => {
    for (const presentationStyle of ['flush', 'recessed-panel'] as const) {
      const input = { ...door, presentationStyle, leverFinish: 'brushed-steel' as const, presentationColor: '#805438' };
      const timber = { ...input, presentationFinish: 'wood-veneer' as const };
      const original = doorPresentationParts(wall, input);
      const parts = doorPresentationParts(wall, timber);
      expect(parts).toEqual(original.map(p => p.key.includes('-lever-') ? p
        : { ...p, materialName: 'stained-teak-veneer', roughness: .44, metallic: 0 }));
      expect(wallSolids(wall, [timber], [])).toEqual(wallSolids(wall, [input], []));
      expect(doorPresentationParts(wall, { ...timber, presentationFinish: 'solid-colour' })).toEqual(original);
    }
  });
  it('unions the overlapping casings and jambs of adjoining windows along a rotated wall', () => {
    const host = { ...wall, end: { x: 0, y: 5000 } };
    const first = { ...door, id: 'a', position: 200, width: 1200, height: 1600, sillHeight: 800 };
    const next = { ...first, id: 'b', position: 1440 };
    const trim = openingTrim(host, [], [next, first]);
    expect(trim.filter(p => p.key.endsWith('-head'))).toHaveLength(1);
    const head = trim.find(p => p.key.endsWith('-head'))!;
    expect(head.width).toBe(2540);
    expect(head.z + head.depth/2).toBe(1420);
    expect(trim.find(p => p.key === 'a-right')?.width).toBeCloseTo(90);
    expect(trim.filter(p => p.key.endsWith('seal-left'))).toHaveLength(2);
    const separated = openingTrim(host, [], [first, { ...next, position: 1600 }]);
    expect(separated.filter(p => p.key.endsWith('-head'))).toHaveLength(2);
  });
  it('fits glazing between horizontal rails and seals on a rotated frame', () => {
    const host = { ...wall, end: { x: 0, y: 4000 } };
    const win = { ...door, width: 1000, height: 800, sillHeight: 900, frameThickness: 60 };
    const pane = openingInfill(host, win, 'window');
    expect(pane).toMatchObject({ width: 940, height: 740, y: 1300, rotation: 90 });
    const trim = openingTrim(host, [], [win]);
    const rail = trim.find(p => p.key.endsWith('bottom-rail'))!;
    expect(rail.y + rail.height/2).toBe(pane.y - pane.height/2);
    const seal = trim.find(p => p.key.endsWith('seal-left'))!;
    expect(seal.x + seal.width/2).toBeCloseTo(0);
    expect(seal.z + seal.depth/2 - seal.width/2).toBeCloseTo(130);
    const frameless = { ...win, frameThickness: 0 };
    expect(openingInfill(host, frameless, 'window').height).toBe(800);
    expect(openingTrim(host, [], [frameless]).some(p => /seal-|rail$/.test(p.key))).toBe(false);
  });
  it('curves the masonry, glass and frame together on a rotated host', () => {
    const host = { ...wall, end: { x: 0, y: 4000 } };
    const rect = { ...door, width: 1400, height: 1800, sillHeight: 700, frameThickness: 60 };
    const window = { ...rect, archRise: 450, glazingColumns: 4, glazingRows: 3 };
    const pane = openingInfill(host, window, 'window');
    const caps = openingArchMasonry(host, window);
    const trim = openingTrim(host, [], [window], '#515558', 'satin');
    const head = trim.find(part => part.key.endsWith('-arch-head'));
    const solidSegments = [pane.previewGeometry!, ...caps.map(cap => cap.geometry), head?.geometry];
    for (const geometry of solidSegments) {
      expect(geometry).toBeDefined();
      const { index, positions } = geometry!;
      const edges = new Map<string, number>();
      for (let i = 0; i < index.length; i += 3) {
        const vertices = index.slice(i,i+3);
        expect(new Set(vertices).size).toBe(3);
        for (const [j, a] of vertices.entries()) {
          const b = vertices[(j+1) % 3]!;
          expect(3 * Math.max(a,b)).toBeLessThan(positions.length);
          const key = [Math.min(a,b), Math.max(a,b)].join(':');
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      }
      expect([...edges.values()].every(count => count === 2)).toBe(true);
    }
    for (const { geometry } of caps) {
      const { positions, index, cornerNormals } = geometry;
      expect(cornerNormals).toHaveLength(index.length * 3);
      const crownDirections: number[][] = [];
      for (const [corner, vertex] of index.entries()) {
        const normal = cornerNormals!.slice(corner * 3, corner * 3 + 3);
        expect(Math.hypot(...normal)).toBeCloseTo(1);
        const face = Math.floor(corner / 3) * 3;
        const followsArc = index.slice(face, face + 3).some(i => positions[i * 3 + 1]! < .9);
        if (positions[vertex * 3] === 0 && normal[2] === 0 && followsArc) crownDirections.push(normal);
      }
      expect(crownDirections.length).toBeGreaterThan(0);
      for (const [x, y, z] of crownDirections) {
        expect(x).toBeCloseTo(0);
        expect(y).toBeCloseTo(-1);
        expect(z).toBe(0);
      }
    }
    expect(head?.geometry?.cornerNormals).toHaveLength(head!.geometry!.index.length * 3);
    expect(pane.geometry?.cornerNormals).toBeUndefined();
    expect(caps).toHaveLength(2);
    expect(caps.every(cap => cap.rotation === 90 && cap.depth === 150)).toBe(true);
    expect(head).toMatchObject({ rotation: 90, roughness: .4, color: '#515558' });
    expect(trim.some(part => part.key === window.id+'-head')).toBe(false);
    expect(trim.find(part => part.key === window.id+'-left')).toMatchObject({ height: 1350, width: 30 });
    expect(pane.geometry?.positions.filter((_,i) => i%3===2).every(z => z === 0)).toBe(true);
    expect(openingArchMasonry(host, rect)).toEqual([]);
    expect(openingInfill(host, rect, 'window').geometry).toBeUndefined();
    expect(wallSolids(host, [], [window])).toEqual(wallSolids(host, [], [rect]));
  });
  it('fits divided glazing bars to both pane faces without changing the glass or frame', () => {
    const host = { ...wall, end: { x: 0, y: 4000 } };
    const win = { ...door, width: 1000, height: 800, sillHeight: 900, frameThickness: 60 };
    const grid = { ...win, glazingColumns: 2, glazingRows: 3 };
    const trim = openingTrim(host, [], [grid], '#515558', 'satin');
    const bars = trim.filter(part => part.key.includes('-glazing-bar-'));
    expect(bars).toHaveLength(10);
    expect(trim.filter(part => !bars.includes(part))).toEqual(openingTrim(host, [], [win], '#515558', 'satin'));
    expect(openingInfill(host, grid, 'window')).toEqual(openingInfill(host, win, 'window'));
    for (const bar of bars) {
      expect(Math.abs(bar.x + bar.width/2) - bar.depth/2).toBeCloseTo(3);
      expect(bar).toMatchObject({ rotation: 90, color: '#515558', roughness: .4 });
    }
    const row = bars.filter(part => part.key.includes('-glazing-bar-1-row-1-'));
    expect(row.reduce((span, bar) => span + bar.width, 0) + 26 + 2*5).toBe(940);
    const wider = { ...grid, glazingBarWidth: 48 };
    const wideTrim = openingTrim(host, [], [wider], '#515558', 'satin');
    const wideBars = wideTrim.filter(part => part.key.includes('-glazing-bar-'));
    expect(wideBars.filter(bar => bar.key.includes('-column-')).every(bar => bar.width === 48)).toBe(true);
    expect(wideBars.filter(bar => bar.key.includes('-row-')).every(bar => bar.height === 48)).toBe(true);
    expect(wideTrim.filter(part => !wideBars.includes(part))).toEqual(trim.filter(part => !bars.includes(part)));
    expect(openingInfill(host, wider, 'window')).toEqual(openingInfill(host, grid, 'window'));
    expect(openingTrim(host, [], [{ ...grid, frameThickness: 0 }]).some(part => part.key.includes('-glazing-bar-'))).toBe(false);
  });
  it('changes the window casing and rails without repainting the door, sill or seal', () => {
    const win = { ...door, id: 'win', position: 1600, width: 1000, height: 800, sillHeight: 900 };
    const baseline = openingTrim(wall, [door], [win]);
    const painted = openingTrim(wall, [door], [win], '#515558');
    expect(painted).toEqual(baseline.map(part => /^win-(left|right|head|bottom-rail|top-rail)$/.test(part.key)
      ? { ...part, color: '#515558' } : part));
    expect(painted.filter(part => part.color === '#515558')).toHaveLength(5);
  });
  it('applies window sheen to the frame with the glass, seal and trim geometry unchanged', () => {
    const win = { ...door, id: 'win', position: 1600, width: 1000, height: 800, sillHeight: 900 };
    const stock = openingTrim(wall, [door], [win], '#515558');
    const gloss = openingTrim(wall, [door], [win], '#515558', 'gloss');
    expect(gloss).toEqual(stock.map(part => /^win-(left|right|head|bottom-rail|top-rail)$/.test(part.key)
      ? { ...part, roughness: .22 } : part));
    expect(gloss.filter(part => part.roughness !== undefined)).toHaveLength(5);
  });
  it('carries door thickness and window sill into both presentation views on a rotated wall', () => {
    const host = { ...wall, end: { x: 0, y: 4000 } };
    const leaf = openingInfill(host, { ...door, thickness: 35 }, 'door');
    expect(leaf).toMatchObject({ kind: 'door', rotation: 90, depth: 35, y: 1050, width: 840 });
    expect(leaf.z + leaf.depth / 2).toBeCloseTo(550);
    expect(openingInfill(host, { ...door, sillHeight: 700, height: 1000 }, 'window').y).toBe(1200);
  });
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
