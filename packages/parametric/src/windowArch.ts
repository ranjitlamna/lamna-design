import type { Wall, WindowOpening } from '@lamna/types';
import { isArcWall, wallLength } from './arcs.js';

export type WindowProfileGeometry = { positions: number[]; index: number[] };
type Point = readonly [number, number];

/** Closed extrusion of the boundary of a triangulated counterclockwise profile. */
function profileGeometry(points: Point[], faces: number[], depth: number): WindowProfileGeometry {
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
  for (const [a, b] of boundary.values()) {
    index.push(a, b + count, b, a, a + count, b + count);
  }
  return { positions, index };
}

function triangleFan(points: Point[], depth: number) {
  const faces = points.slice(2).flatMap((_, i) => [0, i + 1, i + 2]);
  return profileGeometry(points, faces, depth);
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
      triangleFan([[-half, top], ...outer.slice(0, middle + 1)], wall.thickness),
      triangleFan([[half, top], ...outer.slice(middle)], wall.thickness),
    ],
    frame: rail > 0 && depth > 0 ? profileGeometry([...outer, ...inner], ring, depth) : undefined,
    glass: triangleFan(glass, 0),
    solidGlass: triangleFan(glass, 6),
    spring,
    rail,
    innerHalf: half - rail,
    innerRise: rise - rail,
  };
}
