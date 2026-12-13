import type { DecorInstance } from '@lamna/types';
import type { FurniturePart } from './furniture.js';

export const venetianBlindId = 'built-in:decor:acc-venetian-blind';

const faces = [
  [0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3],
  [1, 2, 6, 5], [0, 1, 5, 4], [3, 7, 6, 2],
];
const corners = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
] as const;

type SlatMesh = NonNullable<FurniturePart['mesh']>;
type SlatVertex = { y: number; z: number; slope: number; top: boolean };

function addCrownedSlat(mesh: SlatMesh, { chord, thickness, crown, centre, span, depth, sin, cos }:
  { chord: number; thickness: number; crown: number; centre: number; span: number; depth: number; sin: number; cos: number }) {
  const profile = (top: boolean): SlatVertex[] => Array.from({ length: 9 }, (_, index) => {
    const ratio = index / 4 - 1;
    return {
      y: crown * (1 - ratio * ratio) + (top ? .5 : -.5) * thickness,
      z: ratio * chord / 2,
      slope: -4 * crown * ratio / chord,
      top,
    };
  });
  const top = profile(true), bottom = profile(false);
  const outline = [...top, ...bottom.slice().reverse()];
  const normals = mesh.normals ??= [];
  const point = ({ y, z }: SlatVertex, x: number): [number, number, number] =>
    [x, (centre + y * cos - z * sin) / span, (y * sin + z * cos) / depth];
  const normal = (y: number, z: number): [number, number, number] => {
    // The shared mesh uses unit-box coordinates. Its consumers scale it to the slat part.
    const ny = (y * cos - z * sin) * span;
    const nz = (y * sin + z * cos) * depth;
    const length = Math.hypot(ny, nz);
    return [0, ny / length, nz / length];
  };
  const quad = (positions: number[][], values: number[][]) => {
    const offset = mesh.positions.length / 3;
    for (const position of positions) mesh.positions.push(...position);
    for (const n of values) normals.push(...n);
    mesh.indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
  };
  for (const [index, first] of outline.entries()) {
    const next = outline[(index + 1) % outline.length]!;
    const surface = (vertex: SlatVertex) => vertex.top ? normal(1, -vertex.slope) : normal(-1, vertex.slope);
    const edge = first.top !== next.top ? normal(0, Math.sign(first.z)) : undefined;
    const a = edge ?? surface(first), b = edge ?? surface(next);
    quad([point(first, -.5), point(next, -.5), point(next, .5), point(first, .5)], [a, b, b, a]);
  }
  for (let index = 1; index < top.length; index++) {
    const section = [bottom[index - 1]!, top[index - 1]!, top[index]!, bottom[index]!];
    const left = [-1, 0, 0], right = [1, 0, 0];
    quad(section.map(vertex => point(vertex, -.5)).reverse(), [left, left, left, left]);
    quad(section.map(vertex => point(vertex, .5)), [right, right, right, right]);
  }
}

/** The preview and renderer use the same solid slat geometry. */
export function venetianBlindParts(width: number, depth: number, height: number, color: string,
  tiltDeg: number, dropPercent: number, factors: DecorInstance['sizeFactors'], crowned = false): FurniturePart[] {
  const heightFactor = factors?.height ?? 1;
  const depthFactor = factors?.depth ?? 1;
  const drop = height * heightFactor;
  const railDepth = depth * depthFactor;
  const head = Math.min(34, drop * .18);
  const foot = Math.min(12, drop * .08);
  const span = drop - head - foot;
  const chord = Math.min(50, railDepth * .84, span * .95);
  const thickness = Math.min(.9, chord * .075);
  const crown = crowned ? chord * .05 : 0;
  const count = Math.max(1, Math.floor(span / 44));
  const margin = Math.min(span / 2, (chord + thickness) / 2 + .5 + crown);
  const stackPitch = Math.min(thickness + .65, span / (2 * count));
  const crownClearance = Math.max(0, crown + thickness / 2 - stackPitch);
  const lift = (span - count * stackPitch - crown) * (1 - dropPercent / 100);
  const openSpan = span - lift;
  const tilt = tiltDeg * Math.PI / 180;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const slatHalfHeight = (thickness * cos + chord * Math.abs(sin)) / 2 + crown * cos;
  const mesh: NonNullable<FurniturePart['mesh']> = { positions: [], indices: [] };
  for (let index = 0; index < count; index++) {
    const y = count === 1 ? 0 : -span / 2 + margin + index * (span - 2 * margin) / (count - 1);
    // Rising bottom rail collects the lowest slats into a flat stack.
    const stacked = -span / 2 + lift + (index + .5) * stackPitch;
    const collected = lift > 0 && stacked + crownClearance >= y - slatHalfHeight;
    const centre = (crowned && collected ? stacked : Math.max(y, stacked)) - lift / 2;
    const sinSlat = collected ? 0 : sin, cosSlat = collected ? 1 : cos;
    if (crowned) {
      addCrownedSlat(mesh, { chord, thickness, crown, centre, span: openSpan, depth: railDepth, sin: sinSlat, cos: cosSlat });
      continue;
    }
    const vertices = corners.map(([x, side, edge]) => [x * .5,
      (centre + side * thickness / 2 * cosSlat - edge * chord / 2 * sinSlat) / openSpan,
      (side * thickness / 2 * sinSlat + edge * chord / 2 * cosSlat) / railDepth]);
    for (const face of faces) {
      const offset = mesh.positions.length / 3;
      for (const corner of face) mesh.positions.push(...vertices[corner]!);
      mesh.indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    }
  }
  const box = (x: number, y: number, w: number, h: number, d: number, finish: string, roughness: number, metalness: number): FurniturePart => ({
    shape: 'box', center: [x, y / heightFactor, 0], size: [w, h / heightFactor, d / depthFactor],
    color: finish, roughness, metalness, yaw: 0,
  });
  const centre = foot + lift + openSpan / 2;
  return [
    box(0, drop - head / 2, width, head, railDepth, color, .36, 0),
    box(0, lift + foot / 2, width, foot, chord, color, .36, 0),
    { ...box(0, centre, width, openSpan, railDepth, color, .36, 0), mesh },
    ...[-.3, .3].map(position => box(width * position, centre, width * .0014, openSpan, Math.min(1.5, railDepth / 8), '#867b6c', .85, 0)),
  ];
}
