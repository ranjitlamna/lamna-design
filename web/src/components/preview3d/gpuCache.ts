import * as THREE from 'three';

/** In-session caps. Eviction disposes GPU resources that nothing in the cache still references. */
export const MATERIAL_CACHE_CAP = 256;
export const TEXTURE_CACHE_CAP = 128;

interface MatEntry {
  mat: THREE.MeshStandardMaterial;
  pinned: number;
}

const materials = new Map<string, MatEntry>();
const textures = new Map<string, THREE.Texture>();

let materialCap = MATERIAL_CACHE_CAP;
let textureCap = TEXTURE_CACHE_CAP;

function touch<K, V>(map: Map<K, V>, key: K): V | undefined {
  const value = map.get(key);
  if (value === undefined) return undefined;
  map.delete(key);
  map.set(key, value);
  return value;
}

function materialUses(tex: THREE.Texture, except?: THREE.Material): boolean {
  for (const entry of materials.values()) {
    if (entry.mat === except) continue;
    const m = entry.mat;
    if (
      m.map === tex ||
      m.normalMap === tex ||
      m.roughnessMap === tex ||
      m.metalnessMap === tex ||
      m.aoMap === tex ||
      m.displacementMap === tex
    ) {
      return true;
    }
  }
  return false;
}

function dropTexture(tex: THREE.Texture) {
  for (const [key, value] of textures) {
    if (value === tex) textures.delete(key);
  }
  tex.dispose();
}

function disposeMaterial(mat: THREE.MeshStandardMaterial) {
  const maps = [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap, mat.displacementMap];
  mat.map = null;
  mat.normalMap = null;
  mat.roughnessMap = null;
  mat.metalnessMap = null;
  mat.aoMap = null;
  mat.displacementMap = null;
  mat.dispose();
  for (const tex of maps) {
    if (!tex || materialUses(tex)) continue;
    dropTexture(tex);
  }
}

function evictMaterials() {
  let guard = materials.size + 1;
  while (materials.size > materialCap && guard-- > 0) {
    const oldest = materials.keys().next().value as string | undefined;
    if (oldest === undefined) return;
    const entry = materials.get(oldest);
    if (!entry) return;
    if (entry.pinned > 0) {
      materials.delete(oldest);
      materials.set(oldest, entry);
      continue;
    }
    materials.delete(oldest);
    disposeMaterial(entry.mat);
  }
}

function evictTextures() {
  let guard = textures.size + 1;
  while (textures.size > textureCap && guard-- > 0) {
    const oldest = textures.keys().next().value as string | undefined;
    if (oldest === undefined) return;
    const tex = textures.get(oldest);
    if (!tex) return;
    if (materialUses(tex)) {
      textures.delete(oldest);
      textures.set(oldest, tex);
      continue;
    }
    textures.delete(oldest);
    tex.dispose();
  }
}

export function getCachedMaterial(key: string): THREE.MeshStandardMaterial | undefined {
  return touch(materials, key)?.mat;
}

export function setCachedMaterial(key: string, mat: THREE.MeshStandardMaterial): void {
  const prev = materials.get(key);
  if (prev && prev.mat !== mat) disposeMaterial(prev.mat);
  materials.delete(key);
  materials.set(key, { mat, pinned: prev?.pinned ?? 0 });
  evictMaterials();
}

/** useMemo holders call this so a one-shot lookup is not evicted while the mesh is mounted. */
export function pinCachedMaterial(key: string): void {
  const entry = materials.get(key);
  if (!entry) return;
  entry.pinned += 1;
}

export function unpinCachedMaterial(key: string): void {
  const entry = materials.get(key);
  if (!entry) return;
  entry.pinned = Math.max(0, entry.pinned - 1);
  evictMaterials();
}

export function getOrCreateTexture(key: string, create: () => THREE.Texture): THREE.Texture {
  const hit = touch(textures, key);
  if (hit) return hit;
  const tex = create();
  textures.set(key, tex);
  evictTextures();
  return tex;
}

export function materialCacheSize(): number {
  return materials.size;
}

export function textureCacheSize(): number {
  return textures.size;
}

export function configureGpuCacheCapsForTests(caps: { materials?: number; textures?: number }): void {
  if (caps.materials != null) materialCap = caps.materials;
  if (caps.textures != null) textureCap = caps.textures;
}

export function resetGpuCachesForTests(): void {
  for (const entry of materials.values()) disposeMaterial(entry.mat);
  materials.clear();
  for (const tex of textures.values()) tex.dispose();
  textures.clear();
  materialCap = MATERIAL_CACHE_CAP;
  textureCap = TEXTURE_CACHE_CAP;
}
