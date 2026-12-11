import * as THREE from 'three';
import { floorTileRoughnessBand } from '@lamna/parametric';
import { expect, it } from 'vitest';
import { ceramicFloorMaterial } from './ceramicFloorMaterial';

it.each([
  [.14, [.09, .10], .000028, undefined],
  [.36, [.24, .24], .00007, undefined],
  [.64, [.52, .24], .00007, undefined],
  [.36, [.12, .24], .00007, .24],
  [.36, [0, .10], .00007, .05],
] as const)('uses the native optical range for ceramic finish %s', (roughness, range, bump, center) => {
  const tone = new THREE.Texture();
  const roughnessMap = new THREE.Texture();
  const material = ceramicFloorMaterial({ color: '#dddddd', groutColor: '#888888',
    roughness, roughnessBand: center === undefined ? undefined : floorTileRoughnessBand(roughness, center),
    gap: 4, courses: 2, pitchX: 604, pitchY: 304, tone, roughnessMap });
  const shader = { uniforms: {}, vertexShader: '', fragmentShader:
    '#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>' } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(material.bumpMap).toBe(tone);
  expect(material.roughnessMap).toBe(roughnessMap);
  expect(material.bumpScale).toBeCloseTo(bump, 8);
  expect(shader.uniforms.ceramicRoughness!.value.toArray()).toEqual(range);
  expect(shader.fragmentShader).toContain('bumpScale * face');
  material.dispose();
});
