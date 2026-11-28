import { describe, expect, it } from 'vitest';
import type { DesignState } from '@lamna/types';
import { DesignStateSchema, SheetViewportSchema } from '@lamna/types';
import { recordDrawingReferences, recordLightReferences, recordRoomOpeningNumbers } from './drawingRegister.js';
import {
  buildLayoutBenchmarkSheets,
  buildWorkingDrawingSheets,
  summarizeWorkingDrawingSheets,
} from './workingDrawingSheets.js';

it('reserves room opening marks across demolition, conflicting allocations, and restoration', () => {
  const opening = (id: string) => ({ id, wallId: 'wall', position: 400, width: 800, height: 2000 });
  const original = recordRoomOpeningNumbers({ id: 'k', name: 'Kitchen', walls: [], modules: [],
    doors: [opening('entry'), opening('study')], windows: [opening('glass')] });
  const left = recordRoomOpeningNumbers({ ...original, doors: [opening('study'), opening('balcony')] });
  const right = recordRoomOpeningNumbers({ ...original, doors: [opening('terrace'), opening('study')] });
  const merged = recordRoomOpeningNumbers({ ...right, doors: [...right.doors!, opening('balcony')] }, left);
  expect(merged.drawingDoorNumbers).toEqual({ entry: 1, study: 2, balcony: 3, terrace: 4 });
  expect(merged.drawingWindowNumbers).toEqual({ glass: 1 });
  expect(recordRoomOpeningNumbers(original, merged).drawingDoorNumbers).toEqual(merged.drawingDoorNumbers);
  expect(recordRoomOpeningNumbers(merged)).toBe(merged);
});

it('reserves lighting marks across room removal, stale competing allocations and revision restoration', () => {
  const light = (id: string) => ({ id, kind: 'pendant' as const, x: 0, y: 0, z: 2410 });
  const room = (id: string, lights: ReturnType<typeof light>[]) => ({ id, name: id, walls: [], modules: [], lights });
  const old = { designName: 'Home', rooms: [room('hall', [light('a')]), room('kitchen', [light('b')])] };
  const first = recordLightReferences(old);
  const left = recordLightReferences({ ...first, rooms: [room('kitchen', [light('b'), light('c')])] }, first);
  const right = recordLightReferences({ ...first, rooms: [room('kitchen', [light('b'), light('d')])] }, first);
  expect(left.rooms[0]!.lights!.map(f => f.drawingNumber)).toEqual([2, 3]);
  const merged = recordLightReferences({ ...right, rooms: [room('kitchen', [light('b'), light('d'), light('c')])] }, left);
  expect(merged.rooms[0]!.lights!.map(f => f.drawingNumber)).toEqual([2, 4, 3]);
  const restored = recordLightReferences(old, merged);
  expect(restored.rooms.map(r => r.lights![0]!.drawingNumber)).toEqual([1, 2]);
  expect(Object.values(restored.drawingLightNumbers!).sort()).toEqual([1, 2, 3, 4]);
  expect(recordLightReferences(restored)).toBe(restored);
});

