import { expect, it } from 'vitest';
import { DecorInstanceSchema, type Module, type Space } from '@lamna/types';
import { DECOR_SEED } from './decorCatalog.js';
import { ceilingDecorElevation, clearCurtainWindowSill, pendantCableExtensionToCeiling, placeCatalogDecor, refitArtworkToWall, refitBlindToWindow, refitCurtainToWindow } from './decorPlacement.js';
import { clearCurtainBlindOverlap } from './curtainClearance.js';
import { catalogFurnitureParts } from './furniture.js';
import { bedLinenMesh, curtainGatherForWidth, curtainLinenMesh, type LinenMesh } from './bedLinen.js';
import { beddingAccessoryElevation, drapedLinenMesh, sofaSurfaceHeight } from './drapedLinen.js';
import { residentialSupportHeight } from './residentialSupport.js';

const entry = (slug: string) => DECOR_SEED.find(x => x.id === 'built-in:decor:' + slug)!;
const room = { walls: [{ height: 2800 }], modules: [], decor: [], falseCeiling: { enabled: true, dropMm: 120 } } as unknown as Space;
const point = { x: 4200, y: 2300 };

it('fits a blind inside a reversed wall with its rails at the window head and sill', () => {
  const corners = [{ x: 4000, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 3000 }, { x: 4000, y: 3000 }];
  const walls = corners.map((start, index) => ({ id: 'wall' + index, start, end: corners[(index + 1) % 4]!, thickness: 150, height: 2700 }));
  const space = { ...room, walls, windows: [{ id: 'window', wallId: 'wall0', width: 1200,
    height: 1200, position: 1300, sillHeight: 900 }] } as Space;
  const blind = placeCatalogDecor(entry('acc-venetian-blind'), space, { x: 2100, y: 100 }, 'blind');
  expect(blind.position.x).toBeCloseTo(2100);
  expect(blind.position.y).toBeCloseTo(159);
  expect(blind.orientation).toBe(0);
  const [top, bottom] = catalogFurnitureParts(blind);
  expect(top!.size[0]).toBeCloseTo(1232);
  expect(top!.center[1] + top!.size[1] / 2).toBeCloseTo(2136);
  expect(bottom!.center[1] - bottom!.size[1] / 2).toBeCloseTo(888);
  expect(refitBlindToWindow(space, { ...blind, scale: 1.5 })).toMatchObject({ position: blind.position, scale: 1, z: blind.z });
  const inset = refitBlindToWindow(space, blind, 'reveal')!;
  expect(inset.position.x).toBeCloseTo(2100);
  expect(inset.position.y).toBeCloseTo(50);
  expect(inset.z).toBe(929);
  expect(inset.sizeFactors?.width).toBeCloseTo(1142 / 1400);
  expect(inset.sizeFactors?.height).toBeCloseTo(1142 / 2200);
  const grid = { ...space, windows: space.windows?.map(window => ({ ...window, glazingColumns: 2 })),
    walls: space.walls.map(wall => ({ ...wall, thickness: 140 })) };
  expect(refitBlindToWindow(grid, blind, 'reveal')?.position.y).toBeCloseTo(51);
  const shallow = { ...space, walls: space.walls.map(wall => ({ ...wall, thickness: 60 })) };
  expect(refitBlindToWindow(shallow, blind, 'reveal')).toBeUndefined();
});

it('keeps saved blind slat angles when the depth and drop are resized independently', () => {
  const blind = placeCatalogDecor(entry('acc-venetian-blind'), room, point, 'blind');
  const resized = { ...blind, sizeFactors: { width: .9, height: .45, depth: .7 } };
  for (const tilt of [-72, 0, 72]) {
    const item = DecorInstanceSchema.parse({ ...resized, blindSlatTiltDeg: tilt });
    const slats = catalogFurnitureParts(item).find(part => part.mesh)!;
    const { positions } = slats.mesh!;
    const rise = (positions[13]! - positions[1]!) * slats.size[1];
    const run = (positions[14]! - positions[2]!) * slats.size[2];
    expect(Math.atan2(-rise, run) * 180 / Math.PI).toBeCloseTo(tilt);
    expect(Math.hypot(rise, run)).toBeCloseTo(64 * .7 * .84);
  }
  expect(DecorInstanceSchema.safeParse({ ...resized, blindSlatTiltDeg: 81 }).success).toBe(false);
});

it('lifts the bottom rail and gathers the slats below a fixed headrail', () => {
  const blind = placeCatalogDecor(entry('acc-venetian-blind'), room, point, 'blind');
  const tilted = { ...blind, blindSlatTiltDeg: 60 };
  const closed = catalogFurnitureParts(tilted);
  const full = catalogFurnitureParts({ ...tilted, blindDropPercent: 100 });
  const half = catalogFurnitureParts(DecorInstanceSchema.parse({ ...tilted, blindDropPercent: 50 }));
  const raised = catalogFurnitureParts({ ...tilted, blindDropPercent: 0 });

  expect(full).toEqual(closed);
  expect(half[0]).toEqual(closed[0]);
  expect(raised[0]).toEqual(closed[0]);
  expect(half[1]!.center[1] - closed[1]!.center[1]).toBeCloseTo((raised[1]!.center[1] - closed[1]!.center[1]) / 2);
  expect(raised[2]!.size[1]).toBeLessThan(100);
  expect(raised[2]!.mesh!.indices).toEqual(closed[2]!.mesh!.indices);
  expect(raised[2]!.mesh!.positions.every((value, index) => index % 3 !== 1 || Math.abs(value) <= .5)).toBe(true);
  const raisedMesh = raised[2]!.mesh!.positions;
  expect(raisedMesh[13]).toBeCloseTo(raisedMesh[1]!);
  expect(half[3]!.size[1]).toBeCloseTo(half[2]!.size[1]);
  expect(DecorInstanceSchema.safeParse({ ...tilted, blindDropPercent: 101 }).success).toBe(false);
});

it('builds an optional crowned slat with smooth face normals and clearance at the rails', () => {
  const blind = placeCatalogDecor(entry('acc-venetian-blind'), room, point, 'blind');
  expect(catalogFurnitureParts({ ...blind, blindSlatProfile: 'flat' })).toEqual(catalogFurnitureParts(blind));
  const featured = DecorInstanceSchema.parse({ ...blind, blindSlatProfile: 'crowned' });
  const [head, foot, slats] = catalogFurnitureParts(featured);
  expect(head).toEqual(catalogFurnitureParts(blind)[0]);
  expect(foot).toEqual(catalogFurnitureParts(blind)[1]);
  const mesh = slats!.mesh!;
  const topHeights = mesh.positions.slice(0, 8 * 12).filter((_, index) => index % 3 === 1);
  expect((Math.max(...topHeights) - Math.min(...topHeights)) * slats!.size[1]).toBeCloseTo(2.5);
  expect(mesh.normals).toHaveLength(mesh.positions.length);
  expect(mesh.normals![2]).toBeLessThan(0);
  expect(mesh.normals![7 * 12 + 5]).toBeGreaterThan(0);

  for (const [blindSlatTiltDeg, blindDropPercent] of [[-80, 100], [80, 100], [-50, 35], [50, 35], [60, 0]]) {
    const [, , part] = catalogFurnitureParts({ ...featured, blindSlatTiltDeg, blindDropPercent,
      sizeFactors: { width: 1.2, height: .72, depth: .8 } });
    const geometry = part!.mesh!;
    expect(geometry.positions.every(value => Number.isFinite(value) && Math.abs(value) <= .5)).toBe(true);
    expect(geometry.normals!.every(Number.isFinite)).toBe(true);
  }
});

it('aligns a resized pendant to the local finished ceiling', () => {
  const testRoom = { ...room, falseCeiling: {
    enabled: true, dropMm: 120,
    polygon: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }],
  } } as Space;
  const pendant = placeCatalogDecor(entry('studio-frosted-dome-pendant'),
    { ...testRoom, falseCeiling: undefined }, point, 'pendant');
  const resized = { ...pendant, scale: .5, sizeFactors: { width: 1, depth: 1, height: 1.25 } };
  expect(ceilingDecorElevation(testRoom, resized)).toBe(2205);
  expect(ceilingDecorElevation(testRoom, { ...resized, position: { x: 1000, y: 1000 } })).toBe(2085);
  expect(ceilingDecorElevation(testRoom, { ...resized, scale: 10 })).toBeUndefined();
  const vase = placeCatalogDecor(entry('studio-ceramic-vase-02'), testRoom, point, 'vase');
  expect(ceilingDecorElevation(testRoom, vase)).toBeUndefined();
});

