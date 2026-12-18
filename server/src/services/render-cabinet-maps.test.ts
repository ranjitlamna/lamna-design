import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { saveCabinetSurfaceMap, deleteCabinetSurfaceMap, laminateSurfaceMapKey } from '../lib/cabinetSurfaceMap.js';
import { materialAlbedoFs } from '../lib/materialAlbedo.js';
import { applyPinnedCabinetMaps, applyPinnedLaminateMaps, applyPinnedWorktopMaps, type BlenderScene } from './blender-renderer.js';
import { renderSwatchPath } from './render-catalogue-swatches.js';
import { CabinetMapSnapshotSchema, LaminateMapSnapshotSchema, WorktopMapSnapshotSchema, snapshotCabinetMaps,
  snapshotLaminateMaps, snapshotWorktopMaps, verifyPinnedCabinetMaps } from './render-cabinet-maps.js';

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock('../db.js', () => ({ prisma: { material: { findMany } } }));

it('keeps two same-name photos distinct and resolves saved IDs through a rename', async () => {
  const previous = env.UPLOAD_DIR;
  env.UPLOAD_DIR = await mkdtemp(path.join(os.tmpdir(), 'lamna-local-finish-id-'));
  try {
    const names = [{ name: 'Shared oak', id: 'a' }, { name: 'Shared oak', id: 'b' }];
    const photos = await Promise.all(names.map(async ({ id }, index) => {
      const image = new PNG({ width: 1, height: 1 });
      image.data.set([index ? 30 : 190, index ? 150 : 42, 80, 255]);
      const bytes = PNG.sync.write(image);
      const file = materialAlbedoFs('org', id, 'png');
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
      return bytes;
    }));
    const part = { cabinetFront: true as const, materialName: 'Shared oak', x: 0, z: 0, width: 600, depth: 18, height: 720 };
    const parts = names.map(({ id }) => ({ ...part, localMaterialId: id, albedo: undefined as string | undefined }));
    findMany.mockResolvedValue(names.slice().reverse());
    const snapshot = await snapshotCabinetMaps('org', parts, 1);
    expect(Object.keys(snapshot)).toEqual(['id:a', 'id:b']);
    const scene: BlenderScene = { rooms: [{ width: 3000, depth: 3000, height: 2600, walls: [], lights: [], modules: parts }] };
    applyPinnedCabinetMaps(scene, snapshot, 1);
    expect(await Promise.all(parts.map(panel => readFile(panel.albedo!)))).toEqual(photos);
    await expect(snapshotCabinetMaps('org', [part], 1)).rejects.toThrow('Multiple cabinet finishes');
    findMany.mockResolvedValue([{ ...names[0], name: 'Renamed oak' }, names[1]]);
    expect(await snapshotCabinetMaps('org', [parts[0]!], 1)).toEqual({ 'id:a': snapshot['id:a'] });
    expect(await snapshotCabinetMaps('org', [part], 1)).toEqual({ 'name:Shared oak': snapshot['id:b'] });
    findMany.mockResolvedValue([names[1]]);
    await expect(snapshotCabinetMaps('org', [parts[0]!], 1)).rejects.toThrow('selected cabinet finish is unavailable');
  } finally {
    const folder = env.UPLOAD_DIR;
    env.UPLOAD_DIR = previous;
    await rm(folder, { recursive: true, force: true });
  }
});

