import { describe, expect, it } from 'vitest';
import {
  buildApplianceSchedule,
  buildDoorSchedule,
  buildHardwareSchedule,
  buildSchedule,
  buildScheduleCsvContent,
  buildWindowSchedule,
  lightSchedule,
  unifiedBoqSchedule,
  unifiedBoqMaterials,
} from './schedules.js';
import type { Space } from '@lamna/types';
import { recordOpeningTypeNumbers } from './openingTypes.js';

const room: Space = {
  id: 'r1',
  name: 'Kitchen',
  walls: [],
  modules: [],
};

it('prints the cabinet core, thickness and physical copies even without a catalogue reference', () => {
  const cabinet = { id: 'm1', type: 'base' as const, x: 0, y: 0, width: 600, height: 720, depth: 560,
    thick: 18, shelves: 0, drawers: 0, material: 'Coastal Ash', stockCore: 'HDHMR' as const, orderQuantity: 2 };
  const rows = buildSchedule({ kind: 'finish', rooms: [{ ...room, modules: [cabinet,
    { ...cabinet, id: 'omit', excludedFromProduction: true }] }] });
  const specs = rows.map(row => Object.fromEntries(row.cells.map(cell => [cell.key, cell.value])));
  expect(specs.every(row => row.Assembly === 'Unit 01' && row['Board core'] === 'HDHMR')).toBe(true);
  expect(specs).toContainEqual(expect.objectContaining({ 'Thickness (mm)': 8, Pieces: 2, 'Catalogue code': 'Unspecified' }));
  expect(specs).toContainEqual(expect.objectContaining({ 'Thickness (mm)': 18, 'Panel finish': 'Coastal Ash' }));
});

it('prints the reserved project sheet only for matching stock and gauge', () => {
  const panel = { id: 'm1', type: 'base' as const, x: 0, y: 0, width: 600, height: 720, depth: 560,
    thick: 18, shelves: 0, drawers: 0, material: 'Ash', stockCore: 'BWR' as const, orderQuantity: 2 };
  const sheet = { projectId: 731, materialId: 402, catalogueName: 'Ash Select Jumbo', finish: 'Ash',
    core: 'BWR' as const, thick: 18, width: 1525, length: 3050, hasGrain: false };
  const req = { kind: 'board-stock' as const, rooms: [{ ...room, modules: [panel] }], stockSelections: [sheet] };
  const rows = buildSchedule(req);
  expect(rows.find(r => r.tag === '731 / 402')?.cells).toContainEqual({ key: 'Sheet W x L (mm)', value: '1525 x 3050' });
  expect(rows.find(r => r.tag === 'Unspecified')?.cells).toContainEqual({ key: 'Thickness (mm)', value: 8 });
  expect(buildScheduleCsvContent(req)).toContain('Ash Select Jumbo,Ash,BWR,18,1525 x 3050,No grain');
  expect(buildSchedule({ ...req, stockSelections: [] }).every(r => r.tag === 'Unspecified')).toBe(true);
});

it('reserves procurement types across scope, concurrent specification edits and restoration', () => {
  const door = (width: number) => ({ id: 'd', wallId: 'w', width, height: 2100, position: 0 });
  const home = recordOpeningTypeNumbers({ designName: 'Home', rooms: [
    { ...room, doors: [door(800)] }, { ...room, id: 'study', doors: [door(900)] },
  ] });
  const revise = (width: number) => recordOpeningTypeNumbers({ ...home,
    rooms: [{ ...home.rooms[1]!, doors: [door(900), { ...door(width), id: 'new' }] }] }, home);
  const left = revise(950);
  const right = revise(1000);
  const merged = recordOpeningTypeNumbers(right, left);
  expect(buildDoorSchedule(merged.rooms).map(row => row.tag)).toEqual(['D-02', 'D-04']);
  expect(Object.values(merged.openingTypeNumbers!).sort()).toEqual([1, 2, 3, 4]);
  const restored = recordOpeningTypeNumbers(home, merged);
  expect(buildDoorSchedule([restored.rooms[0]!])[0]!.tag).toBe('D-01');
  expect(recordOpeningTypeNumbers(restored)).toBe(restored);
});

it('cross-references the same procurement type on the set-out and grouped schedules of legacy rooms', () => {
  const wall = { id: 'w', thickness: 120, height: 2800, start: { x: 0, y: 0 }, end: { x: 5000, y: 0 } };
  const door = { id: 'd', wallId: wall.id, position: 500, width: 900, height: 2000 };
  const study = { ...room, id: 'study', walls: [wall], doors: [door] };
  const kitchen = { ...study, id: 'kitchen', doors: [{ ...door, width: 800 }] };
  const registered = recordOpeningTypeNumbers({ designName: 'Home', rooms: [study] }).rooms[0]!;
  const rooms = [kitchen, registered];
  const marks = buildSchedule({ kind: 'opening-setout', rooms }).map(row => row.cells.find(c => c.key === 'Type')?.value);
  expect(marks).toEqual(['D-02', 'D-01']);
  expect(marks).toEqual(buildDoorSchedule(rooms).map(row => row.tag));
});

