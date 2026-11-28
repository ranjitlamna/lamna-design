import { describe, expect, it } from 'vitest';
import { offcutsToNestBoards } from './lamnaplus-cutlist.service.js';

describe('offcutsToNestBoards', () => {
  it('maps Plus serializeOffcut fields onto nest offcutBoards', () => {
    const boards = offcutsToNestBoards([
      {
        id: 9,
        barcode: 'OC-1',
        materialName: 'BWR Ply',
        thickness: 18,
        widthMm: 400,
        lengthMm: 800,
        status: 'available',
      },
    ]);
    expect(boards).toEqual([
      {
        material: 'BWR Ply',
        thick: 18,
        width: 400,
        length: 800,
        isOffcut: true,
        offcutId: '9',
        barcode: 'OC-1',
        status: 'available',
      },
    ]);
  });

  it.each(['reserved', 'used'])('preserves %s so nesting can exclude unavailable boards', status => {
    const [board] = offcutsToNestBoards([{ id: 1, material: 'Ply', thick: 18, width: 400, length: 600, status }]);
    expect(board?.status).toBe(status);
  });

  it('unwraps { items } and drops invalid rows', () => {
    const boards = offcutsToNestBoards({
      items: [
        { materialName: 'HDHMR', thickness: 18, widthMm: 200, lengthMm: 300, id: 'a' },
        { materialName: 'HDHMR', thickness: 18, widthMm: 0, lengthMm: 300 },
        { material: 'skip-me' },
      ],
    });
    expect(boards).toHaveLength(1);
    expect(boards[0]?.material).toBe('HDHMR');
    expect(boards[0]?.offcutId).toBe('a');
  });
});
