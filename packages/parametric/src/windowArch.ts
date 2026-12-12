import type { Wall, WindowOpening } from '@lamna/types';
import { isArcWall, wallLength } from './arcs.js';

export type WindowProfileGeometry = { positions: number[]; index: number[]; cornerNormals?: number[] };
type Point = readonly [number, number];
type ArcNormal = { curve: 'inner' | 'outer'; outward: Point };

/** Closed extrusion of the boundary of a triangulated counterclockwise profile. */
function profileGeometry(points: Point[], faces: number[], depth: number, arcNormals?: (ArcNormal | null)[]): WindowProfileGeometry {
  const positions = points.flatMap(([x, y]) => [x / 1000, y / 1000, depth / 2000]);
  const index = [...faces];
  if (depth <= 0) return { positions, index };
  const count = points.length;
  positions.push(...points.flatMap(([x, y]) => [x / 1000, y / 1000, -depth / 2000]));
  const boundary = new Map<string, [number, number]>();
  const edge = (a: number, b: number) => {
    if (!boundary.delete(b + ':' + a)) boundary.set(a + ':' + b, [a, b]);
  };
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i]!, b = faces[i + 1]!, c = faces[i + 2]!;
    edge(a, b);
    edge(b, c);
    edge(c, a);
    index.push(c + count, b + count, a + count);
  }
  const cornerNormals = arcNormals ? [
    ...faces.flatMap(() => [0, 0, 1]),
    ...faces.flatMap(() => [0, 0, -1]),
  ] : undefined;
  for (const [a, b] of boundary.values()) {
    index.push(a, b + count, b, a, a + count, b + count);
    if (!cornerNormals) continue;
    const [x1, y1] = points[a]!;
    const [x2, y2] = points[b]!;
    const length = Math.hypot(x2 - x1, y2 - y1);
    const side = [(y2 - y1) / length, (x1 - x2) / length, 0] as const;
    const start = arcNormals?.[a];
    const end = arcNormals?.[b];
    if (start && end && start.curve === end.curve) {
      // Use the analytic ellipse normal while keeping the front and back faces flat.
      const sign = side[0] * start.outward[0] + side[1] * start.outward[1] >= 0 ? 1 : -1;
      const atStart = [sign * start.outward[0], sign * start.outward[1], 0];
      const atEnd = [sign * end.outward[0], sign * end.outward[1], 0];
      cornerNormals.push(...atStart, ...atEnd, ...atEnd, ...atStart, ...atStart, ...atEnd);
    } else {
      cornerNormals.push(...side, ...side, ...side, ...side, ...side, ...side);
    }
  }
  return cornerNormals ? { positions, index, cornerNormals } : { positions, index };
}

function triangleFan(points: Point[], depth: number, arcNormals?: (ArcNormal | null)[]) {
  const faces = points.slice(2).flatMap((_, i) => [0, i + 1, i + 2]);
  return profileGeometry(points, faces, depth, arcNormals);
}

export function windowArchLimit(wall: Wall, win: WindowOpening) {
  const top = (win.sillHeight ?? 900) + win.height;
  if (isArcWall(wall) || win.position < 0 || win.position + win.width > wallLength(wall) + .001 ||
      top > (wall.partialHeight?.top ?? wall.height) || top <= (wall.partialHeight?.bottom ?? 0)) return 0;
  return Math.min(win.width / 2, win.height - 50);
}

export function windowArchRise(wall: Wall, win: WindowOpening) {
  const limit = windowArchLimit(wall, win);
  return win.archRise && limit >= 20 ? Math.min(limit, Math.max(20, win.archRise)) : 0;
}

/** Shared wall, frame, and glass geometry in the centre of the rough opening. */
export function buildWindowArch(wall: Wall, win: WindowOpening) {
  const rise = windowArchRise(wall, win);
  if (!rise) return;
  const half = win.width / 2;
  const top = win.height / 2;
  const spring = top - rise;
  const rail = Math.min((win.frameThickness ?? 50) / 2, rise * .45, half * .2);
  const depth = win.jambDepth ?? wall.thickness * 1.05;
  const middle = 32, count = 2 * middle;
  const arch = (inset: number) => Array.from({ length: count + 1 }, (_, i): Point => {
    const angle = Math.PI * i / count;
    return i === middle ? [0, top - inset] : [
      -(half - inset) * Math.cos(angle), spring + (rise - inset) * Math.sin(angle),
    ];
  });
  const outer = arch(0), inner = arch(rail);
  const arcNormals = (points: Point[], inset: number, curve: ArcNormal['curve']): ArcNormal[] =>
    points.map(([x, y]) => {
      const nx = x / (half - inset) ** 2;
      const ny = (y - spring) / (rise - inset) ** 2;
      const length = Math.hypot(nx, ny);
      return { curve, outward: [nx / length, ny / length] };
    });
  const outerNormals = arcNormals(outer, 0, 'outer');
  const ring = outer.slice(0, -1).flatMap((_, i) => [
    i, i + outer.length, i + outer.length + 1, i, i + outer.length + 1, i + 1,
  ]);
  const glassInset = Math.max(0, rail - 1);
  const glassTop = arch(glassInset);
  const glassBottom = -top + glassInset;
  const glass: Point[] = [[glassTop[0]![0], glassBottom], [glassTop[count]![0], glassBottom],
    ...glassTop.slice().reverse()];
  return {
    masonry: [
      triangleFan([[-half, top], ...outer.slice(0, middle + 1)], wall.thickness, [null, ...outerNormals.slice(0, middle + 1)]),
      triangleFan([[half, top], ...outer.slice(middle)], wall.thickness, [null, ...outerNormals.slice(middle)]),
    ],
    frame: rail > 0 && depth > 0 ? profileGeometry([...outer, ...inner], ring, depth, [...outerNormals, ...arcNormals(inner, rail, 'inner')]) : undefined,
    glass: triangleFan(glass, 0),
    solidGlass: triangleFan(glass, 6),
    spring,
    rail,
    innerHalf: half - rail,
    innerRise: rise - rail,
  };
}
