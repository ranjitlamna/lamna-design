import { beforeEach, expect, it, vi } from 'vitest';
import { FloorTilingSchema } from '@lamna/types';
import { applyPinnedFloorFinish, projectStateToScene, stampOrgAlbedoOnScene } from './blender-renderer.js';

const { findMany, findImage, findMap } = vi.hoisted(() => ({ findMany: vi.fn(), findImage: vi.fn(), findMap: vi.fn() }));
vi.mock('../db.js', () => ({ prisma: { material: { findMany } } }));
vi.mock('../lib/materialAlbedo.js', () => ({
  findMaterialAlbedoUrl: findImage,
  fsPathFromUploadUrl: (url: string) => url,
}));
vi.mock('../lib/cabinetSurfaceMap.js', () => ({ findCabinetSurfaceMap: findMap }));

const corners = [[0, 0], [2000, 0], [2000, 1750], [0, 1750]];
const walls = corners.map(([x, y], i) => {
  const next = corners[(i + 1) % 4]!;
  return { id: String(i), start: { x, y }, end: { x: next[0], y: next[1] }, height: 2600, thickness: 120 };
});
function scene(id: string, name: string, floorFinishRepeat?: { widthMm: number; heightMm: number }) {
  return projectStateToScene(JSON.stringify({ rooms: [{ walls, floorFinishId: id, floorFinishName: name, floorFinishRepeat,
    floorFinishMirror: floorFinishRepeat ? true : undefined }] }));
}
beforeEach(() => {
  findMany.mockReset();
  findImage.mockReset().mockImplementation(async (_org: string, id: string) => '/uploads/' + id + '.jpg');
  findMap.mockReset().mockResolvedValue(undefined);
});

it('resolves floor maps by selected material ID and leaves the camera and floor plan intact', async () => {
  const repeat = { widthMm: 1800, heightMm: 900 };
  const s = scene('oak', 'Same label', repeat);
  findMany.mockResolvedValue([{ id: 'marble', name: 'Same label' }, { id: 'oak', name: 'Same label' }]);
  findMap.mockImplementation(async (_org: string, id: string, kind: string) => ({ file: `/uploads/${id}-${kind}.png` }));
  const original = structuredClone(s);
  await stampOrgAlbedoOnScene(s, 'org');
  expect(s.rooms[0]?.floorFinish).toEqual({
    ...original.rooms[0]?.floorFinish, repeat, mirrored: true, albedo: '/uploads/oak.jpg',
    roughnessMap: '/uploads/oak-roughness.png', normalMap: '/uploads/oak-normal.png',
  });
  expect(s.camera).toEqual(original.camera);
  expect(findMap.mock.calls).toEqual([['org', 'oak', 'roughness'], ['org', 'oak', 'normal']]);
});

it('follows the selected sample through renames and never chooses a same-name neighbour', async () => {
  const s = scene('oak', 'Former label');
  findMany.mockResolvedValue([{ id: 'oak', name: 'New label' }, { id: 'marble', name: 'New label' },
    { id: 'replacement', name: 'Former label' }]);
  await stampOrgAlbedoOnScene(s, 'org');
  expect(s.rooms[0]?.floorFinish).toMatchObject({ materialId: 'oak', materialName: 'New label', albedo: '/uploads/oak.jpg' });
  expect(findMany.mock.calls[0]?.[0].where).toMatchObject({ orgId: 'org', OR: expect.arrayContaining([{ id: { in: ['oak'] } }]) });
});

it('does not borrow another photograph when the selected row or its image is missing', async () => {
  for (const present of [true, false]) {
    const s = scene('oak', 'Same label');
    findMany.mockResolvedValue([...(present ? [{ id: 'oak', name: 'Same label' }] : []), { id: 'marble', name: 'Same label' }]);
    findImage.mockImplementation(async (_org: string, id: string) => id === 'marble' ? '/uploads/marble.jpg' : undefined);
    await stampOrgAlbedoOnScene(s, 'org');
    expect(s.rooms[0]?.floorFinish?.materialName).toBe('Same label');
    expect(s.rooms[0]?.floorFinish?.albedo).toBeUndefined();
    expect(s.rooms[0]?.floorFinish?.color).toBe('#a3a3a3');
  }
});

