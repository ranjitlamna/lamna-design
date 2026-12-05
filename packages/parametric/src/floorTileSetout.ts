import type { FloorTiling, Point2D } from '@lamna/types';
import { patternedFloorTiles } from './patternedFloorTiles.js';

/** Joint centrelines for rectangular tiles. A running bond shifts odd courses by half a pitch. */
export function tileJointOrigin(tile: FloorTiling): Point2D {
  if (tile.origin) return tile.origin;
  const xs = tile.polygon.map(p => p.x), ys = tile.polygon.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const radius = Math.hypot(right-left,bottom-top)/2;
  const angle = (tile.rotation ?? 0)*Math.PI/180;
  return { x: (left+right)/2-radius*(Math.cos(angle)-Math.sin(angle)),
    y: (top+bottom)/2-radius*(Math.sin(angle)+Math.cos(angle)) };
}

export function floorTileSetout(tile: FloorTiling) {
  const origin = tileJointOrigin(tile);
  const pattern = tile.pattern ?? 'grid';
  const lines: Array<[Point2D, Point2D]> = [];
  const spec = pattern === 'hexagon'
    ? `Hexagon ${tile.tileWidth} mm tip-to-tip x ${tile.tileHeight} mm flat-to-flat / ${tile.grout} mm joint`
    : `${tile.tileWidth} x ${tile.tileHeight} mm / ${tile.grout} mm joint / ${pattern}`;
  const mm = (value: number) => Number(value.toFixed(2));
  const detail = `Joint origin X ${mm(origin.x)}, Y ${mm(origin.y)} mm / ${tile.rotation ?? 0} deg`;
  if (pattern !== 'grid' && pattern !== 'running-bond') {
    const layout = patternedFloorTiles(tile, origin, false);
    return { origin, lines: layout.lines, spec, detail: layout.issue ?? detail };
  }
  const angle = (tile.rotation ?? 0) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const ring = tile.polygon.map(p => ({
    x: (p.x-origin.x)*c + (p.y-origin.y)*s, y: -(p.x-origin.x)*s + (p.y-origin.y)*c,
  }));
  const world = (u: number, v: number) => ({ x: origin.x + u*c - v*s, y: origin.y + u*s + v*c });
  const width = tile.tileWidth + tile.grout, height = tile.tileHeight + tile.grout;
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y);
  const uMin = Math.min(...xs), uMax = Math.max(...xs), vMin = Math.min(...ys), vMax = Math.max(...ys);
  const columns = (uMax-uMin)/width, rows = (vMax-vMin)/height;
  if (Math.ceil(columns+1)*Math.ceil(rows+1) > 100000)
    return { origin, lines, spec, detail: 'Tile grid exceeds drawing detail limit' };
  function crossings(axis: 'x' | 'y', at: number) {
    const along = axis === 'x' ? 'y' : 'x';
    const hits: number[] = [];
    ring.forEach((a,i) => {
      const b = ring[(i+1)%ring.length]!;
      if ((a[axis]>at) !== (b[axis]>at))
        hits.push(a[along]+(at-a[axis])*(b[along]-a[along])/(b[axis]-a[axis]));
    });
    return hits.sort((a,b) => a-b);
  }
  for (let row = Math.ceil(vMin/height); row <= Math.floor(vMax/height); row++) {
    const v = row*height, hits = crossings('y',v);
    for (let i=1;i<hits.length;i+=2) if (hits[i]! > hits[i-1]! + 1e-6) lines.push([world(hits[i-1]!,v),world(hits[i]!,v)]);
  }
  const halfBond = pattern === 'running-bond';
  const step = halfBond ? width/2 : width;
  for (let col = Math.ceil(uMin/step); col <= Math.floor(uMax/step); col++) {
    const u=col*step, hits=crossings('x',u);
    for (let i=1;i<hits.length;i+=2) {
      const lo=hits[i-1]!, hi=hits[i]!;
      if (hi-lo < 1e-6) continue;
      if (!halfBond) { lines.push([world(u,lo),world(u,hi)]); continue; }
      for (let row=Math.floor(lo/height);row<Math.ceil(hi/height);row++) {
        if ((row-col)%2 !== 0) continue;
        const start=Math.max(lo,row*height), end=Math.min(hi,(row+1)*height);
        if (end-start > 1e-6) lines.push([world(u,start),world(u,end)]);
      }
    }
  }
  return { origin, lines, spec, detail };
}