it('extends the resized bell pendant cable to the finished ceiling without moving the shade or bulb', () => {
  const testRoom = { ...room, falseCeiling: {
    enabled: true, dropMm: 120,
    polygon: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }],
  } } as Space;
  const pendant = {
    ...placeCatalogDecor(entry('lt-pendant-bell'), testRoom, point, 'bell'),
    z: 1850,
    scale: .8,
    sizeFactors: { width: 1, depth: 1, height: 1.1 },
  };
  const extension = pendantCableExtensionToCeiling(testRoom, pendant)!;
  expect(extension).toBeCloseTo(64.4);
  const extended = DecorInstanceSchema.parse({ ...pendant, pendantCableExtensionMm: extension });
  const [canopy, cable, ...fixture] = catalogFurnitureParts(extended);
  const [stockCanopy, stockCable, ...stockFixture] = catalogFurnitureParts(pendant);
  expect(canopy!.center[1] + canopy!.size[1] / 2).toBeCloseTo(2680);
  expect(canopy!.size).toEqual(stockCanopy!.size);
  expect(cable!.size[1] - stockCable!.size[1]).toBeCloseTo(extension);
  expect(cable!.center[1] - cable!.size[1] / 2)
    .toBeCloseTo(stockCable!.center[1] - stockCable!.size[1] / 2);
  expect(fixture).toEqual(stockFixture);
  expect(ceilingDecorElevation(testRoom, extended)).toBeCloseTo(pendant.z);
  expect(pendantCableExtensionToCeiling(testRoom, { ...pendant, z: 2500 })).toBeUndefined();
  const tube = placeCatalogDecor(entry('lt-pendant-tube'), testRoom, point, 'tube');
  expect(pendantCableExtensionToCeiling(testRoom, tube)).toBeUndefined();
  expect(catalogFurnitureParts({ ...tube, pendantCableExtensionMm: 150 })).toEqual(catalogFurnitureParts(tube));
});

it.each(['lt-pendant-small', 'lt-pendant-large'])('extends %s without moving the globe, fitter or optical source', slug => {
  const testRoom = { ...room, falseCeiling: {
    enabled: true, dropMm: 120,
    polygon: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }],
  } } as Space;
  const pendant = {
    ...placeCatalogDecor(entry(slug), testRoom, point, 'globe'),
    z: 1840,
    scale: .8,
    sizeFactors: { width: .9, depth: .9, height: 1.15 },
    lamp: { on: true, lumens: 150, kelvin: 2800, globeFinish: 'etched' as const },
  };
  const extension = pendantCableExtensionToCeiling(testRoom, pendant)!;
  expect(extension).toBeGreaterThan(0);
  const extended = DecorInstanceSchema.parse({ ...pendant, pendantCableExtensionMm: extension });
  const [stockCanopy, ...stockFixture] = catalogFurnitureParts(pendant);
  const [canopy, cable, ...fixture] = catalogFurnitureParts(extended);
  const top = (part: typeof canopy) => part!.center[1] + part!.size[1] / 2;
  expect(top(canopy)).toBeCloseTo(2680);
  expect(canopy!.size).toEqual(stockCanopy!.size);
  expect(cable!.size[1]).toBeCloseTo(extension);
  expect(top(cable)).toBeCloseTo(top(canopy) - canopy!.size[1]);
  expect(top(cable) - cable!.size[1]).toBeCloseTo(top(stockCanopy) - stockCanopy!.size[1]);
  expect(fixture).toEqual(stockFixture);
  expect(ceilingDecorElevation(testRoom, extended)).toBeCloseTo(pendant.z);
});

it('places a timber slat panel against a solid wall and keeps its physical gaps and adjustable finish', () => {
  const wall = { id: 'back', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 120 };
  const testRoom = { ...room, walls: [wall,
    { ...wall, id: 'right', start: wall.end, end: { x: 4000, y: 4000 } },
    { ...wall, id: 'front', start: { x: 4000, y: 4000 }, end: { x: 0, y: 4000 } },
    { ...wall, id: 'left', start: { x: 0, y: 4000 }, end: wall.start },
  ] } as Space;
  const panel = entry('art-timber-slat-panel');
  const drop = { x: 1400, y: 250 };
  const instance = placeCatalogDecor(panel, testRoom, drop, 'panel');
  expect(instance.position).toEqual({ x: 1400, y: 78 });
  expect(instance.z).toBe(0);
  const [backing, ...slats] = catalogFurnitureParts({ ...instance, tint: '#856a55' });
  expect(slats).toHaveLength(24);
  expect(backing?.size).toEqual([960, 2480, 34 * .32]);
  expect(slats[1]!.center[0] - slats[0]!.center[0]).toBeGreaterThan(slats[0]!.size[0]);
  expect(slats.every(slat => slat.finish === 'stained-teak-veneer' && slat.color === '#856a55')).toBe(true);

  const withWindow = { ...testRoom, windows: [{ id: 'window', wallId: 'back', position: 950, width: 850,
    sillHeight: 900, height: 1100 }] } as Space;
  expect(placeCatalogDecor(panel, withWindow, drop, 'panel').position).toEqual(drop);
});

it('keeps the neat bedding default and gives relaxed duvets a lower hem clear of the frame', () => {
  const bed = placeCatalogDecor(entry('bed-king'), room, point, 'bed');
  const original = catalogFurnitureParts(bed);
  const styled = catalogFurnitureParts(DecorInstanceSchema.parse({ ...bed, duvetStyle: 'relaxed' }));
  const index = original.findIndex(part => part.linen === 'duvet');
  expect(index).toBeGreaterThanOrEqual(0);
  expect(styled).toEqual(original.map((part, i) => i === index ? { ...part, linen: 'relaxed-duvet' } : part));

  const mesh = bedLinenMesh('relaxed-duvet');
  const tidy = bedLinenMesh('duvet');
  const relaxedY = mesh.positions.filter((_, i) => i % 3 === 1);
  const neatY = tidy.positions.filter((_, i) => i % 3 === 1);
  expect(Math.min(...relaxedY)).toBeLessThan(Math.min(...neatY) - .4);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const [x, y, z] = mesh.positions.slice(i, i + 3);
    if (y! < -.28) expect(Math.abs(x!) > .488 || z! > .499).toBe(true);
  }
});

it('upholsters the headboard and apron without changing the bedding or bed footprint', () => {
  const bed = placeCatalogDecor(entry('bed-king'), room, point, 'bed');
  const original = catalogFurnitureParts(bed);
  const styled = catalogFurnitureParts(DecorInstanceSchema.parse({ ...bed, bedFrameFabricColor: '#756052' }));
  const changes = styled.filter((part, i) => part.color !== original[i]?.color);
  expect(changes).toHaveLength(2);
  expect(changes.every(part => part.color === '#756052' && part.upholstery === 'woven' && !part.linen)).toBe(true);
  expect(styled.map(part => part.size)).toEqual(original.map(part => part.size));
  expect(styled.filter(part => part.linen)).toEqual(original.filter(part => part.linen));
});

it.each(['app-dw-built', 'app-dw-slim', 'app-dw-counter'])('keeps the solid dishwasher face and inset grip inside the installed envelope for %s', slug => {
  const model = entry(slug);
  const item = { ...placeCatalogDecor(model, room, point, 'dishwasher'), orientation: 90, z: 25 };
  const parts = catalogFurnitureParts(item);
  const door = parts.find(part => part.finish === 'brushed-steel')!;
  const grip = parts.find(part => part.color === '#151618')!;
  expect(door.size[0]).toBeCloseTo(model.defaultWidth - 3);
  expect(door.center[0] + door.size[2] / 2).toBeCloseTo(item.position.x + model.defaultDepth / 2);
  expect(grip.center[0] + grip.size[2] / 2).toBeLessThan(door.center[0] + door.size[2] / 2);
  expect(parts.every(part => part.center[1] - part.size[1] / 2 >= item.z - 1e-6 &&
    part.center[1] + part.size[1] / 2 <= item.z + model.defaultHeight + 1e-6)).toBe(true);
});

it('mounts the vanity mirror at the interior face of a return wall', () => {
  const corners = [{x:0,y:0},{x:2400,y:0},{x:2400,y:2600},{x:0,y:2600}];
  const walls = corners.map((start,i) => ({id:'w'+i,start,end:corners[(i+1)%4]!,height:2700,thickness:150}));
  const mirror = placeCatalogDecor(entry('art-vanity-mirror'), {...room,walls}, {x:2350,y:1300}, 'mirror');
  expect(mirror.position).toEqual({x:2304,y:1300});
  expect(mirror.z).toBe(1100);
  expect(mirror.orientation).toBe(-90);
});

it('hangs framed artwork on the interior wall face with a 1500 mm centre', () => {
  const corners = [{ x: 0, y: 0 }, { x: 3600, y: 0 }, { x: 3600, y: 3000 }, { x: 0, y: 3000 }];
  const walls = corners.map((start, i) => ({ id: 'w' + i, start, end: corners[(i + 1) % 4]!, height: 2700, thickness: 150 }));
  const print = entry('studio-framed-marshes');
  const artwork = placeCatalogDecor(print, { ...room, walls }, { x: 110, y: 1650 }, 'art');
  expect(artwork.position).toEqual({ x: 92, y: 1650 });
  expect(artwork.z + print.defaultHeight / 2).toBe(1500);
  expect(artwork.orientation).toBe(90);
});

it('refits a scaled frame at its saved height and avoids a window opening', () => {
  const corners = [{ x: 0, y: 0 }, { x: 4700, y: 0 }, { x: 4700, y: 3600 }, { x: 0, y: 3600 }];
  const walls = corners.map((start, index) => ({
    id: 'w' + index, start, end: corners[(index + 1) % 4]!, height: 2700, thickness: 140,
  }));
  const space = { ...room, walls };
  const item = DecorInstanceSchema.parse({
    id: 'framed', catalogItemId: entry('studio-framed-marshes').id, position: { x: 4540, y: 2270 },
    z: 1420, orientation: 0, scale: .77, sizeFactors: { width: 1, height: 1, depth: 1.1 },
  });
  const fit = refitArtworkToWall(space, item);
  expect(fit?.position.x).toBeCloseTo(4615.448);
  expect(fit?.position.y).toBe(2270);
  expect(fit?.orientation).toBe(-90);
  expect(fit).not.toHaveProperty('z');
  expect(refitArtworkToWall({
    ...space, windows: [{ id: 'window', wallId: 'w1', position: 1800, width: 1000, height: 1100, sillHeight: 1000 }],
  }, item)).toBeUndefined();
});

