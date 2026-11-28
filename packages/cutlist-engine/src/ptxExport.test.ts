import { describe, expect, it } from 'vitest';
import { buildPtxDocument } from './ptxExport.js';

describe('buildPtxDocument', () => {
  it('emits minimum PTX sections with PARTS_REQ and MATERIALS', () => {
    const doc = buildPtxDocument({
      jobName: 'Kitchen',
      parts: [
        { partIndex: 1, code: 'P1', length: 720, width: 560, qty: 2 },
        { partIndex: 2, code: 'P2', length: 400, width: 300, qty: 1 },
      ],
      boards: [
        {
          boardNumber: 1,
          materialIndex: 1,
          boardIndex: 1,
          materialName: 'PLY-18',
          width: 1220,
          length: 2440,
          thickness: 18,
          parts: [{ partIndex: 1, x: 0, y: 0, width: 560, length: 720 }],
          cuts: [
            {
              cutNumber: 1,
              stage: 1,
              axis: 'y',
              positionMm: 560,
              lengthMm: 2440,
              releasesPanelIds: ['1'],
            },
          ],
        },
      ],
    });

    expect(doc).toContain('HEADER,');
    expect(doc).toContain('JOBS,');
    expect(doc).toContain('PARTS_REQ,');
    expect(doc).toContain(',P1,');
    expect(doc).toContain('MATERIALS,');
    expect(doc).toContain('BOARDS,');
    expect(doc).toContain('PATTERNS,');
    expect(doc).toContain('CUTS,');
    expect(doc).toContain('MAIN');
    expect(doc).toContain('RIP');
  });

  it('falls back to MAIN-only cut list when guillotine cuts missing', () => {
    const doc = buildPtxDocument({
      jobName: 'Test',
      parts: [{ partIndex: 1, code: 'A', length: 100, width: 50, qty: 1 }],
      boards: [
        {
          boardNumber: 1,
          materialIndex: 1,
          boardIndex: 1,
          materialName: 'MDF',
          width: 1220,
          length: 2440,
          thickness: 18,
          parts: [],
        },
      ],
    });
    const cutLines = doc.split('\n').filter((l) => l.startsWith('CUTS,'));
    expect(cutLines).toHaveLength(1);
    expect(cutLines[0]).toContain('MAIN');
  });

  it('maps guillotine panel ids to PARTS_REQ indices via board placement', () => {
    const doc = buildPtxDocument({
      jobName: 'Map',
      parts: [{ partIndex: 4, code: 'P4', length: 400, width: 300, qty: 1 }],
      boards: [
        {
          boardNumber: 1,
          materialIndex: 1,
          boardIndex: 1,
          materialName: 'PLY',
          width: 1220,
          length: 2440,
          thickness: 18,
          parts: [{ partIndex: 4, x: 0, y: 0, width: 300, length: 400 }],
          cuts: [
            {
              cutNumber: 1,
              stage: 2,
              axis: 'x',
              positionMm: 400,
              lengthMm: 300,
              releasesPanelIds: ['p-4'],
            },
          ],
        },
      ],
    });
    expect(doc).toContain('CUTS,1.0,1.0,2.0,1.0,2.0,400.0,1.0,4.0,1.0,CROSS');
  });
});
