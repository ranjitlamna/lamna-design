import { describe, expect, it } from 'vitest';
import type { DesignState } from '@lamna/types';
import { designToIfc } from '../../packages/parametric/src/ifcExport';
import { importIfc } from '../../packages/parametric/src/ifcImport';
import { openIfc } from './oracles/ifc';

const room: DesignState = {
  designName: 'IFC round trip',
  rooms: [
    {
      id: 'hall',
      name: 'Hall',
      walls: [
        { id: 'w-n', start: { x: 0, y: 0 }, end: { x: 3600, y: 0 }, thickness: 150, height: 2700 },
        { id: 'w-e', start: { x: 3600, y: 0 }, end: { x: 3600, y: 3000 }, thickness: 150, height: 2700 },
      ],
      modules: [],
    },
  ],
};

describe('IFC export and import', () => {
  it('retains a resized corner notch, yaw and origin in independent IFC geometry and parametric import', async () => {
    const cabinet = { id: 'corner', type: 'corner' as const, catalogItemId: 'pack:kcorn-base-L-900x720x900-L',
      width: 1050, depth: 900, height: 720, x: 4125, y: 75, orientation: 90, thick: 18, shelves: 1, drawers: 0, material: 'BWR' };
    const step = designToIfc({ ...room, rooms: [{ ...room.rooms[0]!, modules:[cabinet] }] });
    const model = await openIfc(step);
    try {
      const mesh = model.mesh(model.idsOfType('IFCFURNISHINGELEMENT')[0]!)!;
      expect(mesh.volume).toBeCloseTo(0.572112, 6);
      expect(mesh.min[0]).toBeCloseTo(3.225, 5);
      expect(mesh.max[1]).toBeCloseTo(1.125, 5);
    } finally { model.close(); }
    const imported = importIfc(step);
    expect(imported.unmapped.filter(e => e.type === 'IFCFURNISHINGELEMENT')).toEqual([]);
    expect(imported.modules[0]).toMatchObject({ catalogItemId: cabinet.catalogItemId, width:1050, depth:900, height:720, orientation:90 });
    expect(imported.modules[0]!.x).toBeCloseTo(4125,4);
    expect(imported.modules[0]!.y).toBeCloseTo(75,4);
  });

  it('opens in web-ifc and the STEP reader recovers the same walls', async () => {
    const step = designToIfc(room);
    const model = await openIfc(step);
    try {
      expect(model.idsOfType('IFCWALLSTANDARDCASE')).toHaveLength(2);
    } finally {
      model.close();
    }
    const imported = importIfc(step);
    const ends = imported.walls
      .map((wall) => ({
        start: { x: Math.round(wall.start.x), y: Math.round(wall.start.y) },
        end: { x: Math.round(wall.end.x), y: Math.round(wall.end.y) },
      }))
      .sort((a, b) => a.start.x - b.start.x || a.start.y - b.start.y);
    expect(ends).toEqual([
      { start: { x: 0, y: 0 }, end: { x: 3600, y: 0 } },
      { start: { x: 3600, y: 0 }, end: { x: 3600, y: 3000 } },
    ]);
  });
});

it('keeps a window in its host wall at the authored opening height and sill', async () => {
  const input: DesignState = { ...room, rooms: [{ ...room.rooms[0]!, windows: [
    { id: 'east-window', wallId: 'w-e', position: 620, width: 1160, height: 1000, sillHeight: 930 }
  ] }] };
  const step = designToIfc(input), model = await openIfc(step);
  try {
    const window = model.mesh(model.idsOfType('IFCWINDOW')[0]!)!;
    const wall = model.mesh(model.idsOfType('IFCWALLSTANDARDCASE')[1]!)!;
    expect(window.min.map(v => Math.round(v * 1000) || 0)).toEqual([3525,620,930]);
    expect(window.max.map(v => Math.round(v * 1000) || 0)).toEqual([3675,1780,1930]);
    expect(wall.min.map(v => Math.round(v * 1000) || 0)).toEqual([3525,0,0]);
    expect(wall.max.map(v => Math.round(v * 1000) || 0)).toEqual([3675,3000,2700]);
  } finally { model.close(); }
  expect(importIfc(step).windows[0]).toMatchObject({ position: 620, width: 1160, height: 1000, sillHeight: 930 });
});

it('places the rotated cabinet on the correct floor and recovers its footprint and dimensions', async () => {
  const cabinet = { id: 'wardrobe', type: 'base' as const, x: 1100, y: 200, width: 1150, depth: 600, height: 2100,
    thick: 18, shelves: 0, drawers: 0, material: 'Walnut Veneer', orientation: 90, mountBottomMm: 12 };
  const state: DesignState = { designName: 'Upper floor', rooms: [], floors: [
    { id: 'f1', name: 'Upper', elevation: 3000, height: 2700, rooms: [{ ...room.rooms[0]!, modules: [cabinet] }] }
  ] };
  const step = designToIfc(state);
  const model = await openIfc(step);
  try {
    const [id] = model.idsOfType('IFCFURNISHINGELEMENT');
    const mesh = model.mesh(id!)!;
    expect(mesh.min.map(v => Math.round(v * 1000) || 0)).toEqual([500, 200, 3012]);
    expect(mesh.max.map(v => Math.round(v * 1000) || 0)).toEqual([1100, 1350, 5112]);
  } finally { model.close(); }
  expect(importIfc(step).modules[0]).toMatchObject({ x: 1100, y: 200, width: 1150, depth: 600, height: 2100, orientation: 90 });
});
