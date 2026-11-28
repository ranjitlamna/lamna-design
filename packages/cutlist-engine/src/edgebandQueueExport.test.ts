import { describe, expect, it } from 'vitest';
import { edgebandingProgram } from './edgebandingProgram.js';
import { buildEdgebandQueuePayload, buildEdgebandQueueRows } from './edgebandQueueExport.js';
import type { CutlistRow } from './types.js';

function row(over: Partial<CutlistRow> = {}): CutlistRow {
  return {
    panel: 'Door',
    copies: 1,
    thick: 18,
    width: 450,
    length: 720,
    material: 'MDF-18',
    f: 'C1*0.8*22',
    b: '',
    l: 'C1*0.8*22',
    r: 'C1*0.8*22',
    info: '',
    ...over,
  };
}

describe('edgebandQueueExport', () => {
  it('assigns sequential lineId and default PENDING status', () => {
    const lines = edgebandingProgram([row()]);
    const queue = buildEdgebandQueueRows(lines);
    expect(queue.length).toBe(3);
    expect(queue[0]?.lineId).toBe(1);
    expect(queue.every((l) => l.status === 'PENDING')).toBe(true);
  });

  it('merges saved status by lineId', () => {
    const lines = edgebandingProgram([row()]);
    const payload = buildEdgebandQueuePayload(
      { runId: 7, jobName: 'Kitchen' },
      lines,
      { 1: 'DONE', 2: 'IN_PROGRESS' },
    );
    expect(payload.summary.done).toBe(1);
    expect(payload.summary.inProgress).toBe(1);
    expect(payload.summary.pending).toBe(1);
    expect(payload.runId).toBe(7);
  });
});
