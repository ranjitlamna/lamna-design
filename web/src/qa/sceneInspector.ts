import * as THREE from 'three';
import type { WebGLRenderer } from 'three';

const M = 1000;

function textureImageUrl(tex: THREE.Texture | null | undefined): string | undefined {
  if (!tex?.image) return undefined;
  const img = tex.image as { src?: string };
  return typeof img.src === 'string' ? img.src : undefined;
}

export type QaMaterialSnap = {
  uuid: string;
  name: string;
  color: string;
  mapUrl?: string;
  emissive: string;
  emissiveIntensity: number;
};

export type QaObject = {
  uuid: string;
  name: string;
  type: string;
  lamnaModuleId?: string;
  lamnaRoomId?: string;
  visible: boolean;
  positionMm: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  worldBoxMm: { min: [number, number, number]; max: [number, number, number] };
  geometry: { type: string; vertexCount: number; sizeMm: [number, number, number] };
  material: QaMaterialSnap[];
};

export type QaCounts = {
  byType: Record<string, number>;
  byModuleId: Record<string, number>;
  uniqueMaterials: number;
  uniqueTextures: number;
  uniqueGeometries: number;
};

function vec3ToMm(v: THREE.Vector3): [number, number, number] {
  return [v.x * M, v.y * M, v.z * M];
}

function rotToDeg(e: THREE.Euler): [number, number, number] {
  const r = (n: number) => (n * 180) / Math.PI;
  return [r(e.x), r(e.y), r(e.z)];
}

function snapMaterial(mat: THREE.Material): QaMaterialSnap {
  const m = mat as THREE.MeshStandardMaterial;
  const emissive = m.emissive?.getHexString?.() ?? '000000';
  return {
    uuid: mat.uuid,
    name: mat.name || mat.type,
    color: m.color?.getHexString?.() ? `#${m.color.getHexString()}` : '#888888',
    mapUrl: textureImageUrl(m.map),
    emissive: `#${emissive}`,
    emissiveIntensity: m.emissiveIntensity ?? 0,
  };
}

function materialsOf(mesh: THREE.Mesh): QaMaterialSnap[] {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.filter(Boolean).map(snapMaterial);
}

export function snapshotSceneObjects(
  scene: THREE.Scene,
  filter?: { type?: string; moduleId?: string; roomId?: string; visibleOnly?: boolean }
): QaObject[] {
  const out: QaObject[] = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (filter?.visibleOnly && !obj.visible) return;
    const ud = obj.userData as { lamnaModuleId?: string; lamnaRoomId?: string };
    if (filter?.moduleId && ud.lamnaModuleId !== filter.moduleId) return;
    if (filter?.roomId && ud.lamnaRoomId !== filter.roomId) return;
    if (filter?.type && obj.type !== filter.type) return;

    box.setFromObject(obj);
    box.getSize(size);
    const pos = new THREE.Vector3();
    obj.getWorldPosition(pos);
    const rot = new THREE.Euler().setFromQuaternion(obj.getWorldQuaternion(new THREE.Quaternion()));

    const posAttr = obj.geometry?.attributes?.position;
    const vertexCount = posAttr?.count ?? 0;

    out.push({
      uuid: obj.uuid,
      name: obj.name || obj.type,
      type: obj.type,
      lamnaModuleId: ud.lamnaModuleId,
      lamnaRoomId: ud.lamnaRoomId,
      visible: obj.visible,
      positionMm: vec3ToMm(pos),
      rotationDeg: rotToDeg(rot),
      scale: [obj.scale.x, obj.scale.y, obj.scale.z],
      worldBoxMm: {
        min: vec3ToMm(box.min),
        max: vec3ToMm(box.max),
      },
      geometry: {
        type: obj.geometry?.type ?? 'Unknown',
        vertexCount,
        sizeMm: [size.x * M, size.y * M, size.z * M],
      },
      material: materialsOf(obj),
    });
  });

  return out;
}

export function sceneObjectCounts(scene: THREE.Scene): QaCounts {
  const byType: Record<string, number> = {};
  const byModuleId: Record<string, number> = {};
  const materialIds = new Set<string>();
  const textureIds = new Set<string>();
  const geometryIds = new Set<string>();

  scene.traverse((obj) => {
    byType[obj.type] = (byType[obj.type] ?? 0) + 1;
    if (obj instanceof THREE.Mesh) {
      const mid = (obj.userData as { lamnaModuleId?: string }).lamnaModuleId;
      if (mid) byModuleId[mid] = (byModuleId[mid] ?? 0) + 1;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        materialIds.add(mat.uuid);
        const m = mat as THREE.MeshStandardMaterial;
        if (m.map) textureIds.add(m.map.uuid);
        if (m.normalMap) textureIds.add(m.normalMap.uuid);
        if (m.roughnessMap) textureIds.add(m.roughnessMap.uuid);
      }
      if (obj.geometry) geometryIds.add(obj.geometry.uuid);
    }
  });

  return {
    byType,
    byModuleId,
    uniqueMaterials: materialIds.size,
    uniqueTextures: textureIds.size,
    uniqueGeometries: geometryIds.size,
  };
}

/** Triangles on visible meshes. The WebGL info counter often only sees the last compositor pass. */
export function sceneTriangles(scene: THREE.Scene): number {
  let tris = 0;
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    const geo = obj.geometry;
    if (!geo) return;
    if (geo.index) tris += geo.index.count / 3;
    else if (geo.attributes.position) tris += geo.attributes.position.count / 3;
  });
  return Math.round(tris);
}

export function rendererStats(gl: WebGLRenderer): {
  geometries: number;
  textures: number;
  calls: number;
  triangles: number;
  programs: number;
  pixelRatio: number;
  contextLost: boolean;
} {
  const mem = gl.info.memory;
  const render = gl.info.render;
  return {
    geometries: mem.geometries,
    textures: mem.textures,
    calls: render.calls,
    triangles: render.triangles,
    programs: (mem as { programs?: number }).programs ?? gl.info.programs?.length ?? 0,
    pixelRatio: gl.getPixelRatio(),
    contextLost: gl.getContext().isContextLost(),
  };
}

export type CanvasRegistration = { scene: THREE.Scene; gl: WebGLRenderer; camera?: THREE.Camera };