it('retains named floor shades and ignores the core colour of linked stock', () => {
  expect(scene('legacy', 'White Marble').rooms[0]?.floorFinish?.color).toBe('#f5f5f4');
  expect(scene('lp-701', 'Fine Touch 701 SF / Alimo 8080 SF BWP').rooms[0]?.floorFinish?.color).toBe('#a3a3a3');
});

it('exports the saved continuous floor sheen without changing tile finishes', () => {
  const tile = { id: 'tile', polygon: corners.map(([x, y]) => ({ x, y })),
    tileWidth: 400, tileHeight: 400, grout: 2, finish: 'polished', surfaceMaterial: 'room-finish' };
  const saved = { walls, floorFinishId: 'lp-701', floorFinishName: 'Fine Touch 701 SF', floorTilings: [tile] };
  const withSheen = projectStateToScene(JSON.stringify({ rooms: [{ ...saved, floorFinishSheen: 'satin' }] })).rooms[0]!;
  const defaults = projectStateToScene(JSON.stringify({ rooms: [saved] })).rooms[0]!;
  expect(withSheen.floorFinish).toEqual({ ...defaults.floorFinish, roughness: .36, roughnessRange: [0, .72] });
  expect(withSheen.floorTilings).toEqual(defaults.floorTilings);
  expect(withSheen.floorTilings?.[0]?.finish).toBe('polished');
});

it('exports zero mapped tile relief without changing grout or roughness', () => {
  const tile = FloorTilingSchema.parse({
    id: 'tile', polygon: corners.map(([x, y]) => ({ x, y })),
    tileWidth: 400, tileHeight: 400, grout: 2, finish: 'satin', surfaceMaterial: 'room-finish', color: '#a3a3a3',
    surfaceRoughness: .24, roomFinishReliefPercent: 0,
  });
  const { floorTilings } = projectStateToScene(JSON.stringify({ rooms: [{ walls, floorTilings: [tile] }] })).rooms[0]!;
  expect(floorTilings?.[0]).toMatchObject({ roomFinishReliefPercent: 0, surfaceRoughness: .24, grout: 2 });
});

it('exports the saved oak chamfer depths only for supported patterned boards', () => {
  const stock = { id: 'oak', polygon: corners.map(([x, y]) => ({ x, y })),
    tileWidth: 625, tileHeight: 125, grout: 1, color: '#9a816a', pattern: 'herringbone', surfaceMaterial: 'natural-oak' };
  const exportTile = (tile: unknown) => projectStateToScene(JSON.stringify({
    rooms: [{ walls, floorTilings: [FloorTilingSchema.parse(tile)] }],
  })).rooms[0]!.floorTilings![0]!;
  const plain = exportTile(stock);
  const beveled = exportTile({ ...stock, woodEdgeBevelMm: .75 });
  expect(beveled.woodEdgeBevelMm).toBe(.75);
  expect(beveled.faces?.depthsMm).toHaveLength(beveled.faces!.positions.length / 2);
  expect(beveled.faces?.depthsMm).toContain(.38);
  expect(plain.faces).not.toHaveProperty('depthsMm');
  expect(exportTile({ ...stock, pattern: 'running-bond', woodEdgeBevelMm: .75 }).faces).toBeUndefined();
});

it('uses pinned catalogue optics for continuous floors while respecting a saved sheen and legacy jobs', () => {
  const stock = scene('lp-701', 'Fine Touch 701 HGL').rooms[0]!;
  const legacy = structuredClone(stock);
  const local = scene('local-floor', 'Fine Touch 701 HGL').rooms[0]!;
  const override = projectStateToScene(JSON.stringify({ rooms: [{
    walls, floorFinishId: 'lp-701', floorFinishName: 'Fine Touch 701 HGL', floorFinishSheen: 'satin',
  }] })).rooms[0]!;
  const gloss = { roughness: .14, clearcoat: 1 };
  applyPinnedFloorFinish(stock, 'floor.jpg', undefined, gloss);
  applyPinnedFloorFinish(legacy, 'floor.jpg');
  applyPinnedFloorFinish(local, 'floor.jpg', undefined, gloss);
  applyPinnedFloorFinish(override, undefined, undefined, gloss);
  expect(stock.floorFinish).toMatchObject({ albedo: 'floor.jpg', roughness: .14, clearcoat: 1 });
  expect(override.floorFinish).toMatchObject({ roughness: .36, roughnessRange: [0, .72], clearcoat: 1 });
  expect(override.floorFinish?.albedo).toBeUndefined();
  expect(legacy.floorFinish?.roughness).toBeUndefined();
  expect(legacy.floorFinish?.clearcoat).toBeUndefined();
  expect(local.floorFinish?.roughness).toBeUndefined();
});