it('keeps the project lighting mark and measures from the labelled wall datum in a filtered schedule', () => {
  const fixture = { id: 'pendant', kind: 'pendant' as const, x: 4225, y: 1575, z: 2410, on: false };
  const hall = { ...room, id: 'hall', lights: [{ ...fixture, id: 'hall-light' }] };
  const kitchen: Space = { ...room, walls: [{ id: 'south', drawingWallIndex: 2, thickness: 120,
    height: 2800, start: { x: 200, y: 500 }, end: { x: 2200, y: 500 } }],
    lights: [{ ...fixture, id: 'hidden', hidden: true }, fixture] };
  const rows = lightSchedule([kitchen], [hall, kitchen]);
  expect(rows.map(row => row.tag)).toEqual(['L-03']);
  expect(Object.fromEntries(rows[0]!.cells.map(cell => [cell.key, cell.value]))).toMatchObject({
    Datum: 'Wall C start', 'X mm': 4025, 'Y mm': 1075, 'Z mm': 2410,
  });
});

describe('buildDoorSchedule / buildWindowSchedule', () => {
  it('issues the selected worktop finish rotation and defaults legacy slabs to zero', () => {
    const slab = { id: 'slab', polygon: [{x:0,y:0},{x:900,y:0},{x:900,y:600}],
      topZ: 900, thickness: 30, overhang: 15, edgeProfile: 'square' as const, material: 'Quartz' };
    const rows = buildSchedule({kind: 'worktop', rooms: [{ ...room, worktops: [
      slab, { ...slab, id: 'veined', finishRotationDeg: 90, finishRepeat: { widthMm: 500, heightMm: 250 } },
      { ...slab, id: 'alternative', hidden: true },
    ] }]});
    expect(rows.map(row => row.cells.find(cell => cell.key === 'Finish rotation')?.value)).toEqual(['0° CW', '90° CW']);
    expect(rows.map(row => row.cells.find(cell => cell.key === 'Sample W x H (mm)')?.value)).toEqual(['', '500 x 250']);
  });
  it('groups identical doors and preserves a representative id', () => {
    const r: Space = {
      ...room,
      doors: [
        { id: 'd-a', wallId: 'w1', position: 0, width: 900, height: 2100, swingDirection: 'left' },
        { id: 'd-b', wallId: 'w1', position: 1000, width: 900, height: 2100, swingDirection: 'left' },
      ],
    };
    const rows = buildDoorSchedule([r]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.qty).toBe(2);
    expect(rows[0]!.sourceDoorId).toMatch(/d-/);
  });

  it('builds CSV with header row', () => {
    const r: Space = {
      ...room,
      doors: [{ id: 'd1', wallId: 'w1', position: 0, width: 800, height: 2000, swingDirection: 'right' }],
    };
    const csv = buildScheduleCsvContent({ kind: 'door', rooms: [r] });
    expect(csv.split('\n')[0]).toContain('Tag');
    expect(csv).toContain('D-01');
  });
});

describe('buildHardwareSchedule', () => {
  it('aggregates accessory refs and handle SKUs', () => {
    const r: Space = {
      ...room,
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 560,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'mdf-18',
          catalogAccessoryRefs: [{ catalogItemId: 'hinge-x', qty: 4, role: 'hinge' }],
        },
      ],
      moduleStyles: [{ moduleId: 'm1', doorStyle: 'shaker', handleSku: 'hdl-01' }],
    };
    const rows = buildHardwareSchedule([r]);
    const skus = new Set(rows.map((x: (typeof rows)[number]) => x.sku));
    expect(skus.has('hinge-x')).toBe(true);
    expect(skus.has('hdl-01')).toBe(true);
    expect(buildSchedule({ kind: 'hardware', rooms: [r] }).length).toBeGreaterThan(0);
    const first = { ...r.modules[0]!, orderQuantity: 2 };
    const second = { ...first, id: 'm2', orderQuantity: 3 };
    const revised = { ...r, modules: [second, first], drawingUnitNumbers: { m1: 7, m2: 4 } };
    const order = buildHardwareSchedule([revised]).find(line => line.sku === 'hinge-x');
    expect(order?.qty).toBe(20);
    const allocation = buildHardwareSchedule([revised], undefined, 'assembly').filter(line => line.sku === 'hinge-x');
    expect(allocation.map(line => [line.assembly, line.orderedUnits, line.qty])).toEqual([
      ['Unit 04', 3, 12], ['Unit 07', 2, 8],
    ]);
  });

  it('includes per-leaf shutter system SKU', () => {
    const r: Space = {
      ...room,
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 560,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'mdf-18',
        },
      ],
      moduleStyles: [
        {
          moduleId: 'm1',
          doorStyle: 'slab',
          leaves: [{ hingeSide: 'left', shutterSystemSku: 'SYS-HINGED' }],
        },
      ],
    };
    const rows = buildHardwareSchedule([r]);
    expect(rows.some((x) => x.sku === 'SYS-HINGED')).toBe(true);
  });
});

