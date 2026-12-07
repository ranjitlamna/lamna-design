import { buildWorktopFromModules, modulePlanPoint, refrigeratorWorktopConflicts } from '@lamna/parametric';
import type { DecorInstance, Module, Space } from '@lamna/types';
import { expect, it } from 'vitest';
import { useDesignStore } from './design.store';

const base: Module = { id: 'base', type: 'base', x: 0, y: 0, width: 600,
  depth: 580, height: 720, thick: 18, shelves: 0, drawers: 0, material: 'white' };
const fridge: DecorInstance = { id: 'fridge', catalogItemId: 'built-in:decor:app-fridge-2d',
  position: { x: 1100, y: 290 }, z: 0, orientation: 0, scale: 1 };

function kitchen(id: string, cabinet: Module, appliance: DecorInstance): Space {
  return { id, name: id, walls: [], modules: [cabinet], decor: [appliance], worktops: [
    { ...buildWorktopFromModules([cabinet], { overhang: 20, thickness: 40 })!, id: 'top', sourceModuleIds: [cabinet.id] },
  ] };
}

it.each([
  { room: kitchen('Straight kitchen', base, fridge), patch: { width: 950 }, allowed: { width: 650 } },
  { room: kitchen('Rotated galley', { ...base, x: 3200, y: 900, orientation: 90 },
    { ...fridge, position: { x: 2900, y: 2400 }, orientation: 90 }),
  patch: { y: 1900 }, allowed: { y: 1000 } },
])('blocks a linked worktop clash atomically in $room.name', ({ room, patch, allowed }) => {
  const island = kitchen('Tuned island holdout', base, { ...fridge, position: { x: 3000, y: 0 } });
  useDesignStore.getState().setState({ designName: 'QA', rooms: [room, island] }, { resetHistory: true });
  const before = useDesignStore.getState();
  expect(refrigeratorWorktopConflicts(room, room.decor![0]!)).toEqual([]);
  before.updateModule(room.id, 'base', patch);
  const attempted = useDesignStore.getState().state.rooms[0]!;
  expect(refrigeratorWorktopConflicts(attempted, attempted.decor![0]!)).toEqual([]);
  expect(useDesignStore.getState().state.rooms).toEqual(before.state.rooms);
  expect(useDesignStore.getState().revision).toBe(before.revision);

  before.updateModule(room.id, 'base', allowed);
  const [edited, untouched] = useDesignStore.getState().state.rooms;
  expect(edited!.modules[0]).toMatchObject(allowed);
  expect(edited!.worktops![0]!.polygon).not.toEqual(room.worktops![0]!.polygon);
  expect(refrigeratorWorktopConflicts(edited!, edited!.decor![0]!)).toEqual([]);
  expect(untouched).toEqual(before.state.rooms[1]);
});

it('rejects a wall and cabinet-group move without partially translating the room', () => {
  const room = kitchen('group', base, fridge);
  room.walls = [{ id: 'wall', start: { x: 0, y: -200 }, end: { x: 3000, y: -200 }, thickness: 100, height: 2600 }];
  useDesignStore.getState().setState({ designName: 'QA', rooms: [room] }, { resetHistory: true });
  const before = useDesignStore.getState();
  expect(before.translateWall(room.id, 'wall', 400, 0, [base.id])).toBe(false);
  expect(useDesignStore.getState().state).toEqual(before.state);
  expect(useDesignStore.getState().revision).toBe(before.revision);
  expect(before.translateWall(room.id, 'wall', 50, 0, [base.id])).toBe(true);
});

it.each([0, 90])('validates worktop visibility changes at %i degrees', orientation => {
  const cabinet = { ...base, x: 1000, y: 1000, orientation };
  const overlap = orientation === 0 ? { x: 1300, y: 1290 } : { x: 710, y: 1300 };
  const room = kitchen('Visibility test', cabinet, { ...fridge, position: overlap, orientation });
  room.modules = [];
  expect(refrigeratorWorktopConflicts(room, room.decor![0]!)).toEqual(['top']);
  room.worktops![0]!.hidden = true;
  room.columns = [{ id: 'column', x: 0, y: 0, width: 250, depth: 250, height: 2600, hidden: true }];
  const island = kitchen('Tuned island holdout', base, { ...fridge, position: { x: 3000, y: 0 } });
  useDesignStore.getState().setState({ designName: 'QA', rooms: [room, island] }, { resetHistory: true });
  const before = useDesignStore.getState();
  before.unhideAllPlanEntities();
  expect(useDesignStore.getState().state).toEqual(before.state);
  expect(useDesignStore.getState().revision).toBe(before.revision);
  before.isolatePlanSelection(room.id, [`worktop|top|${room.id}`]);
  expect(useDesignStore.getState().state).toEqual(before.state);
  expect(useDesignStore.getState().revision).toBe(before.revision);

  before.updateDecor(room.id, 'fridge', { position: { x: 3500, y: 3500 } });
  before.unhideAllPlanEntities();
  const [revealed, untouched] = useDesignStore.getState().state.rooms;
  expect(revealed!.worktops![0]!.hidden).toBeUndefined();
  expect(revealed!.columns![0]!.hidden).toBeUndefined();
  expect(refrigeratorWorktopConflicts(revealed!, revealed!.decor![0]!)).toEqual([]);
  expect(untouched).toEqual(before.state.rooms[1]);
});

