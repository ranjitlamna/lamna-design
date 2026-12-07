import { expect, it } from 'vitest';
import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, SpotLight, Vector2 } from 'three';
import { currentSurfaceTarget, pickCentreSurface, registerSurfaceTarget, spotBeamImpact, sunReachesSurfaceFront } from './previewSurfaceTarget';
import { stillFramingCamera } from './viewportBlenderCamera';

it('picks behind the foreground clip plane in an off-axis still preview', () => {
  const camera = stillFramingCamera({ pos: [0, 0, 1.5], target: [0, -4, 1.5], fovDeg: 65, nearClipM: 3.23 });
  const room = new Group();
  const foreground = new Mesh(new BoxGeometry(16, 6, .02), new MeshBasicMaterial());
  foreground.position.set(0, 1.5, -3);
  const background = new Mesh(new BoxGeometry(16, 6, .02), new MeshBasicMaterial());
  background.position.set(0, 1.5, -4);
  room.add(foreground, background);
  expect(camera.near).toBe(3.23);
  expect(pickCentreSurface(camera, room, new Vector2(.8, 0))?.y).toBe(-3990);
});

it('places a highlight along the reflected viewing ray and stops short of intervening furniture', () => {
  const camera = new PerspectiveCamera(50, 1, .1, 20);
  camera.position.set(0, 1, 3);
  camera.lookAt(0, 1, 0);
  const room = new Group();
  const panel = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ side: DoubleSide }));
  panel.rotation.y = Math.PI / 4;
  panel.scale.set(2, .8, .6);
  panel.position.y = 1;
  room.add(panel);
  const pick = pickCentreSurface(camera, room, new Vector2(), false, 1000);
  expect(pick).toMatchObject({ x: 0, y: 0, z: 1000, reflectionSource: { x: 1000, z: 1000 } });
  expect(pick?.reflectionSource?.y).toBeCloseTo(0);
  const facing = pickCentreSurface(camera, room, new Vector2(), false, undefined, true)?.surfaceNormal;
  expect(facing?.x).toBeCloseTo(Math.SQRT1_2);
  expect(facing?.y).toBeCloseTo(Math.SQRT1_2);
  expect(facing?.z).toBeCloseTo(0);
  const cabinet = new Mesh(new BoxGeometry(.1, 1, 1), new MeshBasicMaterial());
  cabinet.position.set(.5, 1, 0);
  room.add(cabinet);
  expect(pickCentreSurface(camera, room, new Vector2(), false, 1000)?.reflectionSource?.x).toBe(420);
  cabinet.position.x = .07;
  expect(pickCentreSurface(camera, room, new Vector2(), false, 1000)?.reflectionSource).toBeUndefined();
});

it('rejects direct sun behind a picked face and allows partial light at a grazing angle', () => {
  const front = { x: 0, y: 1, z: 0 };
  expect(sunReachesSurfaceFront(front, { azimuthDeg: 180, elevationDeg: 12 }, .53)).toBe(false);
  expect(sunReachesSurfaceFront(front, { azimuthDeg: 30, elevationDeg: 12 }, .53)).toBe(true);
  expect(sunReachesSurfaceFront(front, { azimuthDeg: 91, elevationDeg: 0 }, .53)).toBe(false);
  expect(sunReachesSurfaceFront(front, { azimuthDeg: 91, elevationDeg: 0 }, 5)).toBe(true);
});

it('keeps a reflected source below the closed room ceiling in an eye-level still', () => {
  const camera = new PerspectiveCamera(50, 1, .1, 20);
  camera.position.set(0, 1.6, 1);
  camera.lookAt(0, .9, 0);
  const room = new Group();
  const top = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ side: DoubleSide }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = .9;
  room.add(top);
  const lid = { height: 2.5, outline: [{ x: -3000, y: -3000 }, { x: 3000, y: -3000 },
    { x: 3000, y: 3000 }, { x: -3000, y: 3000 }] };
  expect(pickCentreSurface(camera, room, new Vector2(), false, 5000)?.reflectionSource?.z).toBeGreaterThan(2500);
  expect(pickCentreSurface(camera, room, new Vector2(), false, 5000, false, lid)?.reflectionSource?.z).toBeLessThan(2500);
  expect(pickCentreSurface(camera, room, new Vector2(), false, 5000, false, lid, 300)?.reflectionSource?.z).toBeLessThan(2200);
  const shifted = { ...lid, outline: lid.outline.map(point => ({ ...point, y: point.y + 10000 })) };
  expect(pickCentreSurface(camera, room, new Vector2(), false, 5000, false, shifted)?.reflectionSource?.z).toBeGreaterThan(2500);
  camera.position.y = 3;
  camera.lookAt(0, .9, 0);
  expect(pickCentreSurface(camera, room, new Vector2(), false, 5000, false, lid)?.reflectionSource?.z).toBeGreaterThan(2500);
});

