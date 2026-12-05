import { panelsOf, renderSweepMesh } from '@lamna/parametric';
import type { Module, SweepSolid, Wall } from '@lamna/types';
import { expect, it } from 'vitest';
import { projectStateToScene } from './blender-renderer.js';

const wall: Wall = { id: 'wall', start: { x: 400, y: 900 }, end: { x: 2400, y: 900 }, thickness: 100, height: 2600 };
const bound: SweepSolid = { id: 'cornice', profileId: 'ogee', profileSizeMm: 60,
  path: [{ x: .25, y: 0 }, { x: .75, y: 0 }], offsetY: 70, bindTo: { kind: 'wall', wallId: 'wall', edge: 'top' } };
const lathe: SweepSolid = { id: 'turned', profileId: 'custom', mode: 'lathe', latheSegments: 12,
  customProfile: [{ u: 0, v: 0 }, { u: 50, v: 0 }, { u: 35, v: 100 }, { u: 0, v: 100 }],
  path: [{ x: 0, y: 0 }, { x: 1, y: 0 }], latheCenter: { x: 200, y: 300 }, elevation: 900, offsetX: 10, rotationDeg: 90 };

function exportRoom(walls: Wall[], sweepSolids: SweepSolid[]) {
  return projectStateToScene(JSON.stringify({ rooms: [{ id: 'r', walls, modules: [], sweepSolids }] })).rooms[0]!;
}

it('exports the editor mesh for wall-bound trim and moves it with the wall', () => {
  const expected = renderSweepMesh(bound, { walls: [wall], modules: [] });
  const [mesh] = exportRoom([wall], [bound, { ...bound, id: 'hidden', hidden: true }]).sweeps!;
  expect(mesh).toEqual({ id: 'cornice', color: '#c4a574', roughness: .75, ...expected });
  const taller = { ...wall, height: 2800 };
  const [updated] = exportRoom([taller], [bound]).sweeps!;
  expect(updated!.positions).toEqual(mesh!.positions.map((v, i) => i % 3 === 1 ? v + 200 : v));
  expect(exportRoom([], [{ ...bound, hidden: true }]).sweeps).toBeUndefined();
});

it('exports transformed lathe vertices, UVs, and triangle winding intact', () => {
  const [mesh] = exportRoom([], [lathe]).sweeps!;
  expect(mesh!.positions[0]).toBeCloseTo(300);
  expect(mesh!.positions[1]).toBe(900);
  expect(mesh!.positions[2]).toBeCloseTo(-210);
  expect(mesh!.uvs.length * 3).toBe(mesh!.positions.length * 2);
  expect(mesh!.normals.length).toBe(mesh!.positions.length);
  expect(mesh!.indices).toEqual(renderSweepMesh(lathe, { walls: [], modules: [] })!.indices);
});

it('places trim against the rendered shutter of a rotated base with an authored toe kick', () => {
  const mod: Module = { id: 'base', type: 'base', x: 1400, y: 600, orientation: 90,
    width: 600, height: 720, depth: 580, thick: 18, drawers: 0, shelves: 0, material: 'white' };
  const style = { moduleId: mod.id, toeKick: { enabled: true, height: 150 } };
  const panel = panelsOf(mod, undefined, { style }).find(s => s.role === 'shutter')!;
  const trim: SweepSolid = { id: 'trim', profileId: 'custom',
    customProfile: [{ u: 0, v: 0 }, { u: -12, v: 0 }, { u: 0, v: 12 }],
    path: [{ x: .25, y: .75 }, { x: .75, y: .75 }],
    bindTo: { kind: 'panel', moduleId: mod.id, panelId: panel.id, face: 'front' } };
  const [room] = projectStateToScene(JSON.stringify({ rooms: [{ id: 'room', walls: [], modules: [mod],
    moduleStyles: [style], sweepSolids: [trim] }] })).rooms;
  const shutter = room!.modules.find(b => b.cabinetFront)!;
  const [x, y, z] = room!.sweeps![0]!.positions;
  expect(x).toBeCloseTo(shutter.x + shutter.width / 2 - shutter.depth / 2);
  expect(y).toBeCloseTo(shutter.y! + shutter.height / 4);
  expect(z).toBeCloseTo(shutter.z + shutter.depth / 2 - shutter.width / 4);
});

it('exports saved nominal finishes without moving profiles or reinterpreting unknown names', () => {
  const { id, color, roughness, ...geometry } = exportRoom([], [lathe]).sweeps![0]!;
  expect({ id, color, roughness }).toEqual({ id: lathe.id, color: '#c4a574', roughness: .75 });
  const finishes = ['White Laminate', 'Black Laminate', 'Stainless Steel', 'Unknown vendor code'];
  const meshes = exportRoom([], finishes.map(materialId => ({ ...lathe, materialId }))).sweeps!;
  expect(meshes).toEqual([
    { id, ...geometry, color: '#f5f5f4', roughness: .52, metalness: 0 },
    { id, ...geometry, color: '#28282a', roughness: .52, metalness: 0 },
    { id, ...geometry, color: '#a1a4a6', roughness: .32, metalness: .8 },
    { id, ...geometry, color, roughness },
  ]);
});