it('freezes only selected cabinet map bytes, including absence, and checks archive availability', async () => {
  const was = env.UPLOAD_DIR;
  const temp = await mkdtemp(path.join(os.tmpdir(), 'lamna-cabinet-maps-'));
  env.UPLOAD_DIR = temp;
  try {
    const part = { cabinetFront: true as const, materialName: 'QA white', x: 0, z: 0,
      width: 600, depth: 18, height: 720, color: '#ffffff', cabinetNormal: 'live.png', cabinetMetalness: 'live-metal.png',
      innerFace: { index: 5, name: 'QA white', color: '#ffffff', cabinetNormal: 'live.png', cabinetMetalness: 'live-metal.png', roughness: .36,
        cabinetRoughnessRange: [0, .72] as [number, number] } };
    const other = { ...part, cabinetFront: undefined, cabinetNormal: 'not a front.png', cabinetMetalness: undefined };
    const catalogue = { ...part, laminateMasterId: 150, cabinetNormal: undefined, cabinetMetalness: undefined, innerFace: undefined };
    const scene: BlenderScene = { rooms: [{ width: 3000, depth: 3000, height: 2600, walls: [], lights: [], modules: [part, other, catalogue] }] };
    findMany.mockResolvedValue([{ name: 'QA white', id: 'material' }]);
    const absent = await snapshotCabinetMaps('org', scene.rooms[0]!.modules);
    expect(absent).toEqual({});
    const first = Buffer.from('original');
    await saveCabinetSurfaceMap('org', 'material', 'normal', first);
    await saveCabinetSurfaceMap('org', 'material', 'roughness', Buffer.from('green channel'));
    await saveCabinetSurfaceMap('org', 'material', 'metalness', Buffer.from('blue channel'));
    const albedoFile = materialAlbedoFs('org', 'material', 'jpg');
    await writeFile(albedoFile, 'base color');
    const locked = CabinetMapSnapshotSchema.parse(await snapshotCabinetMaps('org', scene.rooms[0]!.modules));
    const filename = locked['QA white']!.normal!;
    await saveCabinetSurfaceMap('org', 'material', 'normal', Buffer.from('replacement'));
    const newer = await snapshotCabinetMaps('org', scene.rooms[0]!.modules);
    expect(newer['QA white']!.normal).not.toBe(filename);
    await deleteCabinetSurfaceMap('org', 'material', 'normal');
    await deleteCabinetSurfaceMap('org', 'material', 'metalness');
    await rm(albedoFile);

    await verifyPinnedCabinetMaps(locked);
    applyPinnedCabinetMaps(scene, locked);
    expect(part.cabinetNormal).toBe(renderSwatchPath(filename));
    expect(part.innerFace.cabinetNormal).toBe(part.cabinetNormal);
    expect(part.cabinetMetalness).toBe(renderSwatchPath(locked['QA white']!.metalness!));
    expect(part.innerFace.cabinetMetalness).toBe(part.cabinetMetalness);
    expect(await readFile(part.cabinetMetalness!, 'utf8')).toBe('blue channel');
    expect(catalogue.cabinetMetalness).toBeUndefined();
    expect(part.innerFace).toMatchObject({ cabinetRoughness: renderSwatchPath(locked['QA white']!.roughness!),
      cabinetRoughnessRange: [0, .72] });
    expect(await readFile(part.cabinetNormal)).toEqual(first);
    expect(await readFile(renderSwatchPath(locked['QA white']!.albedo!), 'utf8')).toBe('base color');
    expect(await readFile(renderSwatchPath(locked['QA white']!.roughness!), 'utf8')).toBe('green channel');
    expect(other.cabinetNormal).toBe('not a front.png');
    expect(catalogue.cabinetNormal).toBeUndefined();
    applyPinnedCabinetMaps(scene, absent);
    expect(part.cabinetNormal).toBeUndefined();
    expect(part.innerFace.cabinetNormal).toBeUndefined();
    expect(part.cabinetMetalness).toBeUndefined();
    expect(part.innerFace.cabinetMetalness).toBeUndefined();
    await rm(renderSwatchPath(locked['QA white']!.metalness!));
    await expect(verifyPinnedCabinetMaps(locked)).rejects.toThrow('frozen cabinet texture is missing');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'org',
      OR: [{ name: { in: ['QA white'] } }, { id: { in: [] } }] } }));
  } finally {
    env.UPLOAD_DIR = was;
    await rm(temp, { recursive: true, force: true });
  }
});

