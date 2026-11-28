import { nestPanelsGuillotine } from '@lamna/parametric';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CutlistRow } from '@lamna/types';

const nest = vi.fn();
const listRuns = vi.fn();
const save = vi.fn();
const listOffcuts = vi.fn();
const listMaterials = vi.fn();
const registerOffcuts = vi.fn();
const reserveOffcuts = vi.fn();
const releaseOffcuts = vi.fn();
const commitOffcuts = vi.fn();
const listReserved = vi.fn();
const deleteLayout = vi.fn();

vi.mock('./lamnaplus-cutlist.service.js', () => ({
  listProjectLayoutRuns: (...args: unknown[]) => listRuns(...args),
  listMaterialsForProject: (...args: unknown[]) => listMaterials(...args),
  runOptimizerNest: (...args: unknown[]) => nest(...args),
  createProjectLayoutRun: (...args: unknown[]) => save(...args),
  listNestOffcuts: (...args: unknown[]) => listOffcuts(...args),
  registerLayoutRunOffcuts: (...args: unknown[]) => registerOffcuts(...args),
  reserveNestOffcuts: (...args: unknown[]) => reserveOffcuts(...args),
  releaseNestOffcutReservations: (...args: unknown[]) => releaseOffcuts(...args),
  commitReservedOffcuts: (...args: unknown[]) => commitOffcuts(...args),
  listReservedOffcutIds: (...args: unknown[]) => listReserved(...args),
  deleteProjectLayoutRun: (...args: unknown[]) => deleteLayout(...args),
}));

