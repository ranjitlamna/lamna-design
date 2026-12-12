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

/** The preview and renderer use the same solid slat geometry. */
export function venetianBlindParts(width: number, depth: number, height: number, color: string,
  tiltDeg: number, dropPercent: number, factors: DecorInstance['sizeFactors']): FurniturePart[] {
  const heightFactor = factors?.height ?? 1;
  const depthFactor = factors?.depth ?? 1;
  const drop = height * heightFactor;
  const railDepth = depth * depthFactor;
  const head = Math.min(34, drop * .18);
  const foot = Math.min(12, drop * .08);
  const span = drop - head - foot;
  const chord = Math.min(50, railDepth * .84, span * .95);
  const thickness = Math.min(.9, chord * .075);
  const count = Math.max(1, Math.floor(span / 44));
  const margin = Math.min(span / 2, (chord + thickness) / 2 + .5);
  const stackPitch = Math.min(thickness + .65, span / (2 * count));
  const lift = (span - count * stackPitch) * (1 - dropPercent / 100);
  const openSpan = span - lift;
  const tilt = tiltDeg * Math.PI / 180;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const slatHalfHeight = (thickness * cos + chord * Math.abs(sin)) / 2;
  const mesh: NonNullable<FurniturePart['mesh']> = { positions: [], indices: [] };
  for (let index = 0; index < count; index++) {
    const y = count === 1 ? 0 : -span / 2 + margin + index * (span - 2 * margin) / (count - 1);
    // Rising bottom rail collects the lowest slats into a flat stack.
    const stacked = -span / 2 + lift + (index + .5) * stackPitch;
    const collected = lift > 0 && stacked >= y - slatHalfHeight;
    const centre = Math.max(y, stacked) - lift / 2;
    const sinSlat = collected ? 0 : sin, cosSlat = collected ? 1 : cos;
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
