import { expect, it } from 'vitest';
import type { FloorTiling } from '@lamna/types';
import { floorTileSetout, tileJointOrigin } from './floorTileSetout.js';
import { patternedFloorTiles, patternedTileIssue } from './patternedFloorTiles.js';

const area: FloorTiling = {
  id: 'entry', polygon: [{ x:0,y:0 },{ x:1200,y:0 },{ x:1200,y:900 },{ x:0,y:900 }],
  tileWidth:595, tileHeight:295, grout:5, color:'#bbbbbb', origin:{ x:100,y:150 }, pattern:'running-bond',
};

it('preserves all joint endpoints when a designer rotates the entire layout', () => {
  const turn = (p: {x:number;y:number}) => ({ x: -p.y, y:p.x });
  const a = floorTileSetout(area);
  const b = floorTileSetout({ ...area, origin:turn(area.origin!), polygon:area.polygon.map(turn), rotation:90 });
  expect(b.lines.length).toEqual(a.lines.length);
  a.lines.forEach((line,i) => line.forEach((p,j) => {
    expect(b.lines[i]![j]!.x).toBeCloseTo(-p.y,6);
    expect(b.lines[i]![j]!.y).toBeCloseTo(p.x,6);
  }));
});

it('retains the historical grid datum for an older rectangle', () => {
  expect(tileJointOrigin({ ...area,origin:undefined })).toEqual({ x:-150,y:-300 });
});

it.each([['herringbone', 625, 199], ['basket-weave', 600, 300], ['hexagon', 430, 344]] as const)(
  'tessellates %s across a rotated concave zone without grout and projects usable joints',
  (pattern, tileWidth, tileHeight) => {
    const polygon = [{ x: 0, y: 0 }, { x: 2400, y: 0 }, { x: 2400, y: 1200 },
      { x: 1200, y: 1200 }, { x: 1200, y: 2200 }, { x: 0, y: 2200 }];
    const tile: FloorTiling = { ...area, polygon, pattern, tileWidth, tileHeight, rotation: 29, grout: 0 };
    const origin = tileJointOrigin(tile);
    const mesh = patternedFloorTiles(tile, origin, true);
    expect(mesh.issue).toBeUndefined();
    expect(mesh.indices.length).toBeGreaterThan(15);
    let coverage = 0;
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = mesh.indices.slice(i, i + 3).map(index => index * 2);
      const points = mesh.positions;
      const cross = (points[b!]! - points[a!]!) * (points[c! + 1]! - points[a! + 1]!)
        - (points[b! + 1]! - points[a! + 1]!) * (points[c!]! - points[a!]!);
      expect(cross).toBeLessThanOrEqual(1e-6);
      coverage -= cross / 2;
    }
    expect(coverage).toBeCloseTo(2400 * 1200 + 1200 * 1000, 4);
    expect(floorTileSetout(tile).lines.length).toBeGreaterThan(12);
  },
);

it('rejects a same-size basket rather than filling it with a surrogate pattern', () => {
  const invalid: FloorTiling = { ...area, pattern: 'basket-weave', tileWidth: 600, tileHeight: 600 };
  expect(patternedTileIssue(invalid)).toMatch(/Basket-weave needs/);
  expect(floorTileSetout(invalid).lines).toEqual([]);
});

it.each([['herringbone',299,74],['basket-weave',299,74],['hexagon',430,344]] as const)(
  'preserves the %s texture coordinates on unchanged tile vertices as the boundary is trimmed',
  (pattern,tileWidth,tileHeight) => {
    const origin = {x:100,y:150};
    const rect = (x:number) => [{x,y:-970},{x:2400,y:-970},{x:2400,y:2110},{x,y:2110}];
    const floor = {...area, origin, polygon:rect(-1230), pattern, tileWidth, tileHeight, grout:1, rotation:29};
    const a=patternedFloorTiles(floor,origin,true);
    const b=patternedFloorTiles({...floor,polygon:rect(-120)},origin,true);
    const key=(x:number,y:number)=>x.toFixed(5)+','+y.toFixed(5);
    const reference = new Map<string,number[]>();
    for(let j=0;j<a.positions.length;j+=2) reference.set(key(a.positions[j]!,a.positions[j+1]!),a.uv.slice(j,j+2));
    let shared=0;
    const uniqueSeeds=new Set<string>();
    for(let j=0;j<b.positions.length;j+=2) {
      const previous=reference.get(key(b.positions[j]!,b.positions[j+1]!));
      if(!previous)continue;
      expect(b.uv[j]).toBeCloseTo(previous[0]!,8);
      expect(b.uv[j+1]).toBeCloseTo(previous[1]!,8);
      uniqueSeeds.add(b.uv.slice(j,j+2).map(Math.floor).join(','));
      shared++;
    }
    expect(shared).toBeGreaterThan(20);
    expect(uniqueSeeds.size).toBeGreaterThan(10);
    expect(floorTileSetout(floor).lines.length).toBeGreaterThan(floorTileSetout({...floor,polygon:rect(-120)}).lines.length);
  },
);

