import type { FloorTiling, Point2D } from '@lamna/types';
import polygonClipping, { type Pair } from 'polygon-clipping';
import earcut, { flatten } from 'earcut';
import type { FloorTileRegion } from './floorFinishCoverage.js';

const LIMIT = 12000;

function tileSeed(a: number, b: number, part: number): Pair {
  // Integer layout coordinates survive clipping. Keep the encoded UV offset
  // small enough to retain sub-millimetre detail in a Float32 attribute.
  let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77) ^ Math.imul(part, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  const index = ((h ^ (h >>> 16)) >>> 0) % (251 * 251);
  return [index % 251, Math.floor(index / 251)];
}

export function patternedTileIssue(tile: FloorTiling): string | undefined {
  const short = Math.min(tile.tileWidth, tile.tileHeight);
  const long = Math.max(tile.tileWidth, tile.tileHeight);
  if (tile.pattern === 'herringbone' && long - short < .1)
    return 'Herringbone needs rectangular tiles with different side lengths.';
  if (tile.pattern === 'basket-weave') {
    const count = Math.round((long + tile.grout) / (short + tile.grout));
    if (count < 2 || Math.abs(long + tile.grout - count * (short + tile.grout)) > .01) {
      const across = Math.max(2, count);
      const suggested = Number((across * (short + tile.grout) - tile.grout).toFixed(2));
      return `Basket-weave needs complete square groups. Set the long side to ${suggested} mm for ${across} tiles across at this grout width.`;
    }
  }
}

export function supportsOakBoardBevel(tile: Pick<FloorTiling, 'surfaceMaterial' | 'pattern'>) {
  return tile.surfaceMaterial === 'natural-oak' && (tile.pattern === 'herringbone' || tile.pattern === 'basket-weave');
}