it('fits the oval mirror to a bare wall or a full slat backing and avoids a partial panel edge', () => {
  const corners = [{ x: 0, y: 0 }, { x: 4990, y: 0 }, { x: 4990, y: 4590 }, { x: 0, y: 4590 }];
  const walls = corners.map((start, index) => ({
    id: 'w' + index, start, end: corners[(index + 1) % 4]!, height: 2740, thickness: 140,
  }));
  const mirror = DecorInstanceSchema.parse({
    id: 'mirror', catalogItemId: entry('art-vanity-mirror').id,
    position: { x: 150, y: 1760 }, z: 1450, orientation: 90, scale: 1,
  });
  const backing = DecorInstanceSchema.parse({
    id: 'backing', catalogItemId: entry('art-timber-slat-panel').id,
    position: { x: 97, y: 1760 }, z: 45, orientation: 90, scale: 1,
    sizeFactors: { width: 0.9791666666666666, depth: 1.588235294117647, height: 1.1048387096774193 },
  });
  const bare = refitArtworkToWall({ ...room, walls, decor: [mirror] }, mirror);
  const fitted = refitArtworkToWall({ ...room, walls, decor: [mirror, backing] }, mirror);
  expect(bare?.position.x).toBeCloseTo(91);
  expect(fitted?.position.x).toBeCloseTo(145);
  expect(fitted?.position.y).toBeCloseTo(1760);
  expect(fitted?.orientation).toBe(90);
  expect(fitted).not.toHaveProperty('z');
  const panelEdge = { ...backing, position: { ...backing.position, y: 2220 } };
  expect(refitArtworkToWall({ ...room, walls, decor: [mirror, panelEdge] }, mirror)).toBeUndefined();
});

it('keeps a folded blanket inside the mattress at the head of a rotated bed', () => {
  const bed = { ...placeCatalogDecor(entry('bed-queen'), room, point, 'bed'), orientation: 90 };
  const folded = entry('acc-blanket-folded');
  const blanket = placeCatalogDecor(folded, { ...room, decor: [bed] },
    { x: point.x - 1000, y: point.y - 700 }, 'blanket');
  expect(blanket.orientation).toBe(90);
  expect(blanket.position.x - folded.defaultDepth / 2).toBeGreaterThanOrEqual(point.x - 2030 / 2 + 80);
  expect(point.y - blanket.position.y + folded.defaultWidth / 2).toBeCloseTo(1530 * .48, 8);
  expect(blanket.z).toBeGreaterThan(600);
  expect(blanket.z).toBeLessThan(1100);
});

it('hangs the linear chandelier from the finished ceiling and exports each opal globe', () => {
  const item = entry('lt-chandelier-linear');
  const light = placeCatalogDecor(item, room, point, 'light');
  expect(light.z + item.defaultHeight).toBe(2680);
  expect(catalogFurnitureParts(light).filter(p => p.emission)).toHaveLength(5);
});

it.each(['lt-pendant-small', 'lt-pendant-large', 'lt-pendant-cluster', 'lt-chandelier', 'lt-chandelier-linear'])(
  'seats a metal fitting against every glass globe of %s with the lamp on or off', slug => {
    const placed = placeCatalogDecor(entry(slug), room, point, 'light');
    for (const on of [false, true]) {
      const parts = catalogFurnitureParts({ ...placed, lamp: { on, lumens: 800, kelvin: 3000 } });
      const globes = parts.filter(p => p.shape === 'sphere');
      const fittings = parts.filter(p => p.profile && p.metalness);
      expect(fittings).toHaveLength(globes.length);
      globes.forEach((globe, i) => {
        const fitting = fittings[i]!;
        expect(fitting.center[0]).toBeCloseTo(globe.center[0]);
        expect(fitting.center[2]).toBeCloseTo(globe.center[2]);
        const lip = fitting.center[1] - fitting.size[1] / 2 - globe.center[1];
        expect(Math.hypot(lip, fitting.size[0] / 2)).toBeCloseTo(globe.size[0] / 2);
        expect(fitting.center[1] + fitting.size[1] / 2).toBeGreaterThan(globe.center[1] + globe.size[1] / 2);
      });
    }
  },
);

it.each([
  ['lt-pendant-small', 1], ['lt-pendant-large', 1], ['lt-pendant-bell', 1], ['lt-pendant-tube', 1],
  ['lt-pendant-cluster', 3], ['lt-chandelier', 6], ['lt-chandelier-linear', 5],
] as const)('distributes total lumens and preserves the sockets of %s when dimmed or switched off', (slug, count) => {
  const placed = placeCatalogDecor(entry(slug), room, point, 'light');
  const bulbs = (on: boolean, lumens: number, kelvin: number, scale = 1) =>
    catalogFurnitureParts({ ...placed, orientation: 31, scale, lamp: { on, lumens, kelvin } }).filter(p => p.shape === 'sphere');
  const warm = bulbs(true, 1800, 3000), cool = bulbs(true, 1800, 5000);
  const dim = bulbs(true, 450, 3000), off = bulbs(false, 1800, 3000), larger = bulbs(true, 1800, 3000, 2);
  expect(warm).toHaveLength(count);
  expect(new Set(warm.map(p => p.center.join(','))).size).toBe(count);
  warm.forEach((p, i) => {
    expect(p.lightBulb?.lumens).toBe(1800 / count);
    expect(cool[i]!.color).not.toBe(p.color);
    expect(dim[i]!.emission).toBeCloseTo(p.emission! / 4);
    expect(larger[i]!.emission).toBeCloseTo(p.emission! / 4);
    expect(off[i]!.center).toEqual(p.center);
    expect(off[i]!.emission).toBeUndefined();
    expect(off[i]!.lightBulb).toBeUndefined();
  });
});

it('seats the tube pendant lens above the metal lip in both lamp states', () => {
  const placed = placeCatalogDecor(entry('lt-pendant-tube'), room, point, 'light');
  for (const on of [false, true]) {
    const parts = catalogFurnitureParts({ ...placed, lamp: { on, lumens: 320, kelvin: 3000 } });
    const tube = parts.find(p => p.shape === 'cylinder' && p.profile)!;
    const lens = parts.find(p => p.shape === 'sphere')!;
    const lip = tube.center[1] - tube.size[1] / 2;
    const recessTop = tube.center[1] + tube.profile![6]![1] * tube.size[1];
    expect(lens.center[1] - lens.size[1] / 2).toBeGreaterThan(lip + tube.size[0] * .2);
    expect(lens.center[1] + lens.size[1] / 2).toBeCloseTo(recessTop);
  }
});

it('keeps a resized tube aperture aligned with its recessed lens', () => {
  const placed = placeCatalogDecor(entry('lt-pendant-tube'), room, point, 'light');
  const parts = catalogFurnitureParts({
    ...placed,
    orientation: 28,
    scale: 1.1,
    sizeFactors: { width: 1.2, depth: .9, height: 1.1 },
    lamp: { on: true, lumens: 320, kelvin: 3000 },
  });
  const tube = parts.find(part => part.shape === 'cylinder' && part.profile)!;
  const lens = parts.find(part => part.lightBulb)!;
  const aperture = lens.lightBulb!.recessedAperture!;
  expect(aperture.widthMm).toBeCloseTo(tube.size[0] * .9);
  expect(aperture.depthMm).toBeCloseTo(tube.size[2] * .9);
  expect(aperture.centerInsetMm).toBeCloseTo(lens.center[1] - (tube.center[1] - tube.size[1] / 2));
  expect(aperture.centerInsetMm).toBeGreaterThan(lens.size[1] / 2);
});
it('closes the neck of the metal bell pendant with an opaque socket fitting', () => {
  const lamp = placeCatalogDecor(entry('lt-pendant-bell'), room, point, 'bell');
  const parts = catalogFurnitureParts({ ...lamp, orientation: 28, sizeFactors: { width: 1.2, depth: .9, height: 1.1 } });
  const shadeIndex = parts.findIndex(part => part.profile);
  expect(shadeIndex).toBeGreaterThanOrEqual(0);
  const shade = parts[shadeIndex]!;
  const socket = parts[shadeIndex + 1]!;
  const shadeTop = shade.center[1] + shade.size[1] / 2;
  expect(socket.shape).toBe('cylinder');
  expect(socket.size[0]).toBeGreaterThan(.26 * shade.size[0]);
  expect(socket.size[2]).toBeGreaterThan(.26 * shade.size[2]);
  expect(socket.center[1] - socket.size[1] / 2).toBeLessThan(shadeTop);
  expect(socket.center[1] + socket.size[1] / 2).toBeGreaterThan(shadeTop);
  expect(socket.emission).toBeUndefined();
  expect(socket.lightBulb).toBeUndefined();
});