describe('buildApplianceSchedule', () => {
  it('preserves issued legacy furniture marks and groups sofas with furniture in the bill of quantities', () => {
    const sofa = { id: 'original', catalogItemId: 'built-in:decor:sofa-2seat', position: { x: 100, y: 200 }, orientation: 0, z: 0, scale: 1, drawingNumber: 5 };
    const revised = { ...room, decor: [sofa, { ...sofa, id: 'new', drawingPrefix: 'FF' as const, drawingNumber: 6 }] };
    expect(buildApplianceSchedule([revised]).map(r => r.tag)).toEqual(['AP-05', 'FF-06']);
    const furniture = unifiedBoqSchedule([revised]).filter(row => row.cells.some(cell => cell.key === 'Section' && cell.value === 'Furniture'));
    expect(furniture.map(row => row.tag)).toEqual(['AP-05', 'FF-06']);
  });
  it('lists decor instances', () => {
    const r: Space = {
      ...room,
      decor: [
        {
          id: 'dec1',
          catalogItemId: 'oven-1',
          position: { x: 100, y: 200 },
          orientation: 0,
          z: 0,
          scale: 1,
        },
      ],
    };
    const rows = buildApplianceSchedule([r]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.catalogItemId).toBe('oven-1');
    expect(rows[0]!.decorId).toBe('dec1');
  });

  it('locates a countertop appliance from the wall datum and preserves its project tag in a filtered room', () => {
    const hob = { id: 'hob', catalogItemId: 'built-in:decor:app-hob-3', position: { x: 900, y: 350 }, orientation: 90, z: 872, scale: 1 };
    const prior = { ...room, id: 'prior', decor: [{ ...hob, id: 'first' }] };
    const kitchen = { ...room, walls: [{ ...room.walls[0]!, start: { x: 250, y: -100 } }], decor: [hob] };
    const [row] = buildApplianceSchedule([kitchen], [prior, kitchen]);
    expect(row).toMatchObject({ tag: 'AP-02', dx: 650, dy: 450, zMm: 872, datumName: 'Wall A start', cutoutNote: 'Check supplier cutout template' });
  });
});

describe('buildWindowSchedule', () => {
  it('groups visible openings by effective trim and preserves explicit zero projection', () => {
    const window = { id: 'old', wallId: 'w1', position: 200, width: 1000, height: 1100 };
    const rows = buildWindowSchedule([{ ...room, windows: [
      window,
      { ...window, id: 'same', sillHeight: 900, headerHeight: 80, sillProjection: 40, frameThickness: 50 },
      { ...window, id: 'flush', sillProjection: 0 },
      { ...window, id: 'hidden', hidden: true },
    ] }]);
    expect(rows.map(r => [r.qty, r.sillMm, r.sillProjectionMm])).toEqual([[2, 900, 40], [1, 900, 0]]);
  });

  it('returns typed rows for windows', () => {
    const r: Space = {
      ...room,
      windows: [
        {
          id: 'win1',
          wallId: 'w1',
          position: 200,
          width: 1200,
          height: 1200,
          sillHeight: 900,
        },
      ],
    };
    const rows = buildWindowSchedule([r]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.widthMm).toBe(1200);
  });
});

describe('unifiedBoqSchedule (K6)', () => {
  it('merges panel + hardware + appliance sections', () => {
    const r: Space = {
      ...room,
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'White Laminate',
          catalogAccessoryRefs: [{ catalogItemId: 'hinge-x', qty: 2, role: 'hinge' }],
        },
      ],
      decor: [
        {
          id: 'dec1',
          catalogItemId: 'oven-1',
          position: { x: 100, y: 200 },
          orientation: 0,
          z: 0,
          scale: 1,
        },
      ],
    };
    const rows = unifiedBoqSchedule([r]);
    const sections = rows.map((row) => row.cells.find((c) => c.key === 'Section')?.value);
    expect(sections).toContain('Panel');
    expect(sections).toContain('Hardware');
    expect(sections).toContain('Appliance');
    expect(sections).toContain('Material');
    const [headers, ...csv] = buildScheduleCsvContent({ kind:'unified-boq', rooms:[r] }).split('\n').map(line => line.split(','));
    expect(csv.find(line => line[headers!.indexOf('Section')] === 'Hardware')?.[headers!.indexOf('SKU')]).toBe('hinge-x');
    expect(csv.every(line => line.length === headers!.length)).toBe(true);
    const mats = unifiedBoqMaterials([r]);
    expect(mats.length).toBeGreaterThan(0);
    expect(mats[0]!.areaM2).toBeGreaterThan(0);
    expect(mats[0]!.sheets).toBeGreaterThan(0);
  });
});
