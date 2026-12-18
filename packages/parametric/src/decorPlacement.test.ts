import { expect, it } from 'vitest';
import { DecorInstanceSchema, FurnitureModelUrlSchema, type CatalogItem, type Space } from '@lamna/types';
import { cabinetShelfSupports, diningChairOrientation, insetBasinWorktopOpening, placeCatalogDecor, rugSupportElevation, surfaceAccessoryElevation } from './decorPlacement.js';
import { DECOR_SEED } from './decorCatalog.js';

it('rests furniture on the rotated rug pile only when it supports the full footprint', () => {
  const rug = { id: 'rug', catalogItemId: 'built-in:decor:rug-1x2', position: { x: 1000, y: 1000 },
    orientation: 90, z: 4, scale: 1, sizeFactors: { width: 1, height: 1.5, depth: 1 } };
  const table = { id: 'table', catalogItemId: 'built-in:decor:table-coffee-rect', position: rug.position,
    orientation: 0, z: 0, scale: 1 };
  const room: Space = { id: 'room', name: 'Living', walls: [], modules: [], decor: [rug, table] };
  expect(rugSupportElevation(room, table)).toBeCloseTo(19);
  expect(rugSupportElevation({ ...room, decor: [{ ...rug, rugPile: 'chevron' }] }, table)).toBeCloseTo(19);
  expect(rugSupportElevation(room, { ...table, orientation: 90 })).toBeUndefined();
  expect(rugSupportElevation(room, { ...table, position: { x: 1405, y: 1000 } })).toBeUndefined();
  expect(rugSupportElevation({ ...room, decor: [] }, table)).toBeUndefined();
  const round = { ...rug, catalogItemId: 'built-in:decor:rug-round-150' };
  expect(rugSupportElevation({ ...room, decor: [round] }, table)).toBeCloseTo(19);
  expect(rugSupportElevation({ ...room, decor: [round] }, { ...table, position: { x: 1080, y: 1000 } })).toBeUndefined();
});

it('uses the Cloud sofa plinth to check rug support beneath the upholstered overhang', () => {
  const rug = { id: 'rug', catalogItemId: 'built-in:decor:rug-240x340', position: { x: 2030, y: 1880 },
    orientation: 90, z: 0, scale: 1, rugPile: 'diamond-wool' as const };
  const sofa = { id: 'sofa', catalogItemId: 'built-in:decor:studio-sofa-cloud',
    position: { x: 2105, y: 1070 }, orientation: 0, z: 0, scale: 1.04 };
  const room: Space = { id: 'room', name: 'Living', walls: [], modules: [], decor: [rug, sofa] };
  for (const supplierVariant of [undefined, 'Scanned oatmeal linen', 'Scanned brown leather']) {
    expect(rugSupportElevation(room, { ...sofa, supplierVariant })).toBeCloseTo(10);
  }
  expect(rugSupportElevation(room, { ...sofa, position: { x: 2105, y: 930 } })).toBeUndefined();
  expect(rugSupportElevation(room, { ...sofa, catalogModel: {
    name: 'Imported replacement sofa', decorKind: 'sofa', defaultWidth: 2390, defaultDepth: 1070,
    defaultHeight: 770, modelUrl: '/other.glb',
  } })).toBeUndefined();

  // Rotate the entire support arrangement and keep the relative overhang.
  const rotate = ({ x, y }: { x: number; y: number }) => ({ x: y, y: -x });
  const turnedRug = { ...rug, position: rotate(rug.position), orientation: 180 };
  const turnedSofa = { ...sofa, position: rotate(sofa.position), orientation: 90 };
  expect(rugSupportElevation({ ...room, decor: [turnedRug, turnedSofa] }, turnedSofa)).toBeCloseTo(10);
});