it('switches off the lamp without removing its shade or moving the optical centre', () => {
  const lamp = placeCatalogDecor(entry('lt-floor-arc'), room, point, 'lamp');
  const rotated = { ...lamp, orientation: 90, sizeFactors: { width: 1.2, depth: 1, height: .9 } };
  const on = DecorInstanceSchema.parse({ ...rotated, lamp: { on: true, lumens: 900, kelvin: 3000 } });
  const off = DecorInstanceSchema.parse({ ...on, lamp: { ...on.lamp, on: false } });
  const lit = catalogFurnitureParts(on);
  const unlit = catalogFurnitureParts(off);
  expect(lit.find(part => part.lightBulb)?.lightBulb?.lumens).toBe(900);
  expect(lit.find(part => part.lightBulb)?.center[2]).toBeLessThan(point.y);
  expect(unlit.some(part => part.lightBulb || part.emission)).toBe(false);
  expect(unlit.find(part => part.finish === 'lamp-shade')).toEqual(lit.find(part => part.finish === 'lamp-shade'));
  expect(unlit.find(part => part.shape === 'sphere')?.center).toEqual(lit.find(part => part.lightBulb)?.center);
});

it.each(['lt-pendant-large', 'lt-chandelier-linear'])('uses the visible capsule as the light source of clear %s', slug => {
  const placed = placeCatalogDecor(entry(slug), room, point, 'light');
  const lamp = { on: true, lumens: 1000, kelvin: 3000 };
  const clear = DecorInstanceSchema.parse({ ...placed, lamp: { ...lamp, globeFinish: 'clear' } });
  const original = catalogFurnitureParts({ ...placed, lamp }).filter(part => part.lightBulb);
  const candidate = catalogFurnitureParts(clear);
  const optics = candidate.filter(part => part.lightBulb);
  expect(optics.map(({ center, size, lightBulb }) => ({ center, size, lumens: lightBulb?.lumens })))
    .toEqual(original.map(({ center, size, lightBulb }) => ({ center, size, lumens: lightBulb?.lumens })));
  expect(optics.every(part => part.finish === 'pendant-clear-globe' && !part.emission)).toBe(true);
  const capsules = candidate.filter(part => part.finish === 'pendant-inner-lamp' && part.emission);
  expect(capsules).toHaveLength(optics.length);
  optics.forEach((part, index) => {
    expect(part.lightBulb?.radiusMm).toBeCloseTo(Math.min(...capsules[index]!.size) / 2);
  });
  const resized = catalogFurnitureParts({ ...clear, scale: 1.5, sizeFactors: { width: .8, height: 1.1, depth: .7 } });
  const resizedCapsule = resized.find(part => part.finish === 'pendant-inner-lamp')!;
  expect(resized.find(part => part.lightBulb)?.lightBulb?.radiusMm).toBeCloseTo(Math.min(...resizedCapsule.size) / 2);
  const capsule = (scale: number) => catalogFurnitureParts({ ...clear, scale })
    .find(part => part.finish === 'pendant-inner-lamp')!.emission!;
  expect(capsule(2)).toBeCloseTo(capsule(1) / 4);
  expect(catalogFurnitureParts({ ...clear, lamp: { ...clear.lamp!, on: false } })
    .some(part => part.emission || part.lightBulb)).toBe(false);
  const etched = DecorInstanceSchema.parse({ ...clear, lamp: { ...clear.lamp, globeFinish: 'etched' } });
  let index = 0;
  expect(catalogFurnitureParts(etched)).toEqual(candidate.map(part => part.finish === 'pendant-clear-globe'
    ? { ...part, finish: 'pendant-etched-globe', lightBulb: original[index++]!.lightBulb } : part));
  const highHaze = DecorInstanceSchema.parse({ ...etched, lamp: { ...etched.lamp, globeFinish: 'high-haze' } });
  expect(catalogFurnitureParts(highHaze)).toEqual(catalogFurnitureParts(etched).map(part =>
    part.finish === 'pendant-etched-globe' ? { ...part, highHazeGlobe: true } : part));
});

it('resizes the curtain fabric and rail span while preserving hardware cross sections', () => {
  const curtain = entry('acc-curtains');
  const item = { id: 'curtain', catalogItemId: 'built-in:decor:acc-curtains',
    position: { x: 900, y: 450 }, z: 600, orientation: 90, scale: 1.2 };
  const original = catalogFurnitureParts(item);
  const sizeFactors = { width: .8, height: .6, depth: .65 };
  const resized = catalogFurnitureParts({ ...item, sizeFactors });
  const originalRail = original[0]!;
  const rail = resized[0]!;
  expect(rail.size[0]).toBeCloseTo(originalRail.size[0] * sizeFactors.width);
  expect(rail.size[1]).toBeCloseTo(18 * item.scale);
  expect(rail.size[2]).toBeCloseTo(18 * item.scale);
  const top = item.z + curtain.defaultHeight * item.scale * sizeFactors.height;
  expect(rail.center[1] + rail.size[1] / 2).toBeCloseTo(top);
  const rings = resized.filter(part => part.shape === 'cylinder');
  expect(rings).toHaveLength(14);
  for (const ring of rings) {
    const [width, height, depth] = ring.size;
    expect(width).toBeCloseTo(10 * item.scale);
    expect(height).toBeCloseTo(28 * item.scale);
    expect(depth).toBeCloseTo(10 * item.scale);
    expect(ring.center[1]).toBeCloseTo(top - 15 * item.scale);
  }
  for (const fabric of resized.filter(part => part.linen === 'curtain')) {
    expect(fabric.center[1] - fabric.size[1] / 2).toBeCloseTo(item.z);
    expect(fabric.center[1] + fabric.size[1] / 2).toBeCloseTo(top - rail.size[1]);
  }
  const miniature = catalogFurnitureParts({ ...item, sizeFactors: { width: .001, depth: .001, height: .001 } });
  expect(miniature).toHaveLength(resized.length);
  expect(miniature.every(part => part.size.every(value => value > 0))).toBe(true);
});

it('changes the curtain drop without moving the rail or the tops of the panels', () => {
  const item = { id: 'curtain', catalogItemId: 'built-in:decor:acc-curtains',
    position: { x: 900, y: 450 }, z: 45, orientation: 90, scale: 1.2,
    sizeFactors: { width: .8, height: .6, depth: .65 } };
  const current = catalogFurnitureParts(item);
  expect(catalogFurnitureParts({ ...item, curtainDropOffsetMm: 0 })).toEqual(current);
  for (const offset of [42, -35]) {
    const adjusted = catalogFurnitureParts({ ...item, curtainDropOffsetMm: offset });
    expect(adjusted.filter(part => part.linen !== 'curtain')).toEqual(current.filter(part => part.linen !== 'curtain'));
    const originalPanels = current.filter(part => part.linen === 'curtain');
    for (const [i, panel] of adjusted.filter(part => part.linen === 'curtain').entries()) {
      const original = originalPanels[i]!;
      expect(panel.size[1] - original.size[1]).toBeCloseTo(offset);
      expect(panel.center[1] + panel.size[1] / 2).toBeCloseTo(original.center[1] + original.size[1] / 2);
      expect(panel.center[1] - panel.size[1] / 2).toBeCloseTo(item.z - offset);
    }
  }
  const miniature = { ...item, sizeFactors: { width: .1, height: .04, depth: .1 } };
  const shortened = catalogFurnitureParts({ ...miniature, curtainDropOffsetMm: -250 });
  expect(shortened.filter(part => part.linen === 'curtain').every(part => part.size[1] > 0)).toBe(true);
});
it('clears a projecting sill in the room direction without resizing saved curtains', () => {
  const corners = [{ x: 4000, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 3000 }, { x: 4000, y: 3000 }];
  const walls = corners.map((start, index) => ({ id: 'w' + index, start, end: corners[(index + 1) % 4]!, thickness: 140, height: 2700 }));
  const space = { ...room, walls, windows: [{ id: 'win', wallId: 'w0', width: 1600, height: 2200, position: 1000, sillHeight: 130 }] } as Space;
  const fitted = placeCatalogDecor(entry('acc-curtains'), space, { x: 2200, y: 148 }, 'curtains');
  const curtain = { ...fitted, position: { x: 2200, y: 148 }, curtainOpeningPercent: 68, curtainFold: 'wave' as const,
    sizeFactors: { width: 1.38, depth: 1, height: 1.1 } };
  const position = clearCurtainWindowSill(space, curtain);
  expect(position?.x).toBeCloseTo(2200);
  expect(position?.y).toBeCloseTo(190.5);
  expect(clearCurtainWindowSill(space, { ...curtain, position: position! })).toBeUndefined();
  expect(clearCurtainWindowSill(space, { ...curtain, z: 160 })).toBeUndefined();
  expect(clearCurtainWindowSill(space, { ...curtain, position: { x: 2200, y: 900 } })).toBeUndefined();
});

it('clears overlapping stock blinds along the shortest room-side curtain axis', () => {
  const corners = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];
  const walls = corners.map((start, index) => ({ id: 'w' + index, start, end: corners[(index + 1) % 4]!, thickness: 140, height: 2700 }));
  const space = { ...room, walls } as Space;
  const curtain = { ...placeCatalogDecor(entry('acc-curtains'), space, { x: 1300, y: 180 }, 'curtains'),
    orientation: 0, z: 15, curtainOpeningPercent: 0 };
  const blind = { ...placeCatalogDecor(entry('acc-venetian-blind'), space, { x: 1300, y: 170 }, 'blind'),
    orientation: 0, z: 900 };
  const parallel = { ...space, decor: [curtain, blind] };
  const inward = clearCurtainBlindOverlap(parallel, curtain)!;
  expect(inward.x).toBeCloseTo(curtain.position.x);
  expect(inward.y).toBeGreaterThan(curtain.position.y);
  expect(clearCurtainBlindOverlap(parallel, { ...curtain, position: inward })).toBeUndefined();

  const corner = { ...space, decor: [curtain, { ...blind, orientation: 90, position: { x: 455, y: 655 } }] };
  const sideways = clearCurtainBlindOverlap(corner, curtain)!;
  expect(sideways.x).toBeGreaterThan(curtain.position.x);
  expect(sideways.y).toBeCloseTo(curtain.position.y);
  expect(clearCurtainBlindOverlap(corner, { ...curtain, position: sideways })).toBeUndefined();
  expect(clearCurtainBlindOverlap(space, curtain)).toBeUndefined();
  expect(clearCurtainBlindOverlap({ ...space, decor: [{ ...blind, z: 2700 }] }, curtain)).toBeUndefined();
});

