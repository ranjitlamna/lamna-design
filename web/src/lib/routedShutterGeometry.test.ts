import { expect, it } from 'vitest';
import * as THREE from 'three';
import { cabinetPresetRecess, resolveShutterFace, type PanelSolid } from '@lamna/parametric';
import { routedShutterGeometry } from './routedShutterGeometry';
import { addCatalogueMetreUvs } from './cataloguePanelPreview';

it('shows a raised field, a sloped shoulder and the frame at their proper depths', () => {
  const solid = { width: 600, length: 700, thick: 18, boxSize: [600, 700, 18],
    role: 'shutter', thicknessAxis: [0, 0, 1] } as PanelSolid;
  const geometry = routedShutterGeometry(solid, undefined, [], cabinetPresetRecess(solid, 'raised'))!;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const depth = (fromEdgeMm: number) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(fromEdgeMm / 1000 - .3, 0, .1), new THREE.Vector3(0, 0, -1));
    return 9 - ray.intersectObject(mesh)[0]!.point.z * 1000;
  };
  expect(depth(35)).toBeCloseTo(0);
  expect(depth(63)).toBeCloseTo(5);
  expect(depth(70)).toBeGreaterThan(0);
  expect(depth(72)).toBeLessThan(depth(70));
  expect(depth(90)).toBeCloseTo(0);
  expect(depth(300)).toBeCloseTo(0);
  geometry.dispose();
});

it('cuts the saved depth, including crossing, full-span and through grooves', () => {
  const regions = [
    { id:'shallow', kind:'groove' as const, depthMm:2, poly:[{x:0,y:.3},{x:1,y:.3}] },
    { id:'deep', kind:'groove' as const, depthMm:9, poly:[{x:.2,y:.4},{x:.8,y:.4}] },
    { id:'cross', kind:'groove' as const, depthMm:5, poly:[{x:.5,y:.1},{x:.5,y:.6}] },
    { id:'through', kind:'groove' as const, depthMm:18, poly:[{x:.2,y:.8},{x:.8,y:.8}] },
  ];
  const solid = { width:600, length:700, thick:18, boxSize:[600,700,18],role:'shutter',
    shutterFace:resolveShutterFace({grooveWidthMm:12, regions},600,700) } as PanelSolid;
  const geometry = routedShutterGeometry(solid)!;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const hit = (x:number, y:number) => new THREE.Raycaster(
    new THREE.Vector3((x-.5)*.6,(y-.5)*.7,.1), new THREE.Vector3(0,0,-1)).intersectObject(mesh)[0];
  for (const [x,y,depth] of [[.7,.7,0],[.6,.3,2],[.6,.4,9],[.5,.3,5],[.5,.4,9]]) {
    expect(9-hit(x!,y!)!.point.z*1000).toBeCloseTo(depth!,3);
  }
  expect(hit(.65,.8)).toBeUndefined();
  expect(geometry.groups.some(g => g.materialIndex === 6)).toBe(true);
  expect(Array.from(geometry.getAttribute('uv').array).every(Number.isFinite)).toBe(true);
  addCatalogueMetreUvs(geometry);
  const front = hit(.7,.7);
  expect(front?.uv1?.x).toBeCloseTo(.5+.2*.6, 5);
  expect(front?.uv1?.y).toBeCloseTo(.5+.2*.7, 5);
});

it('rounds the outside before cutting and assigns core only to the cut', () => {
  const solid = { width:600, length:700, thick:18, boxSize:[600,700,18], role:'shutter',
    shutterFace:resolveShutterFace({grooveWidthMm:12,regions:[
      {id:'groove',kind:'groove',depthMm:5,poly:[{x:.2,y:.4},{x:.8,y:.4}]},
    ]},600,700) } as PanelSolid;
  const geometry = routedShutterGeometry(solid, undefined, [], undefined, 6)!;
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(geometry, Array.from({length:7},()=>material));
  const hit = (x:number,y:number) => new THREE.Raycaster(
    new THREE.Vector3((x-.5)*.6,(y-.5)*.7,.1), new THREE.Vector3(0,0,-1)).intersectObject(mesh)[0]!;
  const round = hit(.998,.6);
  expect(round.point.z).toBeLessThan(.007);
  expect(round.face?.materialIndex).not.toBe(6);
  expect(hit(.6,.4).face?.materialIndex).toBe(6);
  expect(hit(.6,.4).point.z).toBeCloseTo(.004,5);
  geometry.dispose();
  material.dispose();
});
