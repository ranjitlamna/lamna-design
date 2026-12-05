import type { MeshPhysicalMaterial } from 'three';
import { metreBumpNormal } from './metreBumpShader';

export const applyCurtainWeave: MeshPhysicalMaterial['onBeforeCompile'] = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
    float clothTone = texture2D(map, vMapUv).r;
    diffuseColor.rgb *= mix(1.0, clothTone, 0.46);
  `).replace('#include <roughnessmap_fragment>', `
    float roughnessFactor = mix(0.63, 0.93, texture2D(roughnessMap, vRoughnessMapUv).g);
  `).replace('#include <normal_fragment_maps>', metreBumpNormal);
};