it.each([['herringbone', 299, 74], ['basket-weave', 299, 74]] as const)(
  'keeps the grain axis on the long side of every %s board',
  (pattern, tileWidth, tileHeight) => {
    const tile: FloorTiling = { ...area, pattern, tileWidth, tileHeight, grout: 1, rotation: 37 };
    const { positions, uv, indices } = patternedFloorTiles(tile, tileJointOrigin(tile), true);
    expect(indices.length).toBeGreaterThan(30);
    for (let i = 0; i < indices.length; i += 3) {
      const a = 2 * indices[i]!, b = 2 * indices[i + 1]!, c = 2 * indices[i + 2]!;
      const x1 = positions[b]! - positions[a]!, y1 = positions[b + 1]! - positions[a + 1]!;
      const x2 = positions[c]! - positions[a]!, y2 = positions[c + 1]! - positions[a + 1]!;
      const det = x1 * y2 - x2 * y1;
      if (Math.abs(det) < 1e-4) continue;
      const u1 = uv[b]! - uv[a]!, u2 = uv[c]! - uv[a]!;
      const slope = Math.hypot((u1 * y2 - u2 * y1) / det, (x1 * u2 - x2 * u1) / det);
      expect(slope).toBeCloseTo(1 / (tileWidth + tile.grout), 8);
    }
  }
);

it.each(['herringbone', 'basket-weave'] as const)(
  'chamfers %s oak faces while preserving coverage, grain scale, and drawing joints',
  (pattern) => {
    const tile = { ...area, pattern, surfaceMaterial: 'natural-oak' as const, tileWidth: 299, tileHeight: 74,
      grout: 1, rotation: 37, cutouts: [[{ x: 250, y: 250 }, { x: 400, y: 250 }, { x: 400, y: 400 }, { x: 250, y: 400 }]] };
    const origin = tileJointOrigin(tile);
    const flat = patternedFloorTiles(tile, origin, true);
    const beveled = { ...tile, woodEdgeBevelMm: .75 };
    const mesh = patternedFloorTiles(beveled, origin, true);
    expect(mesh.issue).toBeUndefined();
    expect(flat.depthsMm).toBeUndefined();
    expect(patternedFloorTiles({ ...tile, woodEdgeBevelMm: 0 }, origin, true)).toEqual(flat);
    expect(patternedFloorTiles(beveled, origin, false)).toEqual(patternedFloorTiles(tile, origin, false));
    const depths = mesh.depthsMm!;
    expect(depths.length).toEqual(mesh.positions.length / 2);
    expect(Math.min(...depths)).toBe(0);
    expect(Math.max(...depths)).toBeCloseTo(.38);
    expect(depths.every(depth => depth < .4)).toBe(true);

    function coverage({ positions, indices, uv }: typeof flat) {
      let total = 0;
      for (let i = 0; i < indices.length; i += 3) {
        const a = 2 * indices[i]!, b = 2 * indices[i + 1]!, c = 2 * indices[i + 2]!;
        const x1 = positions[b]! - positions[a]!, y1 = positions[b + 1]! - positions[a + 1]!;
        const x2 = positions[c]! - positions[a]!, y2 = positions[c + 1]! - positions[a + 1]!;
        const det = x1 * y2 - x2 * y1;
        expect(det).toBeLessThanOrEqual(1e-6);
        total -= det / 2;
        if (Math.abs(det) < 1e-5) continue;
        const u1 = uv[b]! - uv[a]!, u2 = uv[c]! - uv[a]!;
        expect(Math.hypot((u1 * y2 - u2 * y1) / det, (x1 * u2 - x2 * u1) / det))
          .toBeCloseTo(1 / (tile.tileWidth + tile.grout), 8);
      }
      return total;
    }
    expect(mesh.indices.length).toBeGreaterThan(flat.indices.length);
    expect(coverage(mesh)).toBeCloseTo(coverage(flat), 5);
    expect(patternedFloorTiles({ ...beveled, surfaceMaterial: 'ceramic' }, origin, true).depthsMm).toBeUndefined();
  }
);
