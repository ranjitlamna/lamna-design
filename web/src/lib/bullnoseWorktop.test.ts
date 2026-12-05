import { expect, it } from 'vitest';
import * as THREE from 'three';
import { bullnoseWorktop } from './bullnoseWorktop';

it.each([.016,.04,.055])('rolls a %s m slab inside its outline and leaves the opening square', thickness => {
  const pts = (p: number[][]) => p.map(([x,y]) => new THREE.Vector2(x,y).rotateAround(new THREE.Vector2(),.31).add(new THREE.Vector2(8,5)));
  const corners = pts([[0,0],[1,0],[1,.6],[.53,.6],[.53,.9],[0,.9]]);
  const shape = new THREE.Shape(corners);
  shape.holes = [new THREE.Path(pts([[.2,.19],[.2,.38],[.78,.38],[.78,.19]]))];
  const g = bullnoseWorktop(shape, thickness);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  const height = (x: number,y: number,fromBottom=false) => {
    const p=pts([[x,y]])[0]!;
    return new THREE.Raycaster(new THREE.Vector3(p.x,p.y,fromBottom?1:-1),new THREE.Vector3(0,0,fromBottom?-1:1))
      .intersectObject(m)[0]?.point.z;
  };
  const r=thickness/2;
  for (const t of [.02,.1,.4,.8]) {
    for (const side of [false,true]) {
      const z=height(.47,t*r,side);
      expect(z).toBeDefined();
      expect(Math.abs(Math.hypot(r*(1-t),z!-r)-r)).toBeLessThan(r*.003+.000015);
    }
  }
  expect(height(.47,-.0002)).toBeUndefined();
  expect(height(.47,.00012)).toBeDefined();
  expect(height(.47,.19015)).toBeUndefined();
  expect(height(.47,.18985)).toBeCloseTo(0,5);
  expect(height(.47,.18985,true)).toBeCloseTo(thickness,5);
  expect(height(.7,.75)).toBeUndefined();
  m.material.dispose();g.dispose();
});
