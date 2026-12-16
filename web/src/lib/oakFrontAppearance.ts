import color from '../../../server/scripts/surfaces/oak-front-color.jpg?url';
import normal from '../../../server/scripts/surfaces/oak-front-normal.jpg?url';
import roughness from '../../../server/scripts/surfaces/oak-front-roughness.jpg?url';
import type { PbrMaps } from '@lamna/types';
import { oakFrontFinish, type PanelSolid } from '@lamna/parametric';
import longColor from '../../../server/scripts/surfaces/oak-color.jpg?url';
import longNormal from '../../../server/scripts/surfaces/oak-normal.jpg?url';
import longRoughness from '../../../server/scripts/surfaces/oak-roughness.jpg?url';

export type OakFrontMapping = 'metres' | 'vertical-metres' | 'sample' | 'long-metres' | 'long-vertical-metres' | 'long-sample';
export const oakFrontScan: PbrMaps = { albedo: color, normal, roughness };

export const longGrainOakFrontScan: PbrMaps = { albedo: longColor, normal: longNormal, roughness: longRoughness };

export function oakFrontMapping(role: PanelSolid['role'], name: string, materialId: number | undefined,
  pbr: PbrMaps | undefined, custom: boolean, vertical = false): OakFrontMapping | undefined {
  const finish = oakFrontFinish(name);
  if ((role === 'shutter' || role === 'drawer-front') && finish && !materialId && !pbr?.albedo) {
    if (finish === 'longGrain') return custom ? 'long-sample' : vertical ? 'long-vertical-metres' : 'long-metres';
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
  float runOffset = dot(modelMatrix[3].xyz, normalize(oakX));
  if (oakAxis.z >= max(oakAxis.x, oakAxis.y) && normal.z < 0.0) runOffset = -runOffset;
  oakUv += vec2(runOffset, modelMatrix[3].y);
  ${mapping}
  vMapUv = oakUv;
  vNormalMapUv = oakUv;
  vRoughnessMapUv = oakUv;
`;

export const oakFrontMetreUvs = (mapping: OakFrontMapping) =>
  woodFaceMetreUvs(mapping === 'long-metres' ? 'oakUv = vec2(oakUv.y, -oakUv.x) / 1.8;'
    : mapping === 'long-vertical-metres' ? 'oakUv /= 1.8;'
    : mapping === 'vertical-metres' ? 'oakUv = vec2(oakUv.y, -oakUv.x);' : '');

export const longGrainOakFrontRoughness = `
  float roughnessFactor = mix(roughness * .75, min(1.0, roughness * 1.25), texture2D(roughnessMap, vRoughnessMapUv).g);
`;

// Match the Cycles shader: shift the scan by its roughness median, not a multiplier.
export const oakFrontRoughness = `
  float roughnessFactor = clamp(roughness + texture2D(roughnessMap, vRoughnessMapUv).g - 123.0 / 255.0, 0.0, 1.0);
`;