it('fits one opening to the bundled basin and rejects overlapping or ambiguous slabs', () => {
  const top = {
    id: 'stone', polygon: [{x: 0, y: 0}, {x: 1000, y: 0}, {x: 1000, y: 800}, {x: 0, y: 800}],
    topZ: 900, thickness: 35, overhang: 0, material: 'White Marble', edgeProfile: 'eased' as const,
  };
  const room: Space = { id: 'room', name: 'Room', walls: [], modules: [], worktops: [top] };
  const item = { id: 'basin', catalogItemId: 'built-in:decor:acc-inset-sink',
    position: { x: 500, y: 400 }, z: 900, orientation: 90, scale: 1,
    sizeFactors: { width: 1.25, height: 1, depth: .75 } };
  const result = insetBasinWorktopOpening(room, item)!;
  expect(result.worktopId).toBe(top.id);
  expect(result.cutouts[0]).toHaveLength(72);
  expect(Math.max(...result.cutouts[0]!.map(p => p.x))).toBeCloseTo(671);
  expect(Math.max(...result.cutouts[0]!.map(p => p.y))).toBeCloseTo(685);
  expect(insetBasinWorktopOpening(room, { ...item, position: { x: 100, y: 400 } })).toBeUndefined();
  expect(insetBasinWorktopOpening({ ...room, worktops: [top, { ...top, id: 'upper' }] }, item)).toBeUndefined();
  expect(insetBasinWorktopOpening({ ...room, worktops: [{ ...top, cutouts: result.cutouts }] }, item)).toBeUndefined();
  const otherOpening = [{ x: 40, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 60 }, { x: 40, y: 60 }];
  const withExistingOpening = { ...room, worktops: [{ ...top, cutouts: [otherOpening] }] };
  expect(insetBasinWorktopOpening(withExistingOpening, item)?.cutouts).toEqual([otherOpening, result.cutouts[0]]);
});

it('rests an accessory on the actual top panel of a rotated cabinet without a worktop', () => {
  const room: Space = { id: 'bedroom', name: 'Bedroom', walls: [], modules: [{
    id: 'nightstand', type: 'base', x: 1000, y: 500, orientation: 90,
    width: 520, height: 450, depth: 430, thick: 18, shelves: 1, drawers: 2, material: 'Natural Oak',
  }] };
  const item = { id: 'vase', catalogItemId: 'built-in:decor:studio-ceramic-vase-02',
    position: { x: 800, y: 760 }, z: 560, orientation: 0, scale: 1 };
  expect(surfaceAccessoryElevation(room, item)).toBe(450);
  expect(surfaceAccessoryElevation(room, { ...item, position: { x: 1020, y: 760 } })).toBeUndefined();
});

it('places accessories within a rotated and scaled oval tabletop only', () => {
  const room: Space = { id: 'living', name: 'Living', walls: [], modules: [], decor: [] };
  const table = placeCatalogDecor(DECOR_SEED.find(item => item.id === 'built-in:decor:studio-coffee-table-round-01')!,
    room, { x: 2000, y: 2000 }, 'table');
  table.orientation = 90;
  table.sizeFactors = { width: 1, depth: .67, height: .69 };
  room.decor = [table];
  const vase = DECOR_SEED.find(item => item.id === 'built-in:decor:studio-ceramic-vase-02')!;

  expect(placeCatalogDecor(vase, room, { x: 2200, y: 1580 }, 'inside').z).toBeCloseTo(338.79);
  expect(placeCatalogDecor(vase, room, { x: 2300, y: 1580 }, 'outside-flat-top').z).toBe(0);
  expect(placeCatalogDecor(vase, room, { x: 2320, y: 1520 }, 'outside').z).toBe(0);
});

