import * as THREE from 'three';
import { floorTileRoughnessBand } from '@lamna/parametric';
import { floorTileNoise } from './floorTileNoise';

export function oakFloorMaterial(options: {
  color: string; groutColor: string; pitchX: number; pitchY: number; gap: number; courses: number;
  repeat: number; roughness: number; roughnessBand?: [number, number]; coatRoughness?: number; sealed: boolean; plainGrain: boolean; texture: (suffix: string) => THREE.Texture;
}) {
  const { color, groutColor, pitchX, pitchY, gap, courses, repeat, roughness, sealed, plainGrain, texture } = options;
  const [clearcoat, presetCoatRoughness] = roughness < .2 ? [.55, .14]
    : roughness > .5 ? [0, .27] : [.24, .27];
  const material = new THREE.MeshPhysicalMaterial({ color, map: texture('color'),
    normalMap: texture('normal'), roughnessMap: texture('roughness'), clearcoat: sealed ? clearcoat : 0,
    clearcoatRoughness: options.coatRoughness ?? presetCoatRoughness });
  material.customProgramCacheKey = () => plainGrain ? 'oak-floor-plain' : 'oak-floor-cathedral';
  material.onBeforeCompile = shader => {
    shader.uniforms.boardPitch = { value: new THREE.Vector2(pitchX, pitchY) };
    shader.uniforms.boardCourses = { value: courses };
    shader.uniforms.jointWidth = { value: gap };
    shader.uniforms.sampleWidth = { value: repeat };
    shader.uniforms.jointColor = { value: new THREE.Color(groutColor) };
    shader.uniforms.oakRoughness = { value: new THREE.Vector2(...(options.roughnessBand ?? floorTileRoughnessBand(roughness))) };
    shader.fragmentShader = floorTileNoise + `
      uniform vec2 boardPitch, oakRoughness;
      uniform float boardCourses, jointWidth, sampleWidth;
      uniform vec3 jointColor;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 cell = vMapUv*vec2(1.,boardCourses);
      if (boardCourses > 1.) cell.x += .5*mod(floor(cell.y),2.);
      vec2 id = floor(cell);
      float red = oakHash(id,0u), green = oakHash(id,1u), blue = oakHash(id,2u);
      float signUV = green < .5 ? 1. : -1.;
      vec2 physical = ((fract(cell)-.5)*signUV+.5)*boardPitch;
      bool wide = boardPitch.x >= boardPitch.y;
      vec2 oakUv = (wide ? physical.yx : physical)/sampleWidth + vec2(blue,green);
      ${plainGrain ? 'oakUv = vec2(oakUv.y, -oakUv.x);' : ''}
      vec2 edges = (.5-abs(fract(cell)-.5))*boardPitch;
      float distanceToJoint = min(edges.x,edges.y);
      float face = jointWidth <= 0. ? 1. : smoothstep(jointWidth*.5,jointWidth*.5+1.,distanceToJoint);
      // Use the same linear scan normalization as the native floor shader.
      vec3 grain = texture2D(map,oakUv).rgb / vec3(${plainGrain ? '.391736,.255862,.165814' : '.361,.212,.099'});
      diffuseColor.rgb = mix(jointColor, diffuseColor.rgb * grain * (.89 * (.82+.36*red)), face);
      float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
      float excess = max(peak - .8, 0.);
      // Match the native reflectance bound while preserving the stain's hue.
      diffuseColor.rgb *= 1. - excess * excess / ((.2 + excess) * max(peak, 1e-6));
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = mix(.8,oakRoughness.x+oakRoughness.y*texture2D(roughnessMap,oakUv).g,face);
    `).replace('#include <normal_fragment_maps>', `
      vec3 grainNormal = texture2D(normalMap,oakUv).xyz*2.-1.;
      ${plainGrain ? 'grainNormal.xy = vec2(-grainNormal.y, grainNormal.x);' : ''}
      grainNormal.xy = (wide ? grainNormal.yx : grainNormal.xy)*signUV;
      normal = normalize(tbn * normalize(mix(vec3(0.,0.,1.),grainNormal,face)));
    `).replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace(
      'material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * face;',
    ));
  };
  return material;
}
