import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CutlistRow } from '@lamna/types';

const nest = vi.fn();
const save = vi.fn();
const listOffcuts = vi.fn();
const registerOffcuts = vi.fn();

vi.mock('./lamnaplus-cutlist.service.js', () => ({
  runOptimizerNest: (...args: unknown[]) => nest(...args),
  createProjectLayoutRun: (...args: unknown[]) => save(...args),
  listNestOffcuts: (...args: unknown[]) => listOffcuts(...args),
  registerLayoutRunOffcuts: (...args: unknown[]) => registerOffcuts(...args),
}));

import { orchestrateProjectLayoutRun } from './lp-production-orchestration.service.js';

const row = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Left Panel',
  copies: 1,
  qty: 3,
  thick: 18,
  width: 580,
  length: 720,
  material: 'BWR Ply',
  grain: 'length',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
  ...over,
});

describe('orchestrateProjectLayoutRun (A5 nest qty + offcuts)', () => {
  beforeEach(() => {
    nest.mockReset();
    save.mockReset();
    listOffcuts.mockReset();
    registerOffcuts.mockReset();
    nest.mockResolvedValue({
      algorithm: 'guillotine-strip@1',
      boards: [
        {
          material: 'BWR Ply',
          thick: 18,
          width: 1220,
          length: 2440,
          kerf: 4,
          utilization: 0.4,
          placed: [
            {
              id: 'p1',
              panel: 'Left Panel',
              x: 7,
              y: 7,
              w: 564,
              h: 724,
            },
          ],
          cuts: [
            {
              cutNumber: 1,
              stage: 2,
              axis: 'x',
              positionMm: 571,
              lengthMm: 724,
              releasesPanelIds: ['p1'],
            },
          ],
        },
      ],
      summary: { placedRectCount: 0, sheetCount: 1, overallUtilization: 0.4 },
      unplaced: [],
    });
    save.mockResolvedValue({ id: 77 });
    listOffcuts.mockResolvedValue([
      {
        material: 'BWR Ply',
        thick: 18,
        width: 400,
        length: 800,
        isOffcut: true,
        offcutId: '9',
        barcode: 'OC-1',
      },
      {
        material: 'HDHMR',
        thick: 18,
        width: 300,
        length: 300,
        isOffcut: true,
        offcutId: '10',
      },
    ]);
    registerOffcuts.mockResolvedValue(undefined);
  });

  it('expands qty into copies and passes matching offcutBoards', async () => {
    const result = await orchestrateProjectLayoutRun('tok', 42, [row()]);
    expect(result).toEqual({
      layoutRunId: 77,
      algorithm: 'guillotine-strip@1',
      boardCount: 1,
      machine: 'beam-saw',
      efficiencyPercentage: 40,
    });
    expect(nest).toHaveBeenCalledTimes(1);
    const nestArgs = nest.mock.calls[0]?.[1] as {
      rows: CutlistRow[];
      offcutBoards?: { offcutId?: string }[];
    };
    expect(nestArgs.rows[0]?.copies).toBe(3);
    expect(nestArgs.offcutBoards).toEqual([
      {
        material: 'BWR Ply',
        thick: 18,
        width: 400,
        length: 800,
        isOffcut: true,
        offcutId: '9',
        barcode: 'OC-1',
      },
    ]);
    expect(save.mock.calls[0]?.[1]).toMatchObject({ totalParts: 3, boards: expect.any(Array) });
    const saved = save.mock.calls[0]?.[1] as {
      boards: Array<{
        metadataJson: { guillotineCuts: unknown[] };
        placements: Array<{ posX: number; posY: number; finalCutWidth: number; finalCutLength: number }>;
      }>;
    };
    expect(saved.boards[0]?.metadataJson.guillotineCuts).toHaveLength(1);
    expect(saved.boards[0]?.placements[0]).toMatchObject({
      posX: 7,
      posY: 7,
      finalCutWidth: 724,
      finalCutLength: 564,
    });
    expect(registerOffcuts).toHaveBeenCalledWith('tok', 77);
  });

  it('nests on stock boards when offcut list fails', async () => {
    listOffcuts.mockRejectedValue(new Error('Plus down'));
    await orchestrateProjectLayoutRun('tok', 42, [row({ qty: 1 })]);
    const nestArgs = nest.mock.calls[0]?.[1] as { offcutBoards?: unknown };
    expect(nestArgs.offcutBoards).toBeUndefined();
    expect(save).toHaveBeenCalled();
  });
});
