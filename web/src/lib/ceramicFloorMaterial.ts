import * as THREE from 'three';
import { floorTileRoughnessBand } from '@lamna/parametric';
import { floorTileNoise } from './floorTileNoise';

export function ceramicFloorMaterial(options: {
  color: string; groutColor: string; pitchX: number; pitchY: number; gap: number; courses: number;
  roughness: number; roughnessBand?: [number, number]; tone: THREE.Texture; roughnessMap: THREE.Texture;
}) {
  const { color, groutColor, pitchX, pitchY, gap, courses, roughness, tone, roughnessMap } = options;
  const limits = options.roughnessBand ?? floorTileRoughnessBand(roughness);
  const material = new THREE.MeshStandardMaterial({ color, map: tone, roughnessMap, bumpMap: tone,
    bumpScale: .0002 * (roughness < .2 ? .14 : .35) });
  material.onBeforeCompile = shader => {
    shader.uniforms.ceramicPitch = { value: new THREE.Vector2(pitchX, pitchY) };
    shader.uniforms.ceramicRoughness = { value: new THREE.Vector2(...limits) };
    shader.uniforms.ceramicGap = { value: gap };
    shader.uniforms.ceramicCourses = { value: courses };
    shader.uniforms.ceramicGrout = { value: new THREE.Color(groutColor) };
    shader.fragmentShader = floorTileNoise + `
      uniform vec2 ceramicPitch, ceramicRoughness;
      uniform float ceramicGap, ceramicCourses;
      uniform vec3 ceramicGrout;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 pitchUv = vMapUv * vec2(1.0, ceramicCourses);
      vec2 cell = pitchUv;
      if (ceramicCourses > 1.0) cell.x += 0.5 * mod(floor(cell.y), 2.0);
      vec2 id = floor(cell);
      float turns = abs(ceramicPitch.x - ceramicPitch.y) < 0.01 ? 4.0 : 2.0;
      float turn = floor(oakHash(id, 1u) * turns) * 6.28318530718 / turns;
      float c = cos(turn), s = sin(turn);
      mat2 tileRotation = mat2(c, s, -s, c);
      vec2 tileUv = tileRotation * (fract(cell) - 0.5) + 0.5;
      // Different cells have independent scans. Sample their derivatives before wrapping.
      vec2 gradX = tileRotation * dFdx(pitchUv), gradY = tileRotation * dFdy(pitchUv);
      vec2 edgeMm = (0.5 - abs(fract(cell) - 0.5)) * ceramicPitch;
      float jointDist = min(edgeMm.x, edgeMm.y);
      float face = ceramicGap <= 0.0 ? 1.0 : smoothstep(ceramicGap * 0.5, ceramicGap * 0.5 + 1.0, jointDist);
      float footprint = max(fwidth(jointDist) * 0.5, 0.05);
      float coverage = ceramicGap <= 0.0 ? 1.0 : smoothstep(ceramicGap * 0.5 - footprint,
        ceramicGap * 0.5 + 1.0 + footprint, jointDist);
      float toneValue = textureGrad(map, tileUv, gradX, gradY).r;
      diffuseColor.rgb = mix(ceramicGrout, diffuseColor.rgb * (0.86 + 0.20 * toneValue) *
        (0.97 + 0.09 * oakHash(id, 0u)), coverage);
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = mix(0.8, ceramicRoughness.x + ceramicRoughness.y *
        textureGrad(roughnessMap, tileUv, gradX, gradY).g, coverage);
    `).replace('#include <normal_fragment_maps>', `
      vec2 tileSlope = vec2(textureGrad(bumpMap, tileUv + gradX, gradX, gradY).r - toneValue,
        textureGrad(bumpMap, tileUv + gradY, gradX, gradY).r - toneValue) * bumpScale * face;
      vec2 jointSlope = vec2(dFdx(face), dFdy(face)) * 0.0008;
      // View-space derivatives retain physical metres through changes in camera distance.
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 rx = cross(sy, normal), ry = cross(normal, sx);
      float det = dot(sx, rx) * faceDirection;
      vec2 slope = tileSlope + jointSlope;
      if (abs(det) > 1e-16) normal = normalize(abs(det) * normal - sign(det) * (slope.x * rx + slope.y * ry));
    `);
  };
  material.customProgramCacheKey = () => 'ceramic-floor-scan';
  return material;
}
