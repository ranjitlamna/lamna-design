import { expect, it } from 'vitest';
import { DecorInstanceSchema, type Module, type Space } from '@lamna/types';
import { DECOR_SEED } from './decorCatalog.js';
import { placeCatalogDecor, refitCurtainToWindow } from './decorPlacement.js';
import { catalogFurnitureParts } from './furniture.js';
import { bedLinenMesh } from './bedLinen.js';
import { beddingAccessoryElevation, drapedLinenMesh, sofaSurfaceHeight } from './drapedLinen.js';

const entry = (slug: string) => DECOR_SEED.find(x => x.id === 'built-in:decor:' + slug)!;
const room = { walls: [{ height: 2800 }], modules: [], decor: [], falseCeiling: { enabled: true, dropMm: 120 } } as unknown as Space;
const point = { x: 4200, y: 2300 };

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
  ['lt-pendant-small', 1], ['lt-pendant-large', 1], ['lt-pendant-bell', 1],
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

it.each(['lt-pendant-large', 'lt-chandelier-linear'])('keeps the optical sources of %s when clear glass is chosen', slug => {
  const placed = placeCatalogDecor(entry(slug), room, point, 'light');
  const lamp = { on: true, lumens: 1000, kelvin: 3000 };
  const clear = DecorInstanceSchema.parse({ ...placed, lamp: { ...lamp, globeFinish: 'clear' } });
  const original = catalogFurnitureParts({ ...placed, lamp }).filter(part => part.lightBulb);
  const candidate = catalogFurnitureParts(clear);
  const optics = candidate.filter(part => part.lightBulb);
  expect(optics.map(({ center, size, lightBulb }) => ({ center, size, lightBulb })))
    .toEqual(original.map(({ center, size, lightBulb }) => ({ center, size, lightBulb })));
  expect(optics.every(part => part.finish === 'pendant-clear-globe' && !part.emission)).toBe(true);
  expect(candidate.filter(part => part.finish === 'pendant-inner-lamp' && part.emission)).toHaveLength(optics.length);
  const capsule = (scale: number) => catalogFurnitureParts({ ...clear, scale })
    .find(part => part.finish === 'pendant-inner-lamp')!.emission!;
  expect(capsule(2)).toBeCloseTo(capsule(1) / 4);
  expect(catalogFurnitureParts({ ...clear, lamp: { ...clear.lamp!, on: false } })
    .some(part => part.emission || part.lightBulb)).toBe(false);
  const etched = DecorInstanceSchema.parse({ ...clear, lamp: { ...clear.lamp, globeFinish: 'etched' } });
  expect(catalogFurnitureParts(etched)).toEqual(candidate.map(part => part.finish === 'pendant-clear-globe'
    ? { ...part, finish: 'pendant-etched-globe' } : part));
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

it('seats a bundled cushion on the bedding during catalog placement', () => {
  const bed = { ...placeCatalogDecor(entry('bed-queen'), room, point, 'bed'), orientation: 38 };
  const furnished = { ...room, decor: [bed] };
  const cushion = placeCatalogDecor(entry('studio-channel-lumbar'), furnished, point, 'cushion');
  expect(cushion.z).toBeGreaterThan(660);
  expect(cushion.z).toBeLessThan(736);
  expect(beddingAccessoryElevation({ ...cushion, z: 1600 }, [bed])).toBe(cushion.z);
  expect(beddingAccessoryElevation({ ...cushion, position: { x: 10, y: 10 } }, [bed])).toBeUndefined();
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
  expect(binding!.size[0] - pile!.size[0]).toBe(28);
  expect(binding!.center[1] - binding!.size[1]/2).toBeCloseTo(25);
  expect(pile!.center[1] + pile!.size[1]/2).toBeCloseTo(35);
  expect(pile!.color).toBe(binding!.color);
  expect(pile!.color).toBe(rug.tint);
});