it('only offers cabinet bases and shelves that contain the footprint and leave clearance above', () => {
  const room: Space = { id: 'display', name: 'Display', walls: [], modules: [{
    id: 'cabinet', type: 'wall', x: 1000, y: 500, orientation: 90, mountBottomMm: 1000,
    width: 600, height: 900, depth: 400, thick: 18, shelves: 2, drawers: 0, material: 'Natural Oak',
  }] };
  const item = { id: 'vase', catalogItemId: 'built-in:decor:studio-ceramic-vase-02',
    position: { x: 800, y: 800 }, z: 0, orientation: 0, scale: .5 };
  const supports = cabinetShelfSupports(room, item);
  expect(supports.map(shelf => shelf.id)).toEqual(['cabinet-bottom', 'cabinet-shelf-1', 'cabinet-shelf-2']);
  expect(supports[0]!.z).toBe(1018);
  expect(cabinetShelfSupports(room, { ...item, position: { x: 965, y: 800 } })).toEqual([]);
  expect(cabinetShelfSupports(room, { ...item, sizeFactors: { width: 1, depth: 1, height: 5 } })).toEqual([]);
  const angled = { ...room, modules: [{ ...room.modules[0]!, orientation: 45 }] };
  const longProp = {
    ...item, scale: 1, position: { x: 1000 + 100 * Math.SQRT1_2, y: 500 + 500 * Math.SQRT1_2 },
    catalogModel: { name: 'Long tray', decorKind: 'art' as const, defaultWidth: 430, defaultDepth: 90, defaultHeight: 40 },
  };
  expect(cabinetShelfSupports(angled, { ...longProp, orientation: -45 })).toHaveLength(3);
  expect(cabinetShelfSupports(angled, { ...longProp, orientation: 45 })).toEqual([]);
});

it('uses independently added shelves and partitions for accessory support and clearance', () => {
  const room: Space = {
    id: 'display', name: 'Display', walls: [], modules: [{
      id: 'cabinet', type: 'wall', x: 1000, y: 500, orientation: 90, mountBottomMm: 1000,
      width: 600, height: 900, depth: 400, thick: 18, shelves: 0, drawers: 0, material: 'Natural Oak',
    }],
    wardrobeInternals: [
      { id: 'glass', moduleId: 'cabinet', kind: 'shelf', anchor: 'left', u: 0, v: 280, width: 564,
        height: 10, boardThicknessMm: 10, boardDepthMm: 300, clearGlassShelf: true },
      { id: 'partition', moduleId: 'cabinet', kind: 'horizontal-partition', anchor: 'left',
        u: 0, v: 475, width: 564, height: 18 },
    ],
  };
  const item = { id: 'vase', catalogItemId: 'built-in:decor:studio-ceramic-vase-02',
    position: { x: 800, y: 800 }, z: 1308, orientation: 0, scale: .5 };
  const fit = cabinetShelfSupports(room, item);
  expect(fit.map(({ id, z }) => [id, z])).toEqual([
    ['cabinet-bottom', 1018], ['glass', 1308], ['partition', 1511],
  ]);
  const tall = { ...item, sizeFactors: { width: 1, depth: 1, height: 2.5 } };
  expect(cabinetShelfSupports(room, tall).map(shelf => shelf.id)).not.toContain('glass');
  const blocked: Space = { ...room, wardrobeInternals: [...room.wardrobeInternals!, {
    id: 'divider', moduleId: 'cabinet', kind: 'vertical-divider', anchor: 'left',
    u: 273, v: 0, width: 18, height: 864,
  }] };
  expect(cabinetShelfSupports(blocked, item)).toEqual([]);
});
it.each(['/uploads/', '/uploads/imports/', '/api/v1/catalog/personal-models/'])(
  'persists a catalogue model under %s with nullable fields returned by the catalogue', prefix => {
  const modelUrl = prefix + '37653f07-ee02-4ec1-891d-889790ce0b0f.glb';
  const row = { id:'cabinet-model', name:'Console', decorKind:'art', category:null, skuCode:null,
    supplierVariants:null, modelUrl, defaultWidth:1200, defaultHeight:760, defaultDepth:420 } as unknown as CatalogItem;
  const placed = placeCatalogDecor(row, {id:'studio',name:'Studio',modules:[],walls:[]}, {x:800,y:500}, 'console');
  expect(DecorInstanceSchema.parse(placed).catalogModel).toEqual({
    name:'Console', decorKind:'art', modelUrl, defaultWidth:1200, defaultHeight:760, defaultDepth:420,
  });
});

