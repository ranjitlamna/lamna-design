import { expect, it } from 'vitest';
import { DecorInstanceSchema, FurnitureModelUrlSchema, type CatalogItem, type Space } from '@lamna/types';
import { diningChairOrientation, placeCatalogDecor } from './decorPlacement.js';
import { DECOR_SEED } from './decorCatalog.js';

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
