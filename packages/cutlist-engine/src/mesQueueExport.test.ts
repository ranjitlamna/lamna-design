import { describe, expect, it } from 'vitest';
import { buildMesQueueCsv, buildMesQueueJson, buildMesQueueRows } from './mesQueueExport.js';

describe('mesQueueExport', () => {
  const input = {
    jobName: 'Kitchen',
    jobCode: 'KITCHEN',
    runId: 42,
    boards: [
      {
        boardNumber: 1,
        boardCode: 'A1',
        materialName: 'PLY-18',
        width: 1220,
        length: 2440,
        thickness: 18,
        parts: [{ partIndex: 3, description: 'Side' }],
        cuts: [
          {
            cutNumber: 1,
            stage: 1 as const,
            axis: 'y' as const,
            positionMm: 560,
            lengthMm: 2440,
            releasesPanelIds: ['p-3'],
          },
          {
            cutNumber: 2,
            stage: 2 as const,
            axis: 'x' as const,
            positionMm: 720,
            lengthMm: 560,
            releasesPanelIds: ['p-3'],
          },
        ],
      },
    ],
  };

  it('builds flat queue rows with resolved part ids', () => {
    const rows = buildMesQueueRows(input);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.queueId).toBe(1);
    expect(rows[0]?.stage).toBe('rip');
    expect(rows[0]?.releasedParts).toEqual(['3']);
    expect(rows[1]?.stage).toBe('crosscut');
    expect(rows[0]?.stackCount).toBe(1);
  });

  it('emits CSV with header and PENDING status', () => {
    const csv = buildMesQueueCsv(input);
    expect(csv.split('\n')[0]).toContain('queue_id');
    expect(csv).toContain('KITCHEN');
    expect(csv).toContain('PENDING');
    expect(csv).toContain('rip');
  });

  it('emits JSON payload with run metadata', () => {
    const json = JSON.parse(buildMesQueueJson(input));
    expect(json.version).toBe(1);
    expect(json.runId).toBe(42);
    expect(json.cuts).toHaveLength(2);
  });

  it('stackHeight 1 keeps stack_count 1 even when two boards share a pattern', () => {
    const twin = {
      ...input,
      stackHeight: 1,
      boards: [
        {
          ...input.boards[0]!,
          parts: [{ partIndex: 3, description: 'Side', x: 0, y: 0, width: 720, length: 560 }],
        },
        {
          ...input.boards[0]!,
          boardNumber: 2,
          boardCode: 'A2',
          parts: [{ partIndex: 4, description: 'Side', x: 0, y: 0, width: 720, length: 560 }],
        },
      ],
    };
    const rows = buildMesQueueRows(twin);
    expect(rows.every((r) => r.stackCount === 1)).toBe(true);
  });

  it('stackHeight 2 stacks identical guillotine footprints; different layouts stay unstacked', () => {
    const sameCuts = input.boards[0]!.cuts;
    const stacked = buildMesQueueRows({
      ...input,
      stackHeight: 2,
      boards: [
        {
          ...input.boards[0]!,
          boardNumber: 1,
          parts: [{ partIndex: 3, description: 'Side', x: 0, y: 0, width: 720, length: 560 }],
        },
        {
          ...input.boards[0]!,
          boardNumber: 2,
          boardCode: 'A2',
          parts: [{ partIndex: 4, description: 'Side', x: 0, y: 0, width: 720, length: 560 }],
        },
      ],
    });
    expect(stacked.every((r) => r.stackCount === 2)).toBe(true);

    const mixed = buildMesQueueRows({
      ...input,
      stackHeight: 2,
      boards: [
        {
          ...input.boards[0]!,
          boardNumber: 1,
          cuts: sameCuts,
          parts: [{ partIndex: 3, description: 'Side', x: 0, y: 0, width: 720, length: 560 }],
        },
        {
          ...input.boards[0]!,
          boardNumber: 2,
          boardCode: 'A2',
          cuts: sameCuts,
          parts: [{ partIndex: 4, description: 'Door', x: 100, y: 50, width: 400, length: 600 }],
        },
      ],
    });
    expect(mixed.every((r) => r.stackCount === 1)).toBe(true);
  });

  it('remainder sheet in a stack is labeled 1 not full height', () => {
    const part = { partIndex: 3, description: 'Side', x: 0, y: 0, width: 720, length: 560 };
    const boards = [1, 2, 3, 4, 5].map((boardNumber) => ({
      ...input.boards[0]!,
      boardNumber,
      boardCode: `A${boardNumber}`,
      parts: [{ ...part, partIndex: boardNumber }],
    }));
    const rows = buildMesQueueRows({ ...input, stackHeight: 2, boards });
    const byBoard = new Map<number, number>();
    for (const r of rows) byBoard.set(r.boardNumber, r.stackCount);
    expect([...byBoard.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c)).toEqual([2, 2, 2, 2, 1]);
  });
});
