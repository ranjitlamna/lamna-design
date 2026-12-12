import * as THREE from 'three';
import { expect, it } from 'vitest';
import { groupWorktopEdgeMaterial, worktopGeometry } from './worktopGeometry';

it.each([.006, .04, .055])('keeps the finished envelope and through-opening for a %s m eased slab', thickness => {
  const points = (xy: number[][]) => xy.map(([x,y]) => new THREE.Vector2(x,y));
  const shape = new THREE.Shape(points([[0,0],[1,0],[1,.6],[.5,.6],[.5,.9],[0,.9]]));
  shape.holes.push(new THREE.Path(points([[.2,.2],[.2,.4],[.7,.4],[.7,.2]])));
  const g = worktopGeometry(shape, thickness, 'eased');
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({side: THREE.DoubleSide}));
  const depth = (x: number,y: number) => new THREE.Raycaster(new THREE.Vector3(x,y,-1), new THREE.Vector3(0,0,1))
    .intersectObject(mesh)[0]?.point.z;
  g.computeBoundingBox();
  expect(g.boundingBox!.min.length()).toBeCloseTo(0,6);
  for (const [i, expected] of [1,.9,thickness].entries()) expect(g.boundingBox!.max.toArray()[i]).toBeCloseTo(expected,6);
  expect(depth(.45,-.0001)).toBeUndefined();
  expect(depth(.45,.0001)!).toBeGreaterThan(.0005);
  expect(depth(.45,.0016)).toBeCloseTo(0,6);
  expect(depth(.45,.2001)).toBeUndefined();
  expect(depth(.45,.1999)!).toBeGreaterThan(.0005);
  expect(depth(.45,.1984)).toBeCloseTo(0,6);
  expect(depth(.75,.75)).toBeUndefined();
  mesh.material.dispose();g.dispose();
});

it('leaves sub-6 mm stock square, like the native worker', () => {
  const s = new THREE.Shape([new THREE.Vector2(), new THREE.Vector2(1,0), new THREE.Vector2(0,1)]);
  const a=worktopGeometry(s,.005,'eased'), b=worktopGeometry(s,.005,'square');
  expect(a.getAttribute('position').array).toEqual(b.getAttribute('position').array);
  a.dispose();b.dispose();
});

it('cuts an ogee into the outer rim but leaves the sink wall vertical', () => {
  const ring = (x: number,y: number,w: number,h: number) =>
    [[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>new THREE.Vector2(a,b));
  const shape = new THREE.Shape(ring(0,0,1,.6));
  shape.holes.push(new THREE.Path(ring(.25,.2,.5,.2)));
  const geometry = worktopGeometry(shape,.04,'ogee');
  const mesh = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  const hit = (y: number) => new THREE.Raycaster(new THREE.Vector3(.5,y,-1),new THREE.Vector3(0,0,1)).intersectObject(mesh)[0];
  expect(hit(.006)?.point.z).toBeCloseTo(.011,5);
  expect(hit(.013)?.point.z).toBeCloseTo(0,6);
  expect(hit(.19999)?.point.z).toBeCloseTo(0,6);
  expect(hit(.20001)).toBeUndefined();
  mesh.material.dispose();geometry.dispose();
});


it.each(['square', 'eased', 'bullnose', 'ogee'] as const)('groups the cap and cut edges of the %s slab', profile => {
  const ring = (x: number, y: number, w: number, h: number) =>
    [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => new THREE.Vector2(a, b));
  const shape = new THREE.Shape(ring(0, 0, 1, .6));
  shape.holes.push(new THREE.Path(ring(.3, .2, .4, .2)));
  const geometry = worktopGeometry(shape, .036, profile);
  groupWorktopEdgeMaterial(geometry, .036);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const slab = new THREE.Mesh(geometry, [material, material]);
  const slot = (start: THREE.Vector3, direction: THREE.Vector3) =>
    new THREE.Raycaster(start, direction).intersectObject(slab)[0]?.face?.materialIndex;
  expect(slot(new THREE.Vector3(.5, .12, -.1), new THREE.Vector3(0, 0, 1))).toBe(0);
  expect(slot(new THREE.Vector3(-.1, .12, .018), new THREE.Vector3(1, 0, 0))).toBe(1);
  expect(slot(new THREE.Vector3(.5, .3, .018), new THREE.Vector3(0, 1, 0))).toBe(1);
  material.dispose();
  geometry.dispose();
});