it('keeps a reflected softbox above the floor when aiming at a low front', () => {
  const camera = new PerspectiveCamera(50, 1, .1, 20);
  camera.position.set(0, 1.5, 1.2);
  camera.lookAt(0, .45, 0);
  const room = new Group();
  const front = new Mesh(new PlaneGeometry(1, .8), new MeshBasicMaterial({ side: DoubleSide }));
  front.position.y = .45;
  room.add(front);

  const small = pickCentreSurface(camera, room, new Vector2(), false, 1000, false, undefined, 200);
  expect(small?.reflectionSource?.z).toBeGreaterThan(200);
  expect(pickCentreSurface(camera, room, new Vector2(), false, 1000, false, undefined, 500)?.reflectionSource).toBeUndefined();
});

it('targets the visible face in plan millimetres, through hidden picking meshes', () => {
  const camera = new PerspectiveCamera(50, 1, .1, 20);
  camera.position.set(2, 1.6, 6);
  camera.lookAt(2, 1.6, 0);
  const room = new Group();
  room.position.x = 2;
  const wall = new Mesh(new BoxGeometry(4, 3, .2), new MeshBasicMaterial());
  wall.position.set(0, 1.5, 1);
  room.add(wall);
  const picker = new Mesh(wall.geometry, new MeshBasicMaterial({ transparent: true, opacity: 0 }));
  picker.position.copy(wall.position);
  picker.position.z = 2;
  room.add(picker);
  expect(pickCentreSurface(camera, room)).toEqual({ x: 2000, y: 1100, z: 1600 });
  const offCentre = pickCentreSurface(camera, room, new Vector2(.4, .2));
  expect(offCentre?.x).toBeGreaterThan(2000);
  expect(offCentre?.z).toBeGreaterThan(1600);
  expect(offCentre?.y).toBe(1100);
  wall.userData.lamnaClearWindowPane = true;
  expect(pickCentreSurface(camera, room, new Vector2(), true)).toBeUndefined();
  wall.visible = false;
  expect(pickCentreSurface(camera, room)).toBeUndefined();
});

it('keeps the current room picker when an older canvas unmounts', () => {
  const first = registerSurfaceTarget(() => undefined);
  const value = { x: 400, y: 1200, z: 920 };
  const last = registerSurfaceTarget(id => id === 'bath' ? value : undefined);
  first();
  expect(currentSurfaceTarget('bath')).toEqual(value);
  expect(currentSurfaceTarget('bed')).toBeUndefined();
  last();
  expect(currentSurfaceTarget('bath')).toBeUndefined();
});

it('checks the first real receiver along a mounted spot, before or beyond its aim', () => {
  const room = new Group();
  const lamp = new SpotLight();
  lamp.position.set(0, 1, 2);
  lamp.target.position.set(0, 1, 0);
  lamp.userData.lamnaSpotFixtureId = 'spot';
  const receiver = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial());
  receiver.position.set(0, 1, .5);
  room.add(lamp as unknown as Parameters<typeof room.add>[0], receiver);
  expect(spotBeamImpact(room, 'other')).toBeUndefined();
  expect(spotBeamImpact(room, 'spot')).toEqual({ offsetMm: -500 });
  receiver.position.z = -.7;
  expect(spotBeamImpact(room, 'spot')).toEqual({ offsetMm: 700 });
  receiver.userData.lamnaClearWindowPane = true;
  expect(spotBeamImpact(room, 'spot')).toEqual({ open: true });
});