it('exports selected worktop IDs, not a similarly named stock photo', async () => {
  const base = {id:'top',polygon:[{x:0,y:0},{x:1800,y:0},{x:1800,y:580},{x:0,y:580}],topZ:900,thickness:40,
    material:'Same label',edgeProfile:'eased',finishRotationDeg:25,finishRepeat:{widthMm:820,heightMm:430},renderRoughness:.24};
  const s = projectStateToScene(JSON.stringify({ rooms:[{ walls, worktops:[
    {...base,materialId:'selected'}, {...base,id:'missing',materialId:'absent'}, {...base,id:'legacy'},
  ] }] }));
  findMany.mockResolvedValue([{id:'selected',name:'Renamed finish'}, {id:'stock',name:'Same label'}]);
  await stampOrgAlbedoOnScene(s, 'org');
  expect(s.rooms[0]?.worktops).toMatchObject([
    {...base,materialId:'selected',materialName:'Renamed finish',albedo:'/uploads/selected.jpg'},
    {...base,id:'missing',materialId:'absent',materialName:'Same label',albedo:undefined},
    {...base,id:'legacy',materialName:'Same label',albedo:'/uploads/stock.jpg'},
  ]);
  expect(findMany.mock.calls[0]?.[0].where).toMatchObject({orgId:'org',OR:expect.arrayContaining([{id:{in:['selected','absent']}}])});
});

it('retains the authored solid worktop colour when resolving its library material', async () => {
  const polygon = corners.map(([x, y]) => ({ x, y }));
  const base = { polygon, topZ: 900, thickness: 32, material: 'Previous name', materialId: 'selected' };
  const s = projectStateToScene(JSON.stringify({ rooms: [{ walls, worktops: [
    { ...base, id: 'authored', renderBaseColor: '#c9c3b6' },
    { ...base, id: 'library-default' },
  ] }] }));
  findMany.mockResolvedValue([{ id: 'selected', name: 'White composite' }]);
  findImage.mockResolvedValue(undefined);

  await stampOrgAlbedoOnScene(s, 'org');

  expect(s.rooms[0]?.worktops).toMatchObject([
    { id: 'authored', materialId: 'selected', materialName: 'White composite', color: '#c9c3b6' },
    { id: 'library-default', materialId: 'selected', materialName: 'White composite', color: '#f5f5f4' },
  ]);
});

it('keeps catalogue faces independent of identically named project albedo', async () => {
  const s = scene('floor', 'Floor');
  const box = { x: 0, z: 0, width: 600, depth: 18, height: 700, materialName: 'Same label' };
  const inside = { index: 5, name: 'Same label', color: '#aa7744' };
  const modules = s.rooms[0]!.modules;
  modules.push(
    { ...box, laminateMasterId: 701, innerFace: inside },
    { ...box, innerFace: { ...inside, id: 702 } },
    { ...box, materialName: 'Catalogue only', laminateMasterId: 703 },
  );
  findMany.mockResolvedValue([{ id: 'legacy', name: 'Same label' }]);
  await stampOrgAlbedoOnScene(s, 'org');
  expect(modules.map(part => [part.albedo, part.innerFace?.albedo])).toEqual([
    [undefined, '/uploads/legacy.jpg'],
    ['/uploads/legacy.jpg', undefined],
    [undefined, undefined],
  ]);
  expect(findMany.mock.calls[0]?.[0].where.OR[0]).toEqual({ name: { in: ['Same label'] } });
});