/** One tessellation serves the drawn joint centrelines and the grout-separated tile faces. */
export function patternedFloorTiles(tile: FloorTileRegion, origin: Point2D, faces: boolean): {
  positions: number[];
  uv: number[];
  indices: number[];
  depthsMm?: number[];
  lines: Array<[Point2D, Point2D]>;
  issue?: string;
} {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const lines: Array<[Point2D, Point2D]> = [];
  const bevel = faces && supportsOakBoardBevel(tile)
    ? Math.min(tile.woodEdgeBevelMm ?? 0, tile.tileWidth / 4, tile.tileHeight / 4) : 0;
  const depthsMm: number[] | undefined = bevel > 0 ? [] : undefined;
  const result = { positions, uv, indices, lines, ...(depthsMm && { depthsMm }) };
  const failure = (issue: string) => ({ positions: [], uv: [], indices: [], lines: [], issue });
  if (tile.polygon.length < 3) return result;
  const issue = patternedTileIssue(tile);
  if (issue) return failure(issue);
  const angle = (tile.rotation ?? 0) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const project = (p: Point2D): Pair => [
    (p.x - origin.x) * c + (p.y - origin.y) * s,
    -(p.x - origin.x) * s + (p.y - origin.y) * c,
  ];
  const region = tile.polygon.map(project);
  const coverage = [region, ...(tile.cutouts ?? []).map(hole => hole.map(project))];
  const world = ([x, y]: Pair) => ({ x: origin.x + x * c - y * s, y: origin.y + x * s + y * c });
  const xs = region.map(p => p[0]), ys = region.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const width = tile.tileWidth, height = tile.tileHeight, halfGap = tile.grout / 2;
  const shortPitch = Math.min(width, height) + tile.grout, longPitch = Math.max(width, height) + tile.grout;
  const limitIssue = 'Tile layout exceeds the drawing detail limit.';
  if (((maxX - minX) / shortPitch + 1) * ((maxY - minY) / longPitch + 1) > LIMIT) return failure(limitIssue);
  const edges = new Set<string>();
  let cell = 0;
  const add = (polygon: Pair[], texture: (p: Pair) => Pair, seed: Pair, depthAt?: (p: Pair) => number) => {
    const clipped = polygonClipping.intersection(coverage, [polygon]);
    const [seedX, seedY] = seed;
    for (const [outline, ...holes] of clipped) {
      if (!outline || outline.length < 4) continue;
      if (faces) {
        const rings = [outline, ...holes].map(ring => ring.slice(0, -1));
        const flat = flatten(rings);
        const first = positions.length / 2;
        for (const point of rings.flat()) {
          const p = world(point);
          positions.push(p.x, p.y);
          const [u, v] = texture(point);
          uv.push(seedX + u, seedY + v);
          depthsMm?.push(depthAt?.(point) ?? 0);
        }
        const tris = earcut(flat.vertices, flat.holes);
        for (let i = 0; i < tris.length; i += 3)
          indices.push(first + tris[i]!, first + tris[i + 2]!, first + tris[i + 1]!);
      } else {
        for (let i = 1; i < outline.length; i++) {
          const a = world(outline[i - 1]!), b = world(outline[i]!);
          const endpoints = [a, b].map(p => Math.round(p.x * 100) + ',' + Math.round(p.y * 100)).sort();
          const key = endpoints.join('/');
          if (endpoints[0] === endpoints[1] || edges.has(key)) continue;
          edges.add(key);
          lines.push([a, b]);
        }
      }
    }
  };
  const rectangle = (x: number, y: number, w: number, h: number, a: number, b: number, part: number) => {
    if (x > maxX || y > maxY || x + w < minX || y + h < minY) return;
    cell++;
    const gap = faces ? halfGap : 0;
    const turned = (w > h) !== (width > height);
    const texture = ([u, v]: Pair): Pair => {
      const s = (u - x) / w, t = (v - y) / h;
      // U and V follow the board's own width and height as the layout turns it.
      return turned ? [t, 1 - s] : [s, t];
    };
    const seed = tileSeed(a, b, part);
    const left = x + gap, top = y + gap, right = x + w - gap, bottom = y + h - gap;
    const outer: Pair[] = [[left, top], [right, top], [right, bottom], [left, bottom]];
    if (!depthsMm) {
      add(outer, texture, seed);
      return;
    }
    const inner: Pair[] = [[left + bevel, top + bevel], [right - bevel, top + bevel],
      [right - bevel, bottom - bevel], [left + bevel, bottom - bevel]];
    // The board sits 0.4 mm above the grout. Keep the chamfer above it.
    const depth = .38 * Math.min(1, bevel / .75);
    const depthAt = ([u, v]: Pair) => {
      const distance = Math.min(u - left, right - u, v - top, bottom - v);
      return depth * Math.max(0, Math.min(1, 1 - distance / bevel));
    };
    add(inner, texture, seed);
    for (let edge = 0; edge < 4; edge++) {
      const next = (edge + 1) % 4;
      add([outer[edge]!, outer[next]!, inner[next]!, inner[edge]!], texture, seed, depthAt);
    }
  };

  if (tile.pattern === 'herringbone') {
    const short = shortPitch, long = longPitch;
    // Each pair is an L. The two translations cover the plane without gaps even for non-modular sizes.
    const firstBand = Math.floor((minX + minY) / (2 * long)) - 1;
    const lastBand = Math.ceil((maxX + maxY) / (2 * long));
    for (let b = firstBand; b <= lastBand; b++) {
      const centre = b * long;
      const first = Math.floor(Math.max(minX - centre - long - short, centre - maxY) / short);
      const last = Math.ceil(Math.min(maxX - centre, centre + long - minY) / short);
      if (last - first > LIMIT || cell > LIMIT) return failure(limitIssue);
      for (let a = first; a <= last; a++) {
        const x = centre + a * short, y = centre - a * short;
        rectangle(x, y, long, short, a, b, 0);
        rectangle(x + long, y, short, long, a, b, 1);
      }
    }
  } else if (tile.pattern === 'basket-weave') {
    const bands = Math.round(longPitch / shortPitch);
    if (bands > LIMIT) return failure(limitIssue);
    for (let row = Math.floor(minY / longPitch); row * longPitch < maxY; row++) {
      for (let col = Math.floor(minX / longPitch); col * longPitch < maxX; col++) {
        for (let n = 0; n < bands; n++) {
          if (cell > LIMIT) return failure(limitIssue);
          const x = col * longPitch, y = row * longPitch;
          if ((row + col) % 2 === 0) rectangle(x, y + n * shortPitch, longPitch, shortPitch, col, row, n);
          else rectangle(x + n * shortPitch, y, shortPitch, longPitch, col, row, n);
        }
      }
    }
  } else if (tile.pattern === 'hexagon') {
    // The width is tip to tip and the height is flat to flat. Offset each edge by half a joint.
    const flat = height / 2, shoulder = width / 4;
    const diagonal = Math.hypot(flat, shoulder);
    const jointTip = width / 2 + halfGap * diagonal / flat;
    const jointShoulder = shoulder + halfGap * (diagonal - shoulder) / flat;
    const jointFlat = flat + halfGap;
    const stepX = jointTip + jointShoulder, stepY = 2 * jointFlat;
    const a = faces ? width / 2 : jointTip, b = faces ? shoulder : jointShoulder, h = faces ? flat : jointFlat;
    for (let col = Math.ceil((minX - a) / stepX); col * stepX - a < maxX; col++) {
      const x = col * stepX, offset = Math.abs(col % 2) * jointFlat;
      for (let row = Math.ceil((minY - h - offset) / stepY); row * stepY + offset - h < maxY; row++) {
        if (cell > LIMIT) return failure(limitIssue);
        cell++;
        const y = row * stepY + offset;
        add([[x - a, y], [x - b, y - h], [x + b, y - h], [x + a, y], [x + b, y + h], [x - b, y + h]],
          ([u, v]) => [((u - x) / a + 1) / 2, ((v - y) / h + 1) / 2], tileSeed(col,row,0));
      }
    }
  }
  return result;
}