it.each([0, 90])('guards automatic-top edits and preserves unrelated authored suppressors at %i degrees', orientation => {
  const cabinet = { ...base, x: 1000, y: 1000, orientation,
    ...(orientation === 90 && { countertopSpec: { material: 'Quartz', thickness: 40, edgeProfile: 'bullnose' as const } }) };
  const crossing = { ...fridge, position: modulePlanPoint(cabinet, 300, 290), orientation };
  const parked = { ...crossing, position: modulePlanPoint(cabinet, 1100, 290) };
  const room = { ...kitchen('Automatic top', cabinet, parked), worktops: [], decor: [] };
  useDesignStore.getState().setState({ designName: 'QA', rooms: [room] }, { resetHistory: true });
  const store = useDesignStore.getState();
  store.addDecor(room.id, crossing);
  expect(useDesignStore.getState().state.rooms).toEqual(store.state.rooms);
  store.addDecor(room.id, parked);
  const afterPlacement = useDesignStore.getState();
  store.updateDecor(room.id, parked.id, { position: crossing.position });
  store.updateModule(room.id, cabinet.id, { width: 950 });
  expect(useDesignStore.getState().state.rooms).toEqual(afterPlacement.state.rooms);
  expect(useDesignStore.getState().revision).toBe(afterPlacement.revision);
  store.updateModule(room.id, cabinet.id, { width: 650 });
  expect(useDesignStore.getState().state.rooms[0]!.modules[0]!.width).toBe(650);

  const legacy = { ...kitchen('Covered top', cabinet, { ...crossing, z: 800 }) };
  legacy.worktops![0]!.topZ = 780;
  legacy.worktops![0]!.outlineLocked = true;
  const other = { ...legacy.worktops![0]!, id: 'unrelated', sourceModuleIds: undefined,
    polygon: legacy.worktops![0]!.polygon.map(p => ({ x: p.x + 5000, y: p.y })) };
  legacy.worktops!.push(other);
  useDesignStore.getState().setState({ designName: 'QA', rooms: [legacy] }, { resetHistory: true });
  expect(refrigeratorWorktopConflicts(legacy, legacy.decor![0]!)).toEqual([]);
  const beforeReveal = useDesignStore.getState().state;
  store.removeWorktop(legacy.id, 'top');
  store.hidePlanSelection(legacy.id, [`worktop|top|${legacy.id}`]);
  store.updateWorktop(legacy.id, 'top', { hidden: true });
  expect(useDesignStore.getState().state).toEqual(beforeReveal);
  store.updateWorktop(legacy.id, other.id, { material: 'Marble' });
  expect(useDesignStore.getState().state.rooms[0]!.worktops![1]!.material).toBe('Marble');
});

it.each([0, 90])('does not drop a legacy worktop onto a fridge on cabinet deletion at %i degrees', orientation => {
  const cabinet = { ...base, x: 1000, y: 1000, height: 760, orientation };
  const parked = orientation === 0 ? { x: 1580, y: 1290 } : { x: 710, y: 1580 };
  const mini = { ...fridge, catalogItemId: 'built-in:decor:app-fridge-mini', position: parked, orientation };
  const room = kitchen('Legacy slab', cabinet, mini);
  room.worktops![0]!.topZ = cabinet.height;
  const island = kitchen('Island holdout', base, { ...fridge, position: { x: 3000, y: 0 } });
  expect(refrigeratorWorktopConflicts(room, mini)).toEqual([]);
  expect(refrigeratorWorktopConflicts({ ...room, modules: [] }, mini)).toEqual(['top']);

  useDesignStore.getState().setState({ designName: 'QA', rooms: [room, island] }, { resetHistory: true });
  useDesignStore.getState().selectModule(cabinet.id);
  const before = useDesignStore.getState();
  before.removeModule(room.id, cabinet.id);
  const blocked = useDesignStore.getState();
  expect(blocked.state).toEqual(before.state);
  expect(blocked.revision).toBe(before.revision);
  expect(blocked.selectedModuleId).toBe(cabinet.id);

  before.updateDecor(room.id, mini.id, { position: { x: 3500, y: 3500 } });
  before.removeModule(room.id, cabinet.id);
  const [edited, untouched] = useDesignStore.getState().state.rooms;
  expect(edited!.modules).toEqual([]);
  expect(edited!.worktops).toEqual(room.worktops);
  expect(untouched).toEqual(before.state.rooms[1]);
});
