import { describe, expect, it } from 'vitest';
import type { DesignState, Module } from '@lamna/types';
import { generateCutlistFromState } from './engine.js';
import { firstDrawingGeometryIssue } from './layoutConflicts.js';
import { buildWorktopFromModules } from './worktop.js';
import { expandCutlistQtyForFactory, filterStateByWorkscope, modulesInWorkscope, resolveWorkscopeRooms } from './workscope.js';
import { buildDoorSchedule, unifiedBoqSchedule } from './schedules.js';

function cab(id: string, x: number): Module {
  return {
    id,
    type: 'base',
    x,
    y: 0,
    width: 600,
    height: 720,
    depth: 580,
    thick: 18,
    shelves: 0,
    drawers: 0,
    material: 'White Laminate',
  };
}

function threeRoomState(): DesignState {
  return {
    designName: '3-room',
    rooms: [
      { id: 'kitchen', name: 'Kitchen', walls: [], modules: [cab('k1', 0)] },
      { id: 'mbr', name: 'MBR', walls: [], modules: [cab('m1', 0)] },
      { id: 'lr', name: 'Living', walls: [], modules: [cab('l1', 0)] },
    ],
    workscopes: [
      { id: 'ws-k', name: 'Kitchen', roomIds: ['kitchen'] },
      { id: 'ws-m', name: 'MBR', roomIds: ['mbr'] },
      { id: 'ws-all', name: 'All', all: true },
    ],
    activeWorkscopeId: 'ws-k',
  };
}

describe('workscopes + orderQuantity (A5)', () => {
  it('keeps cabinet alternatives editable and requires an explicit decision for a shared worktop', () => {
    const state = threeRoomState();
    const room = state.rooms[0]!;
    const option = { ...cab('option', 600), excludedFromProduction: true };
    room.modules.push(option);
    const slab = buildWorktopFromModules(room.modules)!;
    room.worktops = [{ ...slab, id: 'shared', sourceModuleIds: ['k1', 'option'] },
      { ...slab, id: 'option-only', sourceModuleIds: ['option'] }];
    const ordered = resolveWorkscopeRooms(state);
    expect(ordered[0]!.modules.map(m => m.id)).toEqual(['k1']);
    expect(ordered[0]!.worktops?.map(t => t.id)).toEqual(['shared']);
    expect(firstDrawingGeometryIssue(ordered)).toContain('support outside the order');
    expect(room.modules).toHaveLength(2);
    expect(room.worktops).toHaveLength(2);
  });
  it('Kitchen-only cutlist from a 3-room design; row identity stable vs all-rooms', () => {
    const state = threeRoomState();
    const kitchen = generateCutlistFromState(state);
    const all = generateCutlistFromState({ ...state, activeWorkscopeId: 'ws-all' });
    expect(modulesInWorkscope(state, state.workscopes![0]!).map((m) => m.id)).toEqual(['k1']);
    expect(kitchen.every((r) => all.some((a) => a.panel === r.panel && a.width === r.width && a.length === r.length))).toBe(
      true
    );
    const kLeft = kitchen.find((r) => r.panel === 'Left Panel');
    const aLeft = all.find((r) => r.panel === 'Left Panel');
    expect(kLeft?.copies).toBe(1);
    expect(aLeft?.copies).toBe(3);
    expect(filterStateByWorkscope(state, state.workscopes![0]!).rooms).toHaveLength(1);
  });

  it('1 module × qty 4 → one cutlist row with qty 4; factory expand uses copies=4', () => {
    const state: DesignState = {
      designName: 'qty',
      rooms: [{ id: 'kitchen', name: 'Kitchen', walls: [], modules: [{ ...cab('k1', 0), orderQuantity: 4 }] }],
    };
    const rows = generateCutlistFromState(state);
    const left = rows.find((r) => r.panel === 'Left Panel');
    expect(left?.qty).toBe(4);
    expect(left?.copies).toBe(1);
    const factory = expandCutlistQtyForFactory(rows);
    const fLeft = factory.find((r) => r.panel === 'Left Panel');
    expect(fLeft?.copies).toBe(4);
    expect(expandCutlistQtyForFactory(factory)).toEqual(factory);
    expect(factory.filter((r) => r.panel === 'Left Panel')).toHaveLength(1);
  });
});

describe('resolveWorkscopeRooms (E6)', () => {
  it('Kitchen scope hides bedroom door schedule', () => {
    const state: DesignState = {
      designName: 'scope-doors',
      rooms: [
        {
          id: 'kitchen',
          name: 'Kitchen',
          walls: [],
          modules: [],
          doors: [
            {
              id: 'dk',
              wallId: 'w1',
              position: 200,
              width: 800,
              height: 2100,
              swingDirection: 'left',
            },
          ],
        },
        {
          id: 'bedroom',
          name: 'Bedroom',
          walls: [],
          modules: [],
          doors: [
            {
              id: 'db',
              wallId: 'w2',
              position: 200,
              width: 900,
              height: 2100,
              swingDirection: 'right',
            },
          ],
        },
      ],
      workscopes: [{ id: 'ws-k', name: 'Kitchen', roomIds: ['kitchen'] }],
      activeWorkscopeId: 'ws-k',
    };
    const rooms = resolveWorkscopeRooms(state);
    expect(rooms.map((r) => r.id)).toEqual(['kitchen']);
    const doors = buildDoorSchedule(rooms);
    expect(doors.every((d) => d.sourceRoomId === 'kitchen')).toBe(true);
    expect(doors.some((d) => d.sourceDoorId === 'db')).toBe(false);
    const boq = unifiedBoqSchedule(rooms);
    expect(boq.every((row) => !String(row.cells.find((c) => c.key === 'Panel')?.value ?? '').toLowerCase().includes('bedroom'))).toBe(
      true
    );
  });
});