it('fits curtains to the window and keeps both panels on the inside of a reversed wall', () => {
  const corners = [{x:4000,y:0},{x:0,y:0},{x:0,y:3000},{x:4000,y:3000}];
  const walls = corners.map((start,i) => ({ id:'w'+i, start, end:corners[(i+1)%4]!, thickness:150, height:2700 }));
  const space = { ...room, walls, windows:[{ id:'win',wallId:'w0',width:1200,height:1200,position:1300,sillHeight:900 }] } as Space;
  const item=entry('acc-curtains');
  const curtains=placeCatalogDecor(item,space,{x:2100,y:140},'curtains');
  expect(curtains.position.x).toBeCloseTo(2100);
  expect(curtains.position.y).toBeCloseTo(192);
  expect(curtains.sizeFactors!.width*item.defaultWidth).toBe(1500);
  expect(curtains.z+curtains.sizeFactors!.height*item.defaultHeight).toBe(2220);
  const saved = { ...curtains, z: 80, scale: 1.2, curtainOpeningPercent: 0, curtainFabric: 'dim-out' as const };
  const patch = refitCurtainToWindow(space, saved);
  expect(patch).toEqual({ position: curtains.position, orientation: curtains.orientation, z: curtains.z,
    scale: 1, sizeFactors: curtains.sizeFactors });
  const refitted = catalogFurnitureParts({ ...saved, ...patch }).filter(part => part.linen === 'curtain');
  expect(refitted.every(part => part.curtainFabric === 'dim-out')).toBe(true);
  expect(refitCurtainToWindow({ ...space, windows: [] }, saved)).toBeUndefined();
  const clipped = { ...space, windows: [{ ...space.windows![0]!, position: 3000, width: 1800 }] };
  const clippedFit = refitCurtainToWindow(clipped, { ...saved, position: { x: 500, y: 192 } });
  expect(clippedFit?.sizeFactors?.width).toBeCloseTo(1300 / item.defaultWidth);
  const original = catalogFurnitureParts(curtains);
  expect(original.filter(part => part.linen === 'curtain').map(part => part.curtainFabric)).toEqual(['linen', 'linen']);
  const panels = original.filter(part => part.linen === 'curtain');
  expect(panels.map(part => part.curtainPanel)).toEqual(['left', 'right']);
  const cloth = panels.map(part => bedLinenMesh('curtain', part.curtainPanel));
  expect(cloth[0]!.indices).toEqual(cloth[1]!.indices);
  expect(cloth[0]!.positions).not.toEqual(cloth[1]!.positions);
  for (const mesh of cloth) {
    const vertical = mesh.positions.filter((_, index) => index % 3 === 1);
    expect(Math.max(...vertical)).toBeLessThanOrEqual(.5);
    expect(Math.min(...vertical)).toBeGreaterThanOrEqual(-.5);
  }
  const sheer = catalogFurnitureParts({ ...curtains, curtainFabric: 'sheer' });
  expect(sheer.filter(part => part.linen === 'curtain').map(part => part.curtainFabric)).toEqual(['sheer', 'sheer']);
  expect(sheer.map(part => part.size)).toEqual(original.map(part => part.size));
  expect(catalogFurnitureParts({ ...curtains, curtainOpeningPercent: 100 })).toEqual(original);
  const closed = catalogFurnitureParts({ ...curtains, curtainOpeningPercent: 0 });
  expect(closed[0]).toEqual(original[0]);
  const partiallyOpen = catalogFurnitureParts({ ...curtains, curtainOpeningPercent: 50 });
  for (const [index, panel] of closed.filter(part => part.linen === 'curtain').entries()) {
    expect(panel.size[0]).toBeGreaterThan(partiallyOpen.filter(part => part.linen === 'curtain')[index]!.size[0]);
    expect(panel.size.slice(1)).toEqual(panels[index]!.size.slice(1));
    expect(panel.center[1]).toBeCloseTo(panels[index]!.center[1], 8);
    expect(panel.center[2]).toBeCloseTo(panels[index]!.center[2], 8);
    const cloth = bedLinenMesh('curtain', panel.curtainPanel);
    const leftPanel = panel.curtainPanel === 'left';
    const edge = leftPanel ? cloth.columns - 1 : 0;
    for (let row = 0; row < cloth.rows; row++) {
      const localX = cloth.positions[3 * (row * cloth.columns + edge)]!;
      const overlap = (leftPanel ? localX : -localX) * panel.size[0] - Math.abs(panel.center[0] - curtains.position.x);
      expect(overlap).toBeGreaterThan(0);
    }
  }

  for (const [index, closedPanel] of closed.filter(part => part.linen === 'curtain').entries()) {
    const openPanel = panels[index]!;
    expect(openPanel.curtainGather).toBeGreaterThan(1);
    const openMesh = bedLinenMesh('curtain', openPanel.curtainPanel, openPanel.curtainGather);
    const closedMesh = bedLinenMesh('curtain', closedPanel.curtainPanel);
    for (let row = 0; row < openMesh.rows; row++) {
      for (const side of [0, 1]) {
        const openEdge = (row * openMesh.columns + side * (openMesh.columns - 1)) * 3;
        const closedEdge = (row * closedMesh.columns + side * (closedMesh.columns - 1)) * 3;
        expect(openMesh.positions.slice(openEdge, openEdge + 3)).toEqual(
          closedMesh.positions.slice(closedEdge, closedEdge + 3),
        );
      }
    }
    const developedWidth = (part: typeof closedPanel) => {
      const mesh = bedLinenMesh('curtain', part.curtainPanel, part.curtainGather);
      const drops = [.25, .5, .75];
      const lengths = drops.map(drop => {
        const start = 3 * Math.round(drop * (mesh.rows - 1)) * mesh.columns;
        let length = 0;
        for (let index = start + 3; index < start + 3 * mesh.columns; index += 3) {
          length += Math.hypot((mesh.positions[index]! - mesh.positions[index - 3]!) * part.size[0],
            (mesh.positions[index + 2]! - mesh.positions[index - 1]!) * part.size[2]);
          expect(Math.abs(mesh.positions[index + 2]!)).toBeLessThan(.5);
        }
        return length;
      });
      return lengths.reduce((sum, length) => sum + length, 0) / drops.length;
    };
    expect(developedWidth(openPanel) / developedWidth(closedPanel)).toBeCloseTo(1, 2);
  }
});

it('retains wave-fold curtain width while the panel opens', () => {
  const curtain = { id: 'wave', catalogItemId: 'built-in:decor:acc-curtains', position: point,
    orientation: 0, z: 0, scale: 1, curtainFold: 'wave' as const };
  const panel = (curtainOpeningPercent: number) => catalogFurnitureParts({ ...curtain, curtainOpeningPercent })
    .find(part => part.linen === 'curtain')!;
  const closed = panel(0), open = panel(90);
  expect(open.curtainFold).toBe('wave');
  expect(open.curtainGather).toBeGreaterThan(1);
  const meshFor = (part: typeof closed) => bedLinenMesh('curtain', part.curtainPanel, part.curtainGather, part.curtainFold);
  const width = (part: typeof closed) => {
    const mesh = meshFor(part);
    const start = 3 * Math.floor(mesh.rows / 2) * mesh.columns;
    let length = 0;
    for (let i = start + 3; i < start + mesh.columns * 3; i += 3) {
      length += Math.hypot((mesh.positions[i]! - mesh.positions[i - 3]!) * part.size[0],
        (mesh.positions[i + 2]! - mesh.positions[i - 1]!) * part.size[2]);
    }
    return length;
  };
  expect(width(open) / width(closed)).toBeCloseTo(1, 2);
  const wave = meshFor(closed);
  expect(wave.positions).not.toEqual(bedLinenMesh('curtain', closed.curtainPanel).positions);
  const hem = 3 * wave.columns * (wave.rows - 1);
  expect(new Set(wave.positions.slice(hem, hem + 3 * wave.columns).filter((_, i) => i % 3 === 1)).size).toBe(1);
});