/** Mirrors `e2e/fixtures/walkthrough-design.ts` for stable golden tests. */
const WALKTHROUGH_FIXTURE: DesignState = {
  designName: 'Walkthrough Smoke',
  rooms: [
    {
      id: 'room-kitchen',
      name: 'Kitchen',
      category: 'kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 120 },
        { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 120 },
      ],
      modules: [
        {
          id: 'mod-1',
          type: 'base',
          x: 400,
          y: 400,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
        },
        {
          id: 'mod-2',
          type: 'base',
          x: 1100,
          y: 400,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
        },
      ],
    },
    {
      id: 'room-2',
      name: 'Room 2',
      category: 'other',
      walls: [
        { id: 'w5', start: { x: 4000, y: 0 }, end: { x: 7000, y: 0 }, height: 2700, thickness: 120 },
        { id: 'w6', start: { x: 7000, y: 0 }, end: { x: 7000, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w7', start: { x: 7000, y: 3000 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 120 },
      ],
      modules: [],
    },
  ],
};

const GEN_OPTS = {
  designName: 'Walkthrough Smoke',
  paper: 'A3' as const,
  orientation: 'landscape' as const,
  planScale: 50,
  fixedDate: '2026-06-12',
  clientName: 'Benchmark Client',
  drawnBy: 'Lamna QA',
  projectCode: 'WT-2026-06',
};

describe('buildWorkingDrawingSheets', () => {
  it('retains legacy cabinet and sheet numbers across deletion, reorder, a new unit and restoration', () => {
    const legacy = structuredClone(WALKTHROUGH_FIXTURE);
    const initial = buildWorkingDrawingSheets(legacy, GEN_OPTS);
    // Old sheets stored the room and module IDs in the viewport and the number only in the title.
    legacy.sheets = initial.map(({ drawingSourceKey: _oldKey, ...s }) => ({
      ...s, viewports: s.viewports.map(({ drawingUnitNumber: _oldNumber, ...v }) => v),
    }));
    const cabinet = (sheets: typeof initial, id: string) => sheets.find(s => s.viewports[0]?.moduleId === id)!;
    const registered = recordDrawingReferences(legacy);
    const room = registered.rooms[0]!;
    const original = room.modules[0]!;
    room.modules = [room.modules[1]!, { ...original, id: 'replacement' }];
    const second = buildWorkingDrawingSheets(registered, GEN_OPTS);
    expect(cabinet(second, 'mod-2').titleBlock?.sheetNumber).toBe(cabinet(initial, 'mod-2').titleBlock?.sheetNumber);
    expect(cabinet(second, 'mod-2').name).toContain('Unit 02');
    expect(cabinet(second, 'replacement').name).toContain('Unit 03');
    expect(initial.map(s => s.titleBlock?.sheetNumber)).not.toContain(cabinet(second, 'replacement').titleBlock?.sheetNumber);
    const revised = recordDrawingReferences(registered, second);
    const restored = recordDrawingReferences(structuredClone(WALKTHROUGH_FIXTURE), [], revised);
    restored.rooms[0]!.modules.unshift({ ...original, id: 'later' });
    const third = buildWorkingDrawingSheets(restored, GEN_OPTS);
    expect(cabinet(third, 'later').name).toContain('Unit 04');
    expect(cabinet(third, 'mod-1').titleBlock?.sheetNumber).toBe(cabinet(initial, 'mod-1').titleBlock?.sheetNumber);
  });
  it('saves a home-scale pack and indexes every assembly across continuation pages', () => {
    const state = structuredClone(WALKTHROUGH_FIXTURE);
    const room = state.rooms[0]!;
    const template = room.modules[0]!;
    room.modules = Array.from({ length: 64 }, (_, index) => ({ ...template, id: 'cabinet-' + index }));
    const sheets = buildWorkingDrawingSheets(state, GEN_OPTS);
    const assemblies = sheets.flatMap(s => s.viewports.filter(v => v.kind === 'assembly'));
    expect(new Set(assemblies.map(v => v.moduleId)).size).toBe(64);
    expect(assemblies.every(v => v.scale === 10)).toBe(true);
    const indices = sheets.filter(s => s.sheetKind === 'index');
    expect(indices.length).toBeGreaterThan(1);
    expect(indices.flatMap(s => s.indexRows).length).toBe(sheets.length);
    expect(DesignStateSchema.safeParse({ ...state, sheets }).success).toBe(true);
  });

  it('prepends cover + index and keeps stable titles for walkthrough fixture', () => {
    const sheets = buildWorkingDrawingSheets(WALKTHROUGH_FIXTURE, GEN_OPTS);
    const summary = summarizeWorkingDrawingSheets(sheets);

    expect(summary.names[0]).toBe('Cover');
    expect(summary.names[1]).toBe('Sheet index');
    expect(summary.names[2]).toBe('Plan — Kitchen');
    expect(summary.names[3]).toBe('Plan — Room 2');
    expect(summary.names).toContain('Elevation — Kitchen — Wall A');
    expect(summary.names).not.toContain('Section — Room 2');
    expect(summary.names).toContain('Section — Kitchen');
    expect(summary.names).not.toContain('Schedule — light');
    expect(summary.names).toContain('Exception register');
    expect(summary.names.filter((n) => n.startsWith('Elevation — Kitchen'))).toHaveLength(4);
    expect(sheets.find((s) => s.name === 'Elevation — Kitchen — Wall A')?.viewports).toHaveLength(1);
    expect(summary.sheetNumbers[0]).toBe('B1-F1-G001');
    expect(summary.sheetNumbers[1]).toBe('B1-F1-G002');
    expect(summary.sheetNumbers[2]).toBe('B1-F1-A001');
    expect(sheets[0]?.sheetKind).toBe('cover');
    expect(sheets[1]?.sheetKind).toBe('index');
    expect(sheets[1]?.indexRows?.length).toBe(summary.count);
    expect(sheets[0]?.titleBlock?.clientName).toBe('Benchmark Client');
    expect(sheets[0]?.titleBlock?.projectCode).toBe('WT-2026-06');
  });

  it('drops the other room when the active workscope is the kitchen', () => {
    const sheets = buildWorkingDrawingSheets(
      {
        ...WALKTHROUGH_FIXTURE,
        workscopes: [{ id: 'ws-k', name: 'Kitchen', roomIds: ['room-kitchen'] }],
        activeWorkscopeId: 'ws-k',
      },
      GEN_OPTS
    );
    const names = summarizeWorkingDrawingSheets(sheets).names;
    expect(names).toContain('Plan — Kitchen');
    expect(names).not.toContain('Plan — Room 2');
    expect(names.some((n) => n.includes('Room 2'))).toBe(false);
    expect(names.filter((n) => n.startsWith('Elevation — Kitchen'))).toHaveLength(4);
  });
});

describe('buildLayoutBenchmarkSheets', () => {
  it('builds one plan, one sheet per wall, and a module schedule', () => {
    const sheets = buildLayoutBenchmarkSheets(WALKTHROUGH_FIXTURE, GEN_OPTS);
    const summary = summarizeWorkingDrawingSheets(sheets);

    expect(summary.count).toBe(6);
    expect(summary.names[0]).toBe('Plan — Kitchen');
    expect(summary.names.slice(1, 5)).toEqual([
      'Elevation — Kitchen — Wall A',
      'Elevation — Kitchen — Wall B',
      'Elevation — Kitchen — Wall C',
      'Elevation — Kitchen — Wall D',
    ]);
    expect(summary.names[5]).toBe('Schedule — module');
    expect(sheets[1]?.viewports).toHaveLength(1);
    expect(sheets[5]?.viewports[0]?.scheduleKind).toBe('module');
  });
});

describe('issued title block', () => {
  it('qualifies each elevation and section against its usable paper area', () => {
    const room = WALKTHROUGH_FIXTURE.rooms[0]!;
    const gallery = {
      ...room,
      walls: room.walls.map(wall => ({
        ...wall, start: { ...wall.start, x: wall.start.x * 4.5 }, end: { ...wall.end, x: wall.end.x * 4.5 },
      })),
      sectionPlanes: [{ id: 'long-cut', viewDirection: 'left' as const, start: { x: 0, y: 1500 }, end: { x: 18000, y: 1500 } }],
    };
    const sheets = buildWorkingDrawingSheets({ ...WALKTHROUGH_FIXTURE, rooms: [gallery] },
      { ...GEN_OPTS, paper: 'A3', orientation: 'landscape', planScale: 50 });
    const scale = (kind: string, wallId?: string) => sheets.find(s =>
      s.viewports[0]?.kind === kind && s.viewports[0].wallId === wallId)?.titleBlock?.scale;
    expect(scale('plan')).toBe('1:50');
    expect(scale('elevation', 'w1')).toBe('NTS');
    expect(scale('elevation', 'w2')).toBe('1:50');
    expect(scale('section')).toBe('NTS');
  });
  it('drops the placeholder client and project code', () => {
    const sheets = buildWorkingDrawingSheets(WALKTHROUGH_FIXTURE, {
      ...GEN_OPTS,
      clientName: 'Client name',
      projectCode: 'PROJ-001',
    });
    expect(sheets[0]?.titleBlock?.clientName).toBeUndefined();
    expect(sheets[0]?.titleBlock?.projectCode).toBeUndefined();
  });
});

describe('SheetViewport scheduleKind (F4)', () => {
  it('persists unified-boq on viewport Zod', () => {
    const vp = SheetViewportSchema.parse({
      id: 'vp-boq',
      kind: 'schedule',
      position: { x: 10, y: 10 },
      width: 200,
      height: 150,
      scheduleKind: 'unified-boq',
    });
    expect(vp.scheduleKind).toBe('unified-boq');
    const state = DesignStateSchema.parse({
      designName: 'f4',
      rooms: [],
      sheets: [
        {
          id: 'sh-1',
          name: 'BOQ',
          viewports: [vp],
        },
      ],
    });
    expect(state.sheets?.[0]?.viewports[0]?.scheduleKind).toBe('unified-boq');
  });
});
