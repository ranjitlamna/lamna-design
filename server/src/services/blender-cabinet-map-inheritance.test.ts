import { expect, it, vi } from 'vitest';
import { stampOrgAlbedoOnScene, type BlenderScene } from './blender-renderer.js';

vi.mock('../db.js', () => ({ prisma: { material: { findMany: vi.fn(async () => [{ id: 'local', name: 'Local white' }]) } } }));
vi.mock('../lib/materialAlbedo.js', () => ({ findMaterialAlbedoUrl: vi.fn(), fsPathFromUploadUrl: vi.fn() }));
vi.mock('../lib/cabinetSurfaceMap.js', () => ({
  findCabinetSurfaceMap: vi.fn(async (_org, _id, kind) => ({ file: `${kind}.png` })),
}));

it('keeps optical maps when only back sheen changes, not on a distinct back finish', async () => {
  const part = { cabinetFront: true as const, materialName: 'Local white', x: 0, z: 0, width: 300, height: 600, depth: 18,
    color: '#ffffff', innerFace: { index: 5, name: 'Local white', color: '#ffffff' } };
  const satin = { ...part, innerFace: { ...part.innerFace, roughness: .36, cabinetRoughnessRange: [0, .72] as [number, number] } };
  const distinct = { ...part, innerFace: { ...part.innerFace, id: 151 } };
  const catalogue = { ...part, laminateMasterId: 150, innerFace: { ...part.innerFace, id: 150 } };
  const room: BlenderScene['rooms'][number] = { width: 3000, depth: 3000, height: 2600, walls: [], modules: [part, satin, distinct, catalogue], lights: [] };
  await stampOrgAlbedoOnScene({ rooms: [room] }, 'org');
  expect(room.modules[0]).toMatchObject({ cabinetNormal: 'normal.png', cabinetRoughness: 'roughness.png',
    cabinetMetalness: 'metalness.png', innerFace: { cabinetNormal: 'normal.png', cabinetRoughness: 'roughness.png', cabinetMetalness: 'metalness.png' } });
  expect(room.modules[1]!.innerFace).toMatchObject({ cabinetNormal: 'normal.png', cabinetRoughness: 'roughness.png', cabinetRoughnessRange: [0, .72] });
  expect(room.modules[2]!.innerFace).not.toHaveProperty('cabinetNormal');
  expect(room.modules[2]!.innerFace).not.toHaveProperty('cabinetMetalness');
  expect(room.modules[3]).not.toHaveProperty('cabinetNormal');
  expect(room.modules[3]).not.toHaveProperty('cabinetMetalness');
});