it('only accepts converter URLs for a single UUID GLB filename in imports', () => {
  const file = '37653f07-ee02-4ec1-891d-889790ce0b0f.glb';
  for (const url of [`/uploads/imports/../${file}`, `/uploads/imports/nested/${file}`,
    `/uploads/imports/${file}?other=1`, `/uploads/imports/%2e%2e%2f${file}`, '/uploads/imports/chair.glb']) {
    expect(FurnitureModelUrlSchema.safeParse(url).success, url).toBe(false);
  }
});

const shower = DECOR_SEED.find(item=>item.id==='built-in:decor:bath-shower-column')!;
it('faces a newly placed dining chair inward along the side of a nearby table', () => {
  const chair = DECOR_SEED.find(item => item.id === 'built-in:decor:chair-dining')!;
  const table = { id: 'table', catalogItemId: 'built-in:decor:dining-6', position: { x: 2000, y: 2000 },
    z: 0, scale: 1, orientation: 0 };
  const room: Space = { id: 'dining', name: 'Dining', modules: [], walls: [], decor: [table] };
  const point = { x: 1790, y: 2690 };
  expect(placeCatalogDecor(chair, room, point, 'chair')).toMatchObject({ position: point, orientation: 180 });
  const rotated = { ...room, decor: [{ ...table, orientation: 90 }] };
  expect(placeCatalogDecor(chair, rotated, { x: 2690, y: 1790 }, 'chair').orientation).toBe(270);
  expect(placeCatalogDecor(chair, room, { x: 2000, y: 3900 }, 'chair').orientation).toBe(0);
  const ambiguous = { ...room, decor: [table, { ...table, id: 'second' }] };
  expect(placeCatalogDecor(chair, ambiguous, point, 'chair').orientation).toBe(0);
  const savedChair = { ...placeCatalogDecor(chair, room, point, 'chair'), orientation: 45 };
  expect(diningChairOrientation(room, savedChair)).toBe(180);
  expect(savedChair.orientation).toBe(45);
  expect(diningChairOrientation(room, { ...savedChair, position: { x: 2000, y: 1310 } })).toBe(0);
  expect(diningChairOrientation(room, { ...savedChair, z: 500 })).toBeUndefined();
  expect(diningChairOrientation(ambiguous, savedChair)).toBeUndefined();
  expect(diningChairOrientation(room, { ...savedChair, catalogItemId: 'custom-chair' })).toBeUndefined();
});

const corners = [{x:0,y:0},{x:2400,y:0},{x:2400,y:3000},{x:0,y:3000}];
const bathroom: Space = {id:'bath',name:'Bathroom',modules:[],walls:corners.map((start,i)=>({
  id:'wall-'+i,start,end:corners[(i+1)%4]!,height:2650,thickness:150,
}))};

it('mounts the rain column flush and inward on two different walls without double-counting its height', () => {
  const a=placeCatalogDecor(shower,bathroom,{x:650,y:320},'column-a');
  expect(a.position).toEqual({x:650,y:286});
  expect(a.orientation).toBeCloseTo(0);
  expect(a.z).toBe(0);
  const b=placeCatalogDecor(shower,bathroom,{x:2310,y:1400},'column-b');
  expect(b.position).toEqual({x:2114,y:1400});
  expect(b.orientation).toBe(-90);
  expect(b.z).toBe(0);
  const quick=placeCatalogDecor(shower,bathroom,{x:1200,y:1500},'quick');
  expect(quick.position.x).not.toBe(1200);
});

it('does not mount a rain column in a window or on a wall shorter than the fixture', () => {
  const room: Space = {...bathroom, walls:bathroom.walls.map(w=>w.id==='wall-1'?{...w,height:1800}:w),
    windows:[{id:'window',wallId:'wall-0',position:900,width:600,height:800,sillHeight:900}]};
  expect(placeCatalogDecor(shower,room,{x:1220,y:150},'column').position.y).not.toBe(286);
  expect(placeCatalogDecor(shower,room,{x:2290,y:1400},'column').position.x).not.toBe(2114);
});
