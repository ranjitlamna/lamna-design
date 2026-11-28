import { describe, expect, it } from 'vitest';
import type { CutlistRow } from './types.js';
import { nestPanels } from './nesting.js';
import {
  boardIdsForCutlistRows,
  nestBoardId,
  nestBoardLabel,
  panelBoardIdsFromNest,
  stampNestBoardIds,
} from './nestBoardId.js';

const row = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Side L',
  copies: 1,
  thick: 18,
  width: 560,
  length: 720,
  material: 'PLY-18',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
  ...over,
});

describe('nestBoardId', () => {
  it('matches Plus persist boardCode A{n}', () => {
    expect(nestBoardId(0)).toBe('A1');
    expect(nestBoardId(12)).toBe('A13');
  });

  it('stamps missing ids and keeps existing', () => {
    const stamped = stampNestBoardIds([
      {
        board: { material: 'PLY-18', thick: 18, width: 1220, length: 2440 },
        index: 0,
        placed: [],
        utilization: 0.4,
        remnants: [],
      },
      {
        board: { material: 'PLY-18', thick: 18, width: 1220, length: 2440 },
        index: 1,
        placed: [],
        utilization: 0.2,
        remnants: [],
        boardId: 'SHEET-9',
      },
    ]);
    expect(stamped[0]!.boardId).toBe('A1');
    expect(stamped[1]!.boardId).toBe('SHEET-9');
  });

  it('maps placed panelId → boardId for label mint', () => {
    const res = nestPanels([row({ copies: 2 })], [
      { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 4 },
    ]);
    const map = panelBoardIdsFromNest(res.boards);
    expect(res.boards[0]!.placed.length).toBe(2);
    expect(map.get(res.boards[0]!.placed[0]!.panelId)).toBe('A1');
    const ids = boardIdsForCutlistRows([row({ copies: 2 })], res.boards);
    expect(ids).toEqual(['A1', 'A1']);
  });

  it('formats nest view label from boardId not Board i+1', () => {
    const label = nestBoardLabel(
      {
        boardId: 'A2',
        board: { material: 'MDF', thick: 18 },
        utilization: 0.812,
        placed: [{}, {}],
      },
      0
    );
    expect(label).toMatch(/^A2 ·/);
    expect(label).not.toMatch(/^Board /);
  });
});