it.each([undefined, 'wave'] as const)('carries developed curtain width into the gathered %s heading', curtainFold => {
  const closedWidth = 2424.8;
  const width = 1216.73;
  const height = 2558;
  const depth = 111.8;
  const size: [number, number, number] = [width, height, depth];
  const gather = curtainGatherForWidth(width, depth, closedWidth, 'left', curtainFold);
  const stock = bedLinenMesh('curtain', 'left', gather, curtainFold);
  const closed = bedLinenMesh('curtain', 'left', 1, curtainFold);
  const gathered = curtainLinenMesh({ size, curtainPanel: 'left', curtainGather: gather, curtainFold,
    curtainClosedWidth: closedWidth });
  function developedWidth(mesh: LinenMesh, projectedWidth: number, row: number) {
    const start = row * mesh.columns * 3;
    let widthMm = 0;
    for (let i = start + 3; i < start + mesh.columns * 3; i += 3) {
      widthMm += Math.hypot((mesh.positions[i]! - mesh.positions[i - 3]!) * projectedWidth,
        (mesh.positions[i + 2]! - mesh.positions[i - 1]!) * depth);
    }
    return widthMm;
  }
  expect(developedWidth(stock, width, 0) / developedWidth(closed, closedWidth, 0)).toBeLessThan(.6);
  expect(developedWidth(gathered, width, 0) / developedWidth(closed, closedWidth, 0)).toBeGreaterThan(.95);
  const depthBounds = (mesh: LinenMesh) => mesh.positions.reduce<[number, number]>(([min, max], coordinate, index) =>
    index % 3 === 2 ? [Math.min(min, coordinate), Math.max(max, coordinate)] : [min, max], [Infinity, -Infinity]);
  const [oldNear, oldFar] = depthBounds(stock);
  const [newNear, newFar] = depthBounds(gathered);
  expect(newNear).toBeGreaterThanOrEqual(oldNear - .001);
  expect(newFar).toBeLessThanOrEqual(oldFar + .001);
  for (const row of [0, 6, 18, 30, 60]) {
    for (const side of [0, 1]) {
      const oldEdge = 3 * (row * stock.columns + side * (stock.columns - 1));
      const newEdge = 3 * (row * gathered.columns + side * (gathered.columns - 1));
      for (let axis = 0; axis < 3; axis++) {
        expect(gathered.positions[newEdge + axis]).toBeCloseTo(stock.positions[oldEdge + axis]!, 12);
      }
    }
  }
  // The body keeps the original points at the shared columns.
  for (let col = 0; col < stock.columns; col++) {
    const oldIndex = 3 * (30 * stock.columns + col);
    const newIndex = 3 * (30 * gathered.columns + col * 3);
    expect(gathered.positions[newIndex + 2]).toBeCloseTo(stock.positions[oldIndex + 2]!, 12);
  }
});

it('rests books on a rotated coffee table and positions the draped cloth over the support', () => {
  const table = { ...placeCatalogDecor(entry('table-coffee-rect'), room, point, 'table'), orientation: 90 };
  const furnished = { ...room, decor: [table] };
  const drop = { x: point.x, y: point.y + 500 };
  expect(placeCatalogDecor(entry('acc-books'), furnished, drop, 'books').z).toBe(400);
  const cloth = entry('acc-throw');
  expect(placeCatalogDecor(cloth, furnished, drop, 'throw').z).toBeCloseTo(400-cloth.defaultHeight*.78);
  expect(placeCatalogDecor(cloth, furnished, { x: 9000, y: 9000 }, 'throw').z).toBe(0);
});

it('rests surface props on automatic kitchen worktops and keeps authored cutouts clear', () => {
  const cabinet = { id: 'base', type: 'base', x: 0, y: 0, width: 800, depth: 600, height: 720,
    thick: 18, shelves: 1, drawers: 0, material: 'Test', orientation: 0,
    countertopSpec: { thicknessMm: 40, material: 'White Marble' } } as Module;
  const kitchen = { ...room, modules: [cabinet] };
  const books = entry('acc-books');
  expect(placeCatalogDecor(books, kitchen, { x: 400, y: 300 }, 'books').z).toBeGreaterThan(720);
  const outline = [{ x:0,y:0 }, { x:800,y:0 }, { x:800,y:600 }, { x:0,y:600 }];
  const opening = [{ x:350,y:250 }, { x:500,y:250 }, { x:500,y:400 }, { x:350,y:400 }];
  const withTop: Space = { ...kitchen, worktops: [{ id: 'stone', polygon: outline, cutouts: [opening],
    sourceModuleIds: [cabinet.id], topZ: 1000, thickness: 40, overhang: 0, material: 'White Marble', edgeProfile: 'square' }] };
  expect(placeCatalogDecor(books, withTop, { x:200,y:200 }, 'books').z).toBe(1000);
  expect(placeCatalogDecor(books, withTop, { x:400,y:300 }, 'books').z).toBe(0);
  const inset = { ...cabinet, worktopCutout: { reference: 'Sink', width: 400, depth: 300 } };
  expect(placeCatalogDecor(books, { ...kitchen, modules: [inset] }, { x: 400, y: 300 }, 'books').z).toBe(0);
  expect(placeCatalogDecor(books, { ...kitchen, modules: [{ ...cabinet, excludedFromProduction: true }] },
    { x: 400, y: 300 }, 'books').z).toBe(0);
});

it.each(['acc-cushion','acc-pillow','acc-throw','acc-blanket-folded','acc-quilt'])('produces renderable cloth for %s', slug => {
  const prop = placeCatalogDecor(entry(slug), room, point, 'cloth');
  const parts = catalogFurnitureParts(prop);
  expect(parts.length).toBeGreaterThan(0);
  for (const part of parts) {
    expect(part.linen).toBeDefined();
    const mesh = bedLinenMesh(part.linen!);
    expect(mesh.positions.every(Number.isFinite)).toBe(true);
    expect(Math.max(...mesh.indices)).toBeLessThan(mesh.positions.length / 3);
  }
});

it.each(['bed-single', 'bed-queen', 'bed-king'])('keeps the duvet surface over the mattress for %s', slug => {
  const bed = placeCatalogDecor(entry(slug), room, point, 'bed');
  const parts = catalogFurnitureParts(bed);
  const duvet = parts.find(part => part.linen === 'duvet')!;
  const mattress = parts[1]!;
  const positions = bedLinenMesh('duvet').positions;
  const lowerSkin = positions.length / 2;
  const surface = mattress.center[1] + mattress.size[1] / 2;
  let checked = 0;
  for (let i = 0; i < lowerSkin; i += 3) {
    const x = duvet.center[0] + positions[i]! * duvet.size[0];
    const z = duvet.center[2] + positions[i + 2]! * duvet.size[2];
    if (Math.abs(x - mattress.center[0]) >= mattress.size[0] / 2 - 3 ||
        Math.abs(z - mattress.center[2]) >= mattress.size[2] / 2 - 3) continue;
    expect(duvet.center[1] + positions[lowerSkin + i + 1]! * duvet.size[1]).toBeGreaterThan(surface);
    checked++;
  }
  expect(checked).toBeGreaterThan(1_000);
});

it('keeps the duvet skin from folding through itself in plan', () => {
  const { positions, indices, columns, rows } = bedLinenMesh('duvet');
  const skinIndexCount = (columns - 1) * (rows - 1) * 12;
  for (let index = 0; index < skinIndexCount; index += 3) {
    const a = indices[index]! * 3;
    const b = indices[index + 1]! * 3;
    const c = indices[index + 2]! * 3;
    if (Math.max(a, b, c) >= positions.length / 2) continue;
    const projectedArea = (positions[c]! - positions[a]!) * (positions[b + 2]! - positions[a + 2]!)
      - (positions[b]! - positions[a]!) * (positions[c + 2]! - positions[a + 2]!);
    expect(projectedArea).toBeGreaterThan(0);
  }
});

it('keeps the recessed queen-bed frame under the mattress when resized', () => {
  const bed = {
    ...placeCatalogDecor(entry('bed-queen'), room, point, 'bed'),
    z: 40,
    sizeFactors: { width: 1.1, height: .9, depth: 1.2 },
  };
  const parts = catalogFurnitureParts(bed);
  const mattress = parts.find(part => part.finish === 'mattress-ticking')!;
  const timber = parts.filter(part => part.finish === 'wood');
  const platform = timber.find(part => part.size[1] === 30 * .9)!;
  const headboard = timber[1]!;
  const bottom = (part: typeof mattress) => part.center[1] - part.size[1] / 2;
  const top = (part: typeof mattress) => part.center[1] + part.size[1] / 2;
  const plinth = parts.find(part => Math.abs(bottom(part) - bed.z) < .001)!;
  expect(top(platform)).toBeCloseTo(bottom(mattress));
  const apron = timber[0]!;
  expect(top(apron)).toBeCloseTo(bottom(platform));
  expect(top(plinth)).toBeCloseTo(bottom(apron));
  expect(plinth.size[0]).toBeLessThan(apron.size[0]);
  expect(plinth.size[2]).toBeLessThan(apron.size[2]);
  expect(platform.size[0]).toBeCloseTo(entry('bed-queen').defaultWidth * 1.1);
  expect(headboard.center[2] + headboard.size[2] / 2).toBeCloseTo(platform.center[2] - platform.size[2] / 2);
  expect(platform.size[2] + headboard.size[2]).toBeCloseTo(entry('bed-queen').defaultDepth * 1.2);
});

it('fits a quilt against the draped geometry of a rotated bed', () => {
  const bed = { ...placeCatalogDecor(entry('bed-king'), room, point, 'bed'), orientation: 38 };
  const quilt = { ...placeCatalogDecor(entry('acc-quilt'), room, point, 'quilt'), z: bed.z + 605, orientation: 38 };
  const part = catalogFurnitureParts(quilt)[0]!;
  const base = bedLinenMesh('quilt');
  const fitted = drapedLinenMesh(part, [bed])!;
  const skin = base.positions.length / 2;
  expect(fitted.positions.some((value, i) => i % 3 === 1 && value > base.positions[i]! + .02)).toBe(true);
  for (let i = 1; i < skin; i += 3) {
    expect(fitted.positions[i]! - fitted.positions[i + skin]!).toBeCloseTo(base.positions[i]! - base.positions[i + skin]!);
  }
});

