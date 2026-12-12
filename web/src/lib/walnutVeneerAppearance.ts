import color from '../../../server/scripts/surfaces/walnut-veneer-color.jpg?url';
import normal from '../../../server/scripts/surfaces/walnut-veneer-normal.jpg?url';
import roughness from '../../../server/scripts/surfaces/walnut-veneer-roughness.jpg?url';
import type { PanelSolid } from '@lamna/parametric';
import type { PbrMaps } from '@lamna/types';
import { woodFaceMetreUvs } from './oakFrontAppearance';

export const walnutVeneerScan: PbrMaps = { albedo: color, normal, roughness };
export const smokedWalnutVeneerScan: PbrMaps = { ...walnutVeneerScan, tint: '#b8c2d0' };

export function walnutVeneerMapping(size: PanelSolid['boxSize'], sample: boolean): number | 'sample' {
  if (sample) return 'sample';
  const [width, height, depth] = size;
  // The source scan's grain runs along V. Turn it along the longer face axis.
  return Number(depth >= height) + 2 * Number(width >= depth) + 4 * Number(width >= height);
}

export function walnutVeneerMetreUvs(faceTurns: number) {
  return woodFaceMetreUvs(`
    bool turn = oakAxis.x > max(oakAxis.y, oakAxis.z) ? ${!!(faceTurns & 1)} :
      oakAxis.y > oakAxis.z ? ${!!(faceTurns & 2)} : ${!!(faceTurns & 4)};
    oakUv = (turn ? vec2(-oakUv.y, oakUv.x) : oakUv) / 1.8;
  `);
}