it('pins worktop colour, roughness and normal maps even as library files change', async () => {
  const previous = env.UPLOAD_DIR;
  const temp = await mkdtemp(path.join(os.tmpdir(), 'lamna-worktop-maps-'));
  env.UPLOAD_DIR = temp;
  try {
    const top = { id: 'top', polygon: [], topZ: 900, thickness: 40, edgeProfile: 'eased' as const,
      material: 'Marble', materialId: 'local-stone', color: '#eeeeee' };
    const other = { ...top, id: 'other-top', materialId: 'same-name' };
    const scene: BlenderScene = { rooms: [{ width: 3000, depth: 3000, height: 2600, walls: [], lights: [], modules: [], worktops: [top, other] }] };
    findMany.mockResolvedValue([{ id: 'local-stone' }]);
    await saveCabinetSurfaceMap('org', 'local-stone', 'roughness', Buffer.from('roughness'));
    await saveCabinetSurfaceMap('org', 'local-stone', 'normal', Buffer.from('normal'));
    const color = materialAlbedoFs('org', 'local-stone', 'jpg');
    await writeFile(color, 'colour');
    const snapshot = WorktopMapSnapshotSchema.parse(await snapshotWorktopMaps('org', [top, other]));
    await writeFile(color, 'different colour');
    await deleteCabinetSurfaceMap('org', 'local-stone', 'roughness');
    await saveCabinetSurfaceMap('org', 'local-stone', 'normal', Buffer.from('replaced normal'));
    await verifyPinnedCabinetMaps(snapshot, 'worktop');
    applyPinnedWorktopMaps(scene, snapshot);
    const [nativeTop, otherTop] = scene.rooms[0]!.worktops!;
    expect(await readFile(nativeTop!.albedo!, 'utf8')).toBe('colour');
    expect(await readFile(nativeTop!.roughnessMap!, 'utf8')).toBe('roughness');
    expect(await readFile(nativeTop!.normalMap!, 'utf8')).toBe('normal');
    expect(otherTop!.roughnessMap).toBeUndefined();
    expect(otherTop!.normalMap).toBeUndefined();
    expect(findMany).toHaveBeenLastCalledWith({ where: { orgId: 'org', id: { in: ['local-stone', 'same-name'] } }, select: { id: true, name: true } });
    const normalOnly = WorktopMapSnapshotSchema.parse(await snapshotWorktopMaps('org', [top]));
    expect(normalOnly['local-stone']?.roughness).toBeUndefined();
    expect(await readFile(renderSwatchPath(normalOnly['local-stone']!.normal!), 'utf8')).toBe('replaced normal');
    const { albedo, roughness } = snapshot['local-stone']!;
    expect(WorktopMapSnapshotSchema.parse({ 'local-stone': { albedo, roughness } })).toEqual({ 'local-stone': { albedo, roughness } });
    await deleteCabinetSurfaceMap('org', 'local-stone', 'normal');
    const colourOnly = WorktopMapSnapshotSchema.parse(await snapshotWorktopMaps('org', [top]));
    expect(colourOnly['local-stone']).toMatchObject({ albedo: expect.any(String) });
    await writeFile(color, 'third colour');
    applyPinnedWorktopMaps(scene, colourOnly);
    expect(await readFile(nativeTop!.albedo!, 'utf8')).toBe('different colour');
    expect(nativeTop!.roughnessMap).toBeUndefined();
    expect(nativeTop!.normalMap).toBeUndefined();

    await rm(color);
    await saveCabinetSurfaceMap('org', 'local-stone', 'roughness', Buffer.from('solid finish roughness'));
    await saveCabinetSurfaceMap('org', 'local-stone', 'normal', Buffer.from('solid finish relief'));
    const solidFinish = WorktopMapSnapshotSchema.parse(await snapshotWorktopMaps('org', [top]));
    expect(solidFinish['local-stone']).toMatchObject({ roughness: expect.any(String), normal: expect.any(String) });
    await writeFile(color, 'added after the proof');
    await verifyPinnedCabinetMaps(solidFinish, 'worktop');
    applyPinnedWorktopMaps(scene, solidFinish);
    expect(nativeTop!.albedo).toBeUndefined();
    expect(await readFile(nativeTop!.roughnessMap!, 'utf8')).toBe('solid finish roughness');
    expect(await readFile(nativeTop!.normalMap!, 'utf8')).toBe('solid finish relief');

    await rm(color);
    await deleteCabinetSurfaceMap('org', 'local-stone', 'roughness');
    await deleteCabinetSurfaceMap('org', 'local-stone', 'normal');
    findMany.mockResolvedValue([{ id: 'local-stone', name: 'White Marble' }]);
    const noMaps = WorktopMapSnapshotSchema.parse(await snapshotWorktopMaps('org', [top, other]));
    expect(noMaps).toEqual({ 'local-stone': { materialName: 'White Marble' }, 'same-name': {} });
    await writeFile(color, 'newly uploaded slab');
    Object.assign(nativeTop!, { albedo: color, materialName: 'Renamed stone' });
    await verifyPinnedCabinetMaps(noMaps, 'worktop');
    applyPinnedWorktopMaps(scene, noMaps);
    expect(nativeTop).toMatchObject({ materialName: 'White Marble', albedo: undefined, roughnessMap: undefined, normalMap: undefined });
    const fresh = await snapshotWorktopMaps('org', [top]);
    applyPinnedWorktopMaps(scene, fresh);
    expect(await readFile(nativeTop!.albedo!, 'utf8')).toBe('newly uploaded slab');
  } finally {
    env.UPLOAD_DIR = previous;
    await rm(temp, { recursive: true, force: true });
  }
});

