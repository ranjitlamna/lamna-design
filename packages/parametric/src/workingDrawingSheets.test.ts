import { describe, expect, it } from 'vitest';
import type { DesignState } from '@lamna/types';
import { DesignStateSchema, SheetViewportSchema } from '@lamna/types';
import {
  buildLayoutBenchmarkSheets,
  buildWorkingDrawingSheets,
  summarizeWorkingDrawingSheets,
} from './workingDrawingSheets.js';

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
  it('prepends cover + index and keeps stable titles for walkthrough fixture', () => {
    const sheets = buildWorkingDrawingSheets(WALKTHROUGH_FIXTURE, GEN_OPTS);
    const summary = summarizeWorkingDrawingSheets(sheets);

    expect(summary.count).toBe(17);
    expect(summary.names[0]).toBe('Cover');
    expect(summary.names[1]).toBe('Sheet index');
    expect(summary.names[2]).toBe('Plan — Kitchen');
    expect(summary.names[3]).toBe('Plan — Room 2');
    expect(summary.sheetNumbers[0]).toBe('B1-F1-G001');
    expect(summary.sheetNumbers[1]).toBe('B1-F1-G002');
    expect(summary.sheetNumbers[2]).toBe('B1-F1-A001');
    expect(sheets[0]?.sheetKind).toBe('cover');
    expect(sheets[1]?.sheetKind).toBe('index');
    expect(sheets[1]?.indexRows?.length).toBe(17);
  });
});

describe('buildLayoutBenchmarkSheets', () => {
  it('builds plan + 4 elevations + module schedule for kitchen', () => {
    const sheets = buildLayoutBenchmarkSheets(WALKTHROUGH_FIXTURE, GEN_OPTS);
    const summary = summarizeWorkingDrawingSheets(sheets);

    expect(summary.count).toBe(3);
    expect(summary.names).toEqual([
      'Plan — Kitchen',
      'Elev — Kitchen (1–4)',
      'Schedule — module',
    ]);
    expect(sheets[1]?.viewports).toHaveLength(4);
    expect(sheets[2]?.viewports[0]?.scheduleKind).toBe('module');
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
