import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  configureGpuCacheCapsForTests,
  getCachedMaterial,
  materialCacheSize,
  resetGpuCachesForTests,
  setCachedMaterial,
  textureCacheSize,
  getOrCreateTexture,
  pinCachedMaterial,
} from './gpuCache';

afterEach(() => {
  resetGpuCachesForTests();
});

describe('preview GPU caches', () => {
  it('drops the oldest unpinned material and disposes it', () => {
    configureGpuCacheCapsForTests({ materials: 2 });
    const first = new THREE.MeshStandardMaterial();
    const spy = vi.spyOn(first, 'dispose');
    setCachedMaterial('a', first);
    setCachedMaterial('b', new THREE.MeshStandardMaterial());
    setCachedMaterial('c', new THREE.MeshStandardMaterial());
    expect(materialCacheSize()).toBe(2);
    expect(getCachedMaterial('a')).toBeUndefined();
    expect(spy).toHaveBeenCalled();
  });

  it('keeps a pinned material when newer keys overflow the cap', () => {
    configureGpuCacheCapsForTests({ materials: 2 });
    setCachedMaterial('pinned', new THREE.MeshStandardMaterial());
    pinCachedMaterial('pinned');
    setCachedMaterial('b', new THREE.MeshStandardMaterial());
    setCachedMaterial('c', new THREE.MeshStandardMaterial());
    expect(getCachedMaterial('pinned')).toBeDefined();
    expect(materialCacheSize()).toBeLessThanOrEqual(2);
  });

  it('caps textures and disposes an unreferenced one', () => {
    configureGpuCacheCapsForTests({ textures: 2 });
    const first = new THREE.Texture();
    const spy = vi.spyOn(first, 'dispose');
    getOrCreateTexture('t1', () => first);
    getOrCreateTexture('t2', () => new THREE.Texture());
    getOrCreateTexture('t3', () => new THREE.Texture());
    expect(textureCacheSize()).toBe(2);
    expect(spy).toHaveBeenCalled();
  });
});