it('pins maps only for the chosen catalogue IDs and exact photos, independently on opposite cabinet faces', async () => {
  const previous = env.UPLOAD_DIR;
  const temp = await mkdtemp(path.join(os.tmpdir(), 'lamna-laminate-maps-'));
  env.UPLOAD_DIR = temp;
  try {
    const photos = { 3: 'a'.repeat(64) + '.jpg', 150: 'b'.repeat(64) + '.jpg' };
    const front: BlenderScene['rooms'][number]['modules'][number] = { cabinetFront: true, laminateMasterId: 3, albedo: 'walnut.jpg',
      x: 0, z: 0, width: 600, depth: 18, height: 720, color: '#ffffff', materialName: 'Walnut',
      cabinetRoughnessRange: [.52, 1], innerFace: { index: 5, id: 150, name: 'Walnut', color: '#ffffff',
        albedo: 'other.jpg', cabinetRoughnessRange: [0, .72] } };
    const partWithNoPhoto = { ...front, albedo: undefined, innerFace: undefined };
    const side = { ...front, cabinetFront: undefined, innerFace: undefined };
    const finish = { side: 1, from: 0, to: 1, width: 3000, bottom: 0, top: 2600, u: 0, v: 0, layer: 0,
      laminate: { id: 150, name: 'Walnut', sampleWidthMm: 1220, sampleHeightMm: 2440 },
      laminateAlbedo: 'wall.jpg', laminateRoughnessRange: [0, .72] as [number, number] };
    const scene: BlenderScene = { rooms: [{ width: 3000, depth: 3000, height: 2600,
      walls: [{ x: 0, z: 0, length: 3000, angleDeg: 0, thickness: 120, finishes: [finish] }],
      lights: [], modules: [front, partWithNoPhoto, side] }] };
    const outerKey = laminateSurfaceMapKey(3, photos[3]);
    await saveCabinetSurfaceMap('org', outerKey, 'roughness', Buffer.from('outer roughness'));
    await saveCabinetSurfaceMap('org', laminateSurfaceMapKey(150, photos[150]), 'normal', Buffer.from('inner normal'));
    await saveCabinetSurfaceMap('org', laminateSurfaceMapKey(150, photos[150]), 'roughness', Buffer.from('inner roughness'));
    expect(await snapshotLaminateMaps('different-org', [front], photos)).toEqual({});
    expect(await snapshotLaminateMaps('org', [front], { 3: photos[150] })).toEqual({});
    const snapshot = LaminateMapSnapshotSchema.parse(await snapshotLaminateMaps('org', [side], photos, [150]));
    await saveCabinetSurfaceMap('org', outerKey, 'roughness', Buffer.from('edited roughness'));
    await verifyPinnedCabinetMaps(snapshot);
    const current = structuredClone(scene);
    applyPinnedLaminateMaps(scene, snapshot);
    expect(front.albedo).toBe('walnut.jpg');
    expect(front.innerFace?.albedo).toBe('other.jpg');
    expect(await readFile(front.cabinetRoughness!, 'utf8')).toBe('outer roughness');
    expect(await readFile(front.innerFace?.cabinetNormal!, 'utf8')).toBe('inner normal');
    expect(front.cabinetNormal).toBeUndefined();
    expect(await readFile(front.innerFace?.cabinetRoughness!, 'utf8')).toBe('inner roughness');
    expect(front.cabinetRoughnessRange).toBeUndefined();
    expect(front.innerFace?.cabinetRoughnessRange).toBeUndefined();
    expect(partWithNoPhoto.cabinetRoughness).toBeUndefined();
    expect(side.cabinetRoughness).toBeUndefined();
    const wallFinish = scene.rooms[0]!.walls[0]!.finishes![0]!;
    expect(wallFinish.laminateNormalMap).toBeUndefined();
    applyPinnedLaminateMaps(scene, snapshot, 'assigned-surfaces-v1');
    expect(await readFile(side.cabinetRoughness!, 'utf8')).toBe('outer roughness');
    expect(side.cabinetRoughnessRange).toBeUndefined();
    expect(await readFile(wallFinish.laminateNormalMap!, 'utf8')).toBe('inner normal');
    expect(wallFinish.laminateAlbedo).toBe('wall.jpg');
    expect(wallFinish.laminateRoughnessRange).toEqual([0, .72]);
    expect(wallFinish.centerMappedLaminateRoughness).toBeUndefined();
    applyPinnedLaminateMaps(current, snapshot, 'assigned-surfaces-v2');
    const [currentFront, , currentSide] = current.rooms[0]!.modules;
    expect(currentFront?.cabinetRoughnessRange).toEqual([.52, 1]);
    expect(currentFront?.innerFace?.cabinetRoughnessRange).toEqual([0, .72]);
    expect(currentSide?.cabinetRoughnessRange).toEqual([.52, 1]);
    expect(current.rooms[0]!.walls[0]!.finishes![0]!.centerMappedLaminateRoughness).toBe(true);
    expect(await readFile(currentSide?.cabinetRoughness!, 'utf8')).toBe('outer roughness');
  } finally {
    env.UPLOAD_DIR = previous;
    await rm(temp, { recursive: true, force: true });
  }
});
