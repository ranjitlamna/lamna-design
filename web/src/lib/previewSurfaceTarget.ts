import { InstancedMesh, Matrix3, Matrix4, Mesh, Raycaster, SpotLight, Vector2, Vector3, type Group, type Intersection, type PerspectiveCamera } from 'three';
import type { LightFixture } from '@lamna/types';
import { pointInPolygon } from './geometry';

type Target = Required<NonNullable<LightFixture['target']>>;
type Surface = Target & { reflectionSource?: Target; surfaceNormal?: Target };
type RoomLid = { height: number; outline: { x: number; y: number }[] };
type FramePick = { camera: PerspectiveCamera; ndc: Vector2; clearGlass: boolean; highlightDistanceMm?: number;
  includeNormal?: boolean; highlightRadiusMm?: number };
type ReadSurface = (roomId: string, frame?: FramePick, includeNormal?: boolean) => Surface | undefined;
let read: ReadSurface | undefined;
type BeamImpact = { offsetMm: number } | { open: true };
type ReadBeamImpact = (roomId: string, fixtureId: string) => BeamImpact | undefined;
let readBeamImpact: ReadBeamImpact | undefined;

export function registerSurfaceTarget(reader: ReadSurface) {
  read = reader;
  return () => { if (read === reader) read = undefined; };
}

export function currentSurfaceTarget(roomId: string, frame?: FramePick, includeNormal?: boolean) {
  return read?.(roomId, frame, includeNormal);
}

export function registerBeamImpact(reader: ReadBeamImpact) {
  readBeamImpact = reader;
  return () => { if (readBeamImpact === reader) readBeamImpact = undefined; };
}

export function currentBeamImpact(roomId: string, fixtureId: string) {
  return readBeamImpact?.(roomId, fixtureId);
}

function visibleSurface(hit: Intersection) {
  const material = (hit.object as Mesh).material;
  const face = Array.isArray(material) ? material[hit.face?.materialIndex ?? 0] : material;
  return face?.visible && face.colorWrite && !(face.transparent && face.opacity === 0);
}

/** Trace the editor's actual mounted spotlight along its centre ray. */
export function spotBeamImpact(room: Group, fixtureId: string): BeamImpact | undefined {
  room.updateWorldMatrix(true, true);
  let lamp: SpotLight | undefined;
  const meshes: Mesh[] = [];
  room.traverseVisible(object => {
    if (object instanceof SpotLight && object.userData.lamnaSpotFixtureId === fixtureId) lamp ??= object;
    if (object instanceof Mesh && !object.userData.lamnaClearWindowPane) meshes.push(object);
  });
  if (!lamp) return;
  const from = lamp.getWorldPosition(new Vector3());
  const direction = lamp.target.getWorldPosition(new Vector3()).sub(from);
  const aimDistance = direction.length();
  if (aimDistance < .002) return;
  const probe = new Raycaster(from, direction.normalize(), .002, 100);
  const hit = probe.intersectObjects(meshes, false).find(visibleSurface);
  return hit ? { offsetMm: Math.round((hit.distance - aimDistance) * 1000) } : { open: true };
}

/** First visible room surface under the view centre or supplied NDC point, in design millimetres. */
export function pickCentreSurface(camera: PerspectiveCamera, room: Group, ndc = new Vector2(), clearGlass = false,
  highlightDistanceMm?: number, includeNormal = false, lid?: RoomLid, highlightRadiusMm = 0): Surface | undefined {
  room.updateWorldMatrix(true, true);
  camera.updateWorldMatrix(true, false);
  const ray = new Raycaster();
  ray.setFromCamera(ndc, camera);
  const axialComponent = ray.ray.direction.dot(camera.getWorldDirection(new Vector3()));
  ray.near = camera.near / axialComponent;
  ray.far = camera.far / axialComponent;
  ray.layers.mask = camera.layers.mask;
  const meshes: Mesh[] = [];
  room.traverseVisible(object => {
    if (object instanceof Mesh && !(clearGlass && object.userData.lamnaClearWindowPane)) meshes.push(object);
  });
  const hit = ray.intersectObjects(meshes, false).find(visibleSurface);
  if (!hit || hit.point.y < 0 || hit.point.y > 100) return;
  const toPlan = (p: Vector3): Target => ({ x: Math.round(p.x * 1000), y: Math.round(p.z * 1000), z: Math.round(p.y * 1000) });
  const point: Surface = toPlan(hit.point);
  const normal = includeNormal ? hit.face?.normal ?? hit.normal : hit.normal ?? hit.face?.normal;
  if ((!highlightDistanceMm && !includeNormal) || !normal) return point;
  const world = hit.object.matrixWorld.clone();
  if (hit.object instanceof InstancedMesh && hit.instanceId !== undefined) {
    const instance = new Matrix4();
    hit.object.getMatrixAt(hit.instanceId, instance);
    world.multiply(instance);
  }
  const facing = normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(world));
  if (includeNormal) {
    if (facing.dot(ray.ray.direction) > 0) facing.negate();
    point.surfaceNormal = { x: facing.x, y: facing.z, z: facing.y };
  }
  if (!highlightDistanceMm) return point;
  // Trace the view ray back out along the optical reflection, including smooth
  // vertex normals on curved metal and non-uniformly scaled furniture.
  const reflected = ray.ray.direction.clone().reflect(facing);
  let reach = highlightDistanceMm / 1000;
  if (reflected.y < 0) {
    const floorClearance = highlightRadiusMm / 1000;
    reach = Math.min(reach, (hit.point.y - floorClearance) / -reflected.y - .03);
  }
  if (reflected.y > 0) reach = Math.min(reach, (100 - hit.point.y) / reflected.y - .03);
  // The editor leaves the top open, but the native still closes it for eye-level views.
  if (lid && ray.ray.origin.y < lid.height && reflected.y > 0) {
    const distance = (lid.height - hit.point.y) / reflected.y;
    const safeDistance = distance - highlightRadiusMm / (1000 * reflected.y);
    if (distance > 0 && safeDistance < reach + .03) {
      const crossing = hit.point.clone().addScaledVector(reflected, Math.max(0, safeDistance));
      if (pointInPolygon({ x: crossing.x * 1000, y: crossing.z * 1000 }, lid.outline)) {
        reach = safeDistance - .03;
      }
    }
  }
  ray.set(hit.point, reflected);
  ray.near = .002;
  ray.far = reach + .03;
  const obstruction = ray.intersectObjects(meshes, false).find(visibleSurface);
  if (obstruction) reach = Math.min(reach, obstruction.distance - .03);
  if (reach < .05) return point;
  return { ...point, reflectionSource: toPlan(hit.point.clone().addScaledVector(reflected, reach)) };
}

/** Whether any of the sun's disk can illuminate the camera-facing side of a picked surface. */
export function sunReachesSurfaceFront(normal: Target, direction: { azimuthDeg: number; elevationDeg: number },
  sunDiameterDeg: number): boolean {
  const radians = Math.PI / 180;
  const azimuth = direction.azimuthDeg * radians;
  const elevation = direction.elevationDeg * radians;
  const incidence = (normal.x * Math.sin(azimuth) + normal.y * Math.cos(azimuth)) * Math.cos(elevation)
    + normal.z * Math.sin(elevation);
  return incidence > -Math.sin(sunDiameterDeg * radians / 2);
}