it('drapes across the bundled sofa arm without changing the standalone throw mesh', () => {
  const sofa = placeCatalogDecor(entry('sofa-3seat'), room, point, 'sofa');
  const drop = { x: point.x + 540, y: point.y + 55 };
  const throwItem = placeCatalogDecor(entry('acc-throw'), { ...room, decor: [sofa] }, drop, 'throw');
  const part = catalogFurnitureParts(throwItem)[0]!;
  const base = bedLinenMesh('throw'), before = base.positions.slice();
  const fitted = drapedLinenMesh(part, [sofa])!;
  expect(sofaSurfaceHeight(sofa, drop.x,drop.y)).toBeGreaterThan(350);
  expect(fitted.positions.every(Number.isFinite)).toBe(true);
  expect(fitted.positions.some((v,i) => i%3===1 && v > before[i]!+.2)).toBe(true);
  expect(base.positions).toEqual(before);
  expect(drapedLinenMesh(part, [])).toBeUndefined();
});

it('supports a hanging throw on a scaled round ottoman', () => {
  const seat = { ...placeCatalogDecor(entry('studio-pleated-linen-ottoman'), room, point, 'ottoman'), scale: .92 };
  const item = {
    ...placeCatalogDecor(entry('acc-throw'), room, point, 'throw'),
    position: { x: seat.position.x + 65, y: seat.position.y + 118 },
    z: seat.z + 346.76,
    orientation: 49,
    sizeFactors: { width: 1.12, depth: .57, height: .54 },
  };
  const fitted = catalogFurnitureParts(item)[0]!;
  const hanging = { ...fitted, beddingDrape: 'hanging' as const };
  expect(drapedLinenMesh(fitted, [seat])).toBeUndefined();
  expect(drapedLinenMesh(hanging, [])).toBeUndefined();

  const mesh = drapedLinenMesh(hanging, [seat])!;
  expect(mesh.indices).toEqual(bedLinenMesh('throw').indices);
  const heights = mesh.positions.filter((_, index) => index % 3 === 1)
    .map(height => hanging.center[1] + height * hanging.size[1]);
  expect(Math.max(...heights)).toBeGreaterThan(seat.z + 453 * seat.scale);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(1.99);
  expect(Math.min(...heights)).toBeLessThan(seat.z + 100);
});

it('hangs a throw over a sofa arm without stretching the free hem across adjacent rows', () => {
  const sofa = { ...placeCatalogDecor(entry('studio-sofa-cloud'), room, point, 'sofa'), scale: 1.04 };
  const position = { x: point.x + 1055, y: point.y + 330 };
  const linen = { ...placeCatalogDecor(entry('acc-throw'), { ...room, decor: [sofa] }, position, 'throw'),
    z: 457, orientation: 15, scale: .7 };
  const part = catalogFurnitureParts(linen)[0]!;
  const fitted = drapedLinenMesh(part, [sofa])!;
  const hanging = drapedLinenMesh({ ...part, beddingDrape: 'hanging' }, [sofa])!;
  const original = bedLinenMesh('throw');
  const [width, height, depth] = part.size;
  const lowerHem = (mesh: typeof fitted) => {
    let lower = Infinity;
    for (let i = 1; i < mesh.positions.length / 2; i += 3) lower = Math.min(lower, mesh.positions[i]!);
    return lower * height + part.center[1];
  };
  expect(lowerHem(hanging)).toBeLessThan(lowerHem(fitted) - 100);
  const edgeLength = (mesh: typeof fitted, a: number, b: number) => Math.hypot(
    (mesh.positions[3 * a]! - mesh.positions[3 * b]!) * width,
    (mesh.positions[3 * a + 1]! - mesh.positions[3 * b + 1]!) * height,
    (mesh.positions[3 * a + 2]! - mesh.positions[3 * b + 2]!) * depth,
  );
  let maxStretch = 0;
  for (let i = 0; i < original.indices.length; i += 3) {
    const face = original.indices.slice(i, i + 3);
    if (face.some(vertex => 6 * (vertex + 1) > original.positions.length)) continue;
    for (let v = 0; v < 3; v++) {
      const a = face[v]!, b = face[(v + 1) % 3]!;
      maxStretch = Math.max(maxStretch, edgeLength(hanging, a, b) / edgeLength(original, a, b));
    }
  }
  expect(maxStretch).toBeLessThan(3);
});

it('fits a throw over a bed and the quilt resting on it', () => {
  const bed = { ...placeCatalogDecor(entry('bed-king'), room, point, 'bed'), orientation: 38 };
  const quilt = { ...placeCatalogDecor(entry('acc-quilt'), room, point, 'quilt'), z: bed.z + 605, orientation: 38 };
  const item = placeCatalogDecor(entry('acc-throw'), { ...room, decor: [bed, quilt] }, point, 'throw');
  const part = catalogFurnitureParts({ ...item, orientation: 38 })[0]!;
  const bare = drapedLinenMesh(part, [bed])!;
  const layered = drapedLinenMesh(part, [quilt, bed])!;
  const base = bedLinenMesh('throw');
  const skin = base.positions.length / 2;
  expect(layered.indices).toEqual(base.indices);
  expect(bare.positions).not.toEqual(base.positions);
  expect(layered.positions.some((value, index) => index % 3 === 1 && index < skin
    && value > bare.positions[index]! + .02)).toBe(true);
  for (let i = 1; i < skin; i += 3) {
    expect(layered.positions[i]! - layered.positions[i + skin]!).toBeCloseTo(base.positions[i]! - base.positions[i + skin]!);
  }
  expect(drapedLinenMesh(part, [quilt])).toBeUndefined();
});

it('eases the unsupported edge of a rotated throw over a relaxed duvet', () => {
  const bed = {
    ...placeCatalogDecor(entry('bed-king'), room, point, 'bed'),
    sizeFactors: { width: 1.07, depth: 1, height: .99 },
    duvetStyle: 'relaxed' as const,
  };
  const drop = { x: point.x + 470, y: point.y + 690 };
  const item = {
    ...placeCatalogDecor(entry('acc-throw'), room, drop, 'throw'),
    orientation: 15, scale: 1.04, z: bed.z + 588.24,
  };
  const part = catalogFurnitureParts(item)[0]!;
  const fitted = drapedLinenMesh(part, [bed])!;
  const [width, height, depth] = part.size;
  const { indices, positions } = fitted;
  let steepestEdge = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const vertices = indices.slice(i, i + 3).map(vertex => vertex * 3);
    if (vertices.some(vertex => vertex >= positions.length / 2)) continue;
    for (let j = 0; j < 3; j++) {
      const a = vertices[j]!, b = vertices[(j + 1) % 3]!;
      const run = Math.hypot((positions[a]! - positions[b]!) * width,
        (positions[a + 2]! - positions[b + 2]!) * depth);
      if (run < 1) continue;
      const rise = Math.abs(positions[a + 1]! - positions[b + 1]!) * height;
      steepestEdge = Math.max(steepestEdge, rise / run);
    }
  }
  expect(steepestEdge).toBeLessThan(1.4);
});

it('fits a quilt to bundled bed geometry without modifying the stock linen mesh', () => {
  const bed = { ...placeCatalogDecor(entry('studio-bed-channel'), room, point, 'scanned-bed'), orientation: 17 };
  const support = residentialSupportHeight(bed, point.x, point.y);
  expect(support).toBeGreaterThan(400);
  const quilt = { ...placeCatalogDecor(entry('acc-quilt'), room, point, 'quilt'), z: support! - 124 };
  const part = catalogFurnitureParts(quilt)[0]!;
  const source = bedLinenMesh('quilt');
  const fitted = drapedLinenMesh(part, [bed]);
  expect(fitted?.positions).toHaveLength(source.positions.length);
  expect(fitted!.positions.some((value, i) => i % 3 === 1 && value > source.positions[i]! + .03)).toBe(true);
  const customBed = { ...bed, catalogModel: {
    name: 'Custom bed', decorKind: 'bed' as const, modelUrl: '/furniture/custom.glb',
    defaultWidth: 1800, defaultDepth: 2050, defaultHeight: 1000,
  } };
  expect(drapedLinenMesh(part, [customBed])).toBeUndefined();
});

