import * as THREE from 'three';
import { floorTileNoise } from './floorTileNoise';

export function oakFloorMaterial(options: {
  color: string; groutColor: string; pitchX: number; pitchY: number; gap: number; courses: number;
  repeat: number; roughness: number; texture: (suffix: string) => THREE.Texture;
}) {
  const { color, groutColor, pitchX, pitchY, gap, courses, repeat, roughness, texture } = options;
  const material = new THREE.MeshStandardMaterial({ color, map: texture('color'),
    normalMap: texture('normal'), roughnessMap: texture('roughness') });
  material.onBeforeCompile = shader => {
    shader.uniforms.boardPitch = { value: new THREE.Vector2(pitchX, pitchY) };
    shader.uniforms.boardCourses = { value: courses };
    shader.uniforms.jointWidth = { value: gap };
    shader.uniforms.sampleWidth = { value: repeat };
    shader.uniforms.jointColor = { value: new THREE.Color(groutColor) };
    shader.uniforms.oakRoughness = { value: new THREE.Vector2(...(roughness < .2 ? [.09,.10] as const :
      roughness > .5 ? [.52,.24] as const : [.24,.24] as const)) };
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
      vec2 edges = (.5-abs(fract(cell)-.5))*boardPitch;
      float distanceToJoint = min(edges.x,edges.y);
      float face = jointWidth <= 0. ? 1. : smoothstep(jointWidth*.5,jointWidth*.5+1.,distanceToJoint);
      float grain = dot(texture2D(map,oakUv).rgb,vec3(.2126,.7152,.0722));
      diffuseColor.rgb = mix(jointColor, diffuseColor.rgb * (3.8 * grain * (.82+.36*red)), face);
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = mix(.8,oakRoughness.x+oakRoughness.y*texture2D(roughnessMap,oakUv).g,face);
    `).replace('#include <normal_fragment_maps>', `
      vec3 grainNormal = texture2D(normalMap,oakUv).xyz*2.-1.;
      grainNormal.xy = (wide ? grainNormal.yx : grainNormal.xy)*signUV;
      normal = normalize(tbn * normalize(mix(vec3(0.,0.,1.),grainNormal,face)));
    `);
  };
  return material;
}
