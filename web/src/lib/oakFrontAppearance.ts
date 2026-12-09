import color from '../../../server/scripts/surfaces/oak-front-color.jpg?url';
import normal from '../../../server/scripts/surfaces/oak-front-normal.jpg?url';
import roughness from '../../../server/scripts/surfaces/oak-front-roughness.jpg?url';
import type { PbrMaps } from '@lamna/types';
import type { PanelSolid } from '@lamna/parametric';

export type OakFrontMapping = 'metres' | 'vertical-metres' | 'sample';
export const oakFrontScan: PbrMaps = { albedo: color, normal, roughness };

export function oakFrontMapping(role: PanelSolid['role'], name: string, materialId: number | undefined,
  pbr: PbrMaps | undefined, custom: boolean, vertical = false): OakFrontMapping | undefined {
  if ((role === 'shutter' || role === 'drawer-front') &&
      name.trim().toLowerCase() === 'natural oak' && !materialId && !pbr?.albedo) {
    return custom ? 'sample' : vertical ? 'vertical-metres' : 'metres';
  }
}

// Keep the scan in the cabinet run's frame, including rotated runs.
export const woodFaceMetreUvs = (mapping: string) => `
  #include <uv_vertex>
  vec3 oakX = modelMatrix[0].xyz;
  vec3 oakP = position * vec3(length(oakX), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vec3 oakAxis = abs(normal);
  vec2 oakUv = oakAxis.x > max(oakAxis.y, oakAxis.z) ? vec2(-oakP.z * sign(normal.x), oakP.y) :
    oakAxis.y > oakAxis.z ? vec2(oakP.x, -oakP.z * sign(normal.y)) : vec2(oakP.x * sign(normal.z), oakP.y);
  oakUv += vec2(dot(modelMatrix[3].xyz, normalize(oakX)), modelMatrix[3].y);
  ${mapping}
  vMapUv = oakUv;
  vNormalMapUv = oakUv;
  vRoughnessMapUv = oakUv;
`;

export const oakFrontMetreUvs = (vertical: boolean) =>
  woodFaceMetreUvs(vertical ? 'oakUv = vec2(oakUv.y, -oakUv.x);' : '');

// Match the Cycles shader: shift the scan by its roughness median, not a multiplier.
export const oakFrontRoughness = `
  float roughnessFactor = clamp(roughness + texture2D(roughnessMap, vRoughnessMapUv).g - 123.0 / 255.0, 0.0, 1.0);
`;