import { orchestrateProjectLayoutRun, placedCutSize } from './lp-production-orchestration.service.js';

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
  it('recovers verified legacy cuts without sending issue blanks or kerf to the saw', () => {
    const source = row({ width: 560, length: 720, f: 'ABS-WHITE*2*22' });
    const placement = { panelId: 'side', panel: 'Side', x: 0, y: 0, w: 723.2, h: 561.2 };
    expect(placedCutSize(placement, source, 3.2)).toEqual({ width: 558, length: 720 });
    expect(() => placedCutSize({ ...placement, width: 562, length: 720 }, source, 3.2)).toThrow('Regenerate');
  });
  beforeEach(() => {
    listMaterials.mockReset().mockResolvedValue([{ id: 8, name: 'BWR Ply', thickness: 18, boardSize: '1500X3000' }]);
    nest.mockReset();
    listRuns.mockReset().mockResolvedValue([]);
    save.mockReset();
    listOffcuts.mockReset();
    registerOffcuts.mockReset();
    reserveOffcuts.mockReset().mockResolvedValue({ reserved: [], unavailable: [] });
    releaseOffcuts.mockReset().mockResolvedValue(undefined);
    commitOffcuts.mockReset().mockImplementation(async (_token: string, ids: string[]) => ({ used: ids, mismatched: [] }));
    listReserved.mockReset().mockResolvedValue([]);
    deleteLayout.mockReset().mockResolvedValue(undefined);
    nest.mockImplementation(async (_token, args) => nestPanelsGuillotine(args.rows, args.boards, {
      machine: args.machine,
      offcutBoards: args.offcutBoards,
    }));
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

  it('nests exact finish variants on separate project sheets and excludes remnants without finish identity', async () => {
    listMaterials.mockResolvedValue([
      { id: 8, name: 'Brown Oak SD BWR', laminateMasterId: 147, thickness: 18, boardSize: '1500X3000', hasGrain: false },
      { id: 9, name: 'Brown Oak LM BWR', laminateMasterId: 148, thickness: 18, boardSize: '1220X2440', hasGrain: false },
    ]);
    const remnant = { material: 'Brown Oak SD BWR', width: 250, length: 250, thick: 18, isOffcut: true, grainDirection: 'none', materialId: 8 };
    listOffcuts.mockResolvedValue([
      { ...remnant, offcutId: 'match', laminateMasterId: 147 },
      { ...remnant, offcutId: 'other', laminateMasterId: 148 },
      { ...remnant, offcutId: 'legacy' },
    ]);
    await orchestrateProjectLayoutRun('tok', 42, [
      row({ finishCatalogue: { manufacturer: 'Stylam', code: '7404 SD', laminateMasterId: 147 } }),
      row({ finishCatalogue: { manufacturer: 'Stylam', code: '7404 LM', laminateMasterId: 148 } }),
    ]);
    expect(nest).toHaveBeenCalledTimes(2);
    expect(nest.mock.calls.map(([, request]) => request.boards[0].width)).toEqual([1500, 1220]);
    expect(nest.mock.calls[0]?.[1].offcutBoards.map((board: {offcutId: string}) => board.offcutId)).toEqual(['match']);
    expect(nest.mock.calls[1]?.[1].offcutBoards).toBeUndefined();
    const boards = save.mock.calls[0]?.[1].boards;
    expect(boards.map((board: { materialName: string; metadataJson: { materialId: number } }) =>
      [board.materialName, board.metadataJson.materialId])).toEqual([
      ['Brown Oak SD BWR', 8], ['Brown Oak LM BWR', 9],
    ]);
  });

  it('keeps boards with different laminate faces separate on the same plywood core', async () => {
    const merino = { id: 14540, name: 'Merino 14540 SF' };
    const alimo = { id: 8080, name: 'AliMo 8080 SF' };
    const fineTouch = { id: 701, name: 'Fine Touch 701 SF' };
    const white = { id: 1102, name: 'Inner Off White 1102 SF' };
    const variants = [
      { outer: merino, inner: alimo },
      { outer: fineTouch, inner: alimo },
      { outer: merino, inner: white },
    ];
    listMaterials.mockResolvedValue(variants.map(({ outer, inner }, index) => ({
      id: 20 + index, name: outer.name + ' / ' + inner.name + ' BWP', woodType: 'BWP',
      laminateMasterId: outer.id, innerLaminateMasterId: inner.id,
      thickness: 18, boardSize: '1220X2440', hasGrain: false,
    })));
    await orchestrateProjectLayoutRun('tok', 42, variants.map(faces => row({
      material: 'BWP plywood', stockCore: 'BWP', panelMaterials: { core: 'BWP plywood', ...faces },
    })));

    expect(nest).toHaveBeenCalledTimes(3);
    const payload = save.mock.calls[0]?.[1];
    expect(payload.boards.map((board: { materialName: string; metadataJson: { materialId: number } }) =>
      [board.materialName, board.metadataJson.materialId])).toEqual([
      ['Merino 14540 SF / AliMo 8080 SF BWP', 20],
      ['Fine Touch 701 SF / AliMo 8080 SF BWP', 21],
      ['Merino 14540 SF / Inner Off White 1102 SF BWP', 22],
    ]);
  });

  it('expands qty into copies and passes matching offcutBoards', async () => {
    const result = await orchestrateProjectLayoutRun('tok', 42, [row()]);
    expect(result).toMatchObject({
      layoutRunId: 77,
      algorithm: 'maxrects-guillotine@1',
      boardCount: 1,
      machine: 'beam-saw',
      efficiencyPercentage: expect.any(Number),
    });
    expect(nest).toHaveBeenCalledTimes(1);
    const nestArgs = nest.mock.calls[0]?.[1] as {
      rows: CutlistRow[];
      offcutBoards?: { offcutId?: string }[];
    };
    expect(nestArgs.rows[0]?.copies).toBe(3);
    expect(nest.mock.calls[0]?.[1].boards[0]).toMatchObject({ width: 1500, length: 3000 });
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
    expect(saved.boards[0]?.metadataJson.guillotineCuts).toEqual(expect.arrayContaining([expect.objectContaining({ stage: 2 })]));
    expect(saved.boards[0]?.placements[0]).toMatchObject({
      posX: 7,
      posY: 7,
      finalCutWidth: 580,
      finalCutLength: 720,
      roughCutWidth: 580,
      roughCutLength: 720,
    });
    expect(registerOffcuts).not.toHaveBeenCalled();
    expect(reserveOffcuts).not.toHaveBeenCalled();
  });

  it('drops an offcut with no id or a status other than available', async () => {
    listOffcuts.mockResolvedValue([
      { material: 'BWR Ply', thick: 18, width: 400, length: 800, isOffcut: true, barcode: 'NO-ID' },
      { material: 'BWR Ply', thick: 18, width: 400, length: 800, isOffcut: true, offcutId: '11', status: 'reserved' },
      { material: 'BWR Ply', thick: 18, width: 400, length: 800, isOffcut: true, offcutId: '12', status: 'withdrawn' },
    ]);
    await orchestrateProjectLayoutRun('tok', 42, [row()]);
    const nestArgs = nest.mock.calls[0]?.[1] as { offcutBoards?: unknown };
    expect(nestArgs.offcutBoards).toBeUndefined();
    expect(reserveOffcuts).not.toHaveBeenCalled();
  });

  it('reserves only the remnant the nest uses, and replans when that remnant is taken', async () => {
    reserveOffcuts.mockResolvedValueOnce({ reserved: ['9'], unavailable: [] });
    await orchestrateProjectLayoutRun('tok', 42, [row({ width: 100, length: 100, qty: 1 })], 'beam-saw', 'issue-a');
    expect(reserveOffcuts).toHaveBeenCalledWith('tok', ['9'], 'issue-a');
    expect(commitOffcuts).toHaveBeenCalledWith('tok', ['9'], 77, 'issue-a');
    expect(releaseOffcuts).not.toHaveBeenCalled();

    reserveOffcuts.mockReset().mockResolvedValueOnce({ reserved: [], unavailable: ['9'] });
    commitOffcuts.mockClear();
    nest.mockReset();
    nest.mockImplementation(async (_token, args) => {
      const laid = nestPanelsGuillotine(args.rows, args.boards, { machine: args.machine });
      return args.offcutBoards?.length ? { ...laid, offcutsUsed: ['9'] } : laid;
    });
    await orchestrateProjectLayoutRun('tok', 42, [row()]);
    expect(nest).toHaveBeenCalledTimes(2);
    expect(nest.mock.calls[1]?.[1].offcutBoards).toBeUndefined();
    expect(commitOffcuts).not.toHaveBeenCalled();
  });

  it('does not keep a layout when the remnant commit does not match the owner', async () => {
    reserveOffcuts.mockResolvedValueOnce({ reserved: ['9'], unavailable: [] });
    commitOffcuts.mockResolvedValueOnce({ used: [], mismatched: ['9'] });
    await expect(orchestrateProjectLayoutRun('tok', 42, [row({ width: 100, length: 100, qty: 1 })], 'beam-saw', 'issue-b')).rejects.toThrow('does not match the owner');
    expect(releaseOffcuts).toHaveBeenCalledWith('tok', ['9'], 'issue-b');
    expect(deleteLayout).toHaveBeenCalledWith('tok', 77);
    expect(save).toHaveBeenCalled();
  });

  it('keeps the saved layout when the commit reply is dropped, then the same token commits it', async () => {
    reserveOffcuts.mockResolvedValueOnce({ reserved: ['9'], unavailable: [] });
    commitOffcuts.mockRejectedValueOnce(new Error('socket hang up'));
    await expect(orchestrateProjectLayoutRun('tok', 42, [row({ width: 100, length: 100, qty: 1 })], 'beam-saw', 'issue-a')).rejects.toThrow('socket hang up');
    expect(releaseOffcuts).not.toHaveBeenCalled();
    expect(deleteLayout).not.toHaveBeenCalled();
    listRuns.mockResolvedValue([{
      id: 77, source: 'lamna-design-release', issueKey: 'issue-a', reservedOffcutIds: ['9'],
      sawReplayVersion: 1, machine: 'beam-saw', totalBoards: 1,
    }]);
    commitOffcuts.mockResolvedValueOnce({ used: ['9'], mismatched: [] });
    const again = await orchestrateProjectLayoutRun('tok', 42, [row({ width: 100, length: 100, qty: 1 })], 'beam-saw', 'issue-a');
    expect(again?.layoutRunId).toBe(77);
    expect(commitOffcuts).toHaveBeenLastCalledWith('tok', ['9'], 77, 'issue-a');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('releases a remnant reserved by this issue when no layout was saved', async () => {
    listReserved.mockResolvedValueOnce(['8']);
    await orchestrateProjectLayoutRun('tok', 42, [row()], 'beam-saw', 'issue-c');
    expect(releaseOffcuts).toHaveBeenCalledWith('tok', ['8'], 'issue-c');
  });

  it('regenerates another revision and refuses a layout missing physical copies', async () => {
    nest.mockResolvedValueOnce({ boards: [], unplaced: [] });
    listRuns.mockResolvedValue([{ id: 8, machine: 'beam-saw', sawReplayVersion: 1, source: 'lamna-design-release', issueKey: 'older', totalBoards: 3 }]);
    await expect(orchestrateProjectLayoutRun('tok', 42, [row()], 'beam-saw', 'new')).rejects.toThrow('omitted');
    expect(save).not.toHaveBeenCalled();
    const match = await orchestrateProjectLayoutRun('tok', 42, [row()], 'beam-saw', 'older');
    expect(match?.layoutRunId).toBe(8);
    expect(match?.boardCount).toBe(3);
  });

  it('rechecks earlier layout runs and refuses a count-complete stale worker reply', async () => {
    listRuns.mockResolvedValue([{ id: 8, source: 'lamna-design-release', issueKey: 'prior', totalBoards: 1 }]);
    const result = nestPanelsGuillotine([row({ panel: 'L1', copies: 3 })], [{ ...row(), width: 1500, length: 3000 }]);
    result.boards[0]!.cuts[0]!.positionMm += 20;
    nest.mockResolvedValueOnce(result);
    await expect(orchestrateProjectLayoutRun('tok', 42, [row()], 'beam-saw', 'prior')).rejects.toThrow('failed stock replay');
    expect(save).not.toHaveBeenCalled();
  });

  it('nests on stock boards when offcut list fails', async () => {
    listOffcuts.mockRejectedValue(new Error('Plus down'));
    await orchestrateProjectLayoutRun('tok', 42, [row({ qty: 1 })]);
    const nestArgs = nest.mock.calls[0]?.[1] as { offcutBoards?: unknown };
    expect(nestArgs.offcutBoards).toBeUndefined();
    expect(save).toHaveBeenCalled();
  });
});