it('lets an extended hem hang below the supported fabric on a bundled bed', () => {
  const bed = placeCatalogDecor(entry('studio-bed-channel'), room, point, 'bed');
  const drop = { x: point.x + 520, y: point.y + 680 };
  const item = placeCatalogDecor(entry('acc-throw'), { ...room, decor: [bed] }, drop, 'throw');
  const part = catalogFurnitureParts(DecorInstanceSchema.parse({
    ...item, beddingDrape: 'hanging', sizeFactors: { width: 1.35, depth: 1.6, height: 1 },
  }))[0]!;
  const fitted = drapedLinenMesh(part, [bed])!;
  const source = bedLinenMesh('throw');
  const half = source.positions.length / 2;
  const sample = { count: 0, largestDrop: 0, largestContraction: 0, largestRadialThickness: 0 };
  for (let i = 0; i < half; i += 3) {
    const x = part.center[0] + fitted.positions[i]! * part.size[0];
    const z = part.center[2] + fitted.positions[i + 2]! * part.size[2];
    if (residentialSupportHeight(bed, x, z, true) !== undefined) continue;
    const y = i + 1;
    sample.count++;
    sample.largestDrop = Math.max(sample.largestDrop, (source.positions[y]! - fitted.positions[y]!) * part.size[1]);
    const sourceDistance = Math.hypot(source.positions[i]! * part.size[0], source.positions[i + 2]! * part.size[2]);
    const fittedDistance = Math.hypot(fitted.positions[i]! * part.size[0], fitted.positions[i + 2]! * part.size[2]);
    sample.largestContraction = Math.max(sample.largestContraction, sourceDistance - fittedDistance);
    const radialThickness = Math.hypot((fitted.positions[i]! - fitted.positions[i + half]!) * part.size[0],
      (fitted.positions[i + 2]! - fitted.positions[i + half + 2]!) * part.size[2]);
    const verticalThickness = (fitted.positions[y]! - fitted.positions[y + half]!) * part.size[1];
    const undeformedThickness = (source.positions[y]! - source.positions[y + half]!) * part.size[1];
    expect(Math.hypot(radialThickness, verticalThickness)).toBeCloseTo(undeformedThickness);
    expect(part.center[1] + fitted.positions[y + half]! * part.size[1]).toBeGreaterThanOrEqual(1.999);
    sample.largestRadialThickness = Math.max(sample.largestRadialThickness, radialThickness);
  }
  expect(sample.count).toBeGreaterThan(0);
  expect(sample.largestDrop).toBeGreaterThan(25);
  expect(sample.largestContraction).toBeGreaterThan(40);
  expect(sample.largestRadialThickness).toBeGreaterThan(1);
});

it('seats a bundled cushion on the bedding during catalog placement', () => {
  const bed = { ...placeCatalogDecor(entry('bed-queen'), room, point, 'bed'), orientation: 38 };
  const furnished = { ...room, decor: [bed] };
  const cushion = placeCatalogDecor(entry('studio-channel-lumbar'), furnished, point, 'cushion');
  expect(cushion.z).toBeGreaterThan(660);
  expect(cushion.z).toBeLessThan(736);
  expect(beddingAccessoryElevation({ ...cushion, z: 1600 }, [bed])).toBe(cushion.z);
  expect(beddingAccessoryElevation({ ...cushion, position: { x: 10, y: 10 } }, [bed])).toBeUndefined();
});

it('places a leaning pillow within one millimetre of the measured bed contact height', () => {
  const bed = { ...placeCatalogDecor(entry('studio-bed-channel'), room, point, 'bed'),
    position: { x: 1200, y: 1400 }, z: 0, orientation: 0 };
  const pillow = { ...placeCatalogDecor(entry('studio-leaning-linen-pillow'), room, point, 'pillow'),
    position: { x: 810, y: 624 }, z: 0, orientation: -8, scale: .96 };
  const elevation = beddingAccessoryElevation(pillow, [bed]);
  // The native triangle ray cast reaches first contact at approximately 707.7 mm.
  expect(elevation).toBeGreaterThan(706.7);
  expect(elevation).toBeLessThan(708.7);
  // The wider loft sits below the headboard edge when placed on the mattress.
  const mattressPillow = { ...pillow, position: { x: 930, y: 860 } };
  const alternate = { ...mattressPillow, supplierVariant: 'Full loft' };
  const lofted = beddingAccessoryElevation(alternate, [bed]);
  expect(lofted).toBeGreaterThan(580);
  expect(lofted).toBeLessThan(755);
  expect(lofted).not.toBe(beddingAccessoryElevation(mattressPillow, [bed]));
});

it('preserves the Cloud cushion rise beside a seat gap', () => {
  const sofa = { ...placeCatalogDecor(entry('studio-sofa-cloud'), room, point, 'cloud'),
    position: { x: 2105, y: 1070 }, orientation: 0, z: 0, scale: 1.04 };
  const height = sofaSurfaceHeight(sofa, 2460, 1490);
  // The native mesh measures 383.84 mm here. A coarse map smears the gap
  // across the cushion and puts the support at about 284 mm.
  expect(height).toBeGreaterThan(369);
  expect(height).toBeLessThan(399);
});

it('keeps the underside of the throw above the curved seat with a thin hem', () => {
  const sofa = placeCatalogDecor(entry('sofa-3seat'), room, point, 'sofa');
  const throwItem = placeCatalogDecor(entry('acc-throw'), { ...room, decor: [sofa] }, point, 'throw');
  const part = catalogFurnitureParts(throwItem)[0]!;
  const { positions } = drapedLinenMesh(part, [sofa])!;
  const lower = positions.length / 2;
  let closest = Infinity;
  for (let i = 0; i < lower; i += 3) {
    const [w,h,d] = part.size;
    const seat = sofaSurfaceHeight(sofa, part.center[0]+positions[i]!*w, part.center[2]+positions[i+2]!*d);
    if (seat === undefined) continue;
    const clearance = part.center[1]+positions[lower+i+1]!*h-seat;
    expect(clearance).toBeGreaterThanOrEqual(1.49);
    expect((positions[i+1]!-positions[lower+i+1]!)*h).toBeCloseTo(.014*h);
    closest = Math.min(closest, clearance);
  }
  expect(closest).toBeLessThan(4);
});

it('keeps both rug layers inside the requested size, dye and elevation', () => {
  const rug = { ...placeCatalogDecor(entry('rug-2x3'), room, point, 'rug'), z: 25, tint: '#8a7654' };
  const [binding, pile] = catalogFurnitureParts(rug);
  expect(binding!.finish).toBe('rug-binding');
  expect(pile!.finish).toBe('rug-pile');
  expect(catalogFurnitureParts({ ...rug, rugPile: 'heathered' })).toEqual([
    binding, { ...pile, finish: 'rug-heathered-pile' },
  ]);
  expect(catalogFurnitureParts({ ...rug, rugPile: 'chevron' })).toEqual([
    binding, { ...pile, finish: 'rug-chevron-weave' },
  ]);
  expect(catalogFurnitureParts({ ...rug, rugPile: 'scanned-wool' })).toEqual([
    binding, { ...pile, finish: 'rug-scanned-wool', sheen: .3 },
  ]);
  expect(catalogFurnitureParts({ ...rug, rugPile: 'diamond-wool', rugTextureScalePercent: 150 })).toEqual([
    binding, { ...pile, finish: 'rug-diamond-wool', sheen: .3, rugTextureScalePercent: 150 },
  ]);
  expect(binding!.size[0] - pile!.size[0]).toBe(28);
  expect(binding!.center[1] - binding!.size[1]/2).toBeCloseTo(25);
  expect(pile!.center[1] + pile!.size[1]/2).toBeCloseTo(35);
  expect(pile!.color).toBe(binding!.color);
  expect(pile!.color).toBe(rug.tint);
});

it('places saved fringe on both short edges at the floor without altering the rug layers', () => {
  const plain = placeCatalogDecor(entry('rug-2x3'), room, point, 'rug');
  const rug = { ...plain, orientation: 68, z: 30, scale: 1.3, rugFringeMm: 70, rugFringeColor: '#dec7a4' };
  const parts = catalogFurnitureParts(rug);
  expect(parts.slice(0, 2)).toEqual(catalogFurnitureParts({ ...rug, rugFringeMm: undefined }));
  for (const part of parts.slice(2)) {
    expect(part.size[0]).toBeCloseTo(2600);
    expect(part.size[2]).toBe(72);
    expect(part.color).toBe('#dec7a4');
    const mesh = part.mesh!;
    expect(mesh.indices.length).toBeGreaterThan(100);
    const height = mesh.positions.filter((_,i) => i%3===1).map(y => part.center[1] + y * part.size[1]);
    expect(Math.min(...height)).toBeGreaterThanOrEqual(30);
    expect(Math.min(...height)).toBeLessThan(30.6);
    expect(Math.max(...height)).toBeLessThan(30+part.size[1]);
  }
  expect(parts[2]!.yaw-parts[3]!.yaw).toBeCloseTo(Math.PI);
  const wide = catalogFurnitureParts({ ...rug, sizeFactors: { width: 2, height: 1, depth: 1 } });
  expect(wide[2]!.size[0]).toBeCloseTo(3900);
  expect(wide[2]!.yaw).toBeCloseTo(rug.orientation * Math.PI / 180 - Math.PI / 2);
  const round = placeCatalogDecor(entry('rug-round-150'), room, point, 'round-rug');
  expect(catalogFurnitureParts({ ...round, rugFringeMm: 70 })).toEqual(catalogFurnitureParts(round));
});

it('rests each book on the cover below and fills the saved height at every scale', () => {
  const item = entry('acc-books');
  const books = placeCatalogDecor(item, room, point, 'stack');
  for (const scale of [.58, .8, 1, 1.5]) {
    const parts = catalogFurnitureParts({ ...books, scale, z: 340, orientation: 12 });
    expect(parts).toHaveLength(9);
    let top = 340;
    for (const part of [...parts].sort((a, b) => a.center[1] - b.center[1])) {
      expect(part.center[1] - part.size[1] / 2).toBeCloseTo(top, 6);
      top = part.center[1] + part.size[1] / 2;
    }
    expect(top).toBeCloseTo(340 + item.defaultHeight * scale, 6);
  }
});
