import { describe, expect, it } from 'vitest';
import { buildBiesseCpoutDocument, buildBiesseSelcoOsiDocument, buildHomagSawDocument } from './sawProgramExport.js';

const sampleInput = {
  jobName: 'Kitchen',
  jobCode: 'KITCHEN',
  boards: [
    {
      boardNumber: 1,
      boardCode: 'A1',
      materialName: 'PLY-18',
      width: 1220,
      length: 2440,
      thickness: 18,
      parts: [{ partIndex: 2 }],
      cuts: [
        {
          cutNumber: 1,
          stage: 1 as const,
          axis: 'y' as const,
          positionMm: 560,
          lengthMm: 2440,
          releasesPanelIds: ['2'],
        },
      ],
    },
  ],
};

describe('sawProgramExport', () => {
  it('buildHomagSawDocument emits SAW header and CUT rows', () => {
    const doc = buildHomagSawDocument(sampleInput);
    expect(doc).toContain('SAW;1.0;LAMNAPLUS');
    expect(doc).toContain('JOB;KITCHEN;Kitchen');
    expect(doc).toContain('BRD;1;A1;PLY-18;');
    expect(doc).toContain('CUT;1;1;1;560.0;2440.0;2');
  });

  it('buildBiesseCpoutDocument emits CPOUT with NC500 rip code 4', () => {
    const doc = buildBiesseCpoutDocument(sampleInput);
    expect(doc).toContain('CPOUT,1.0');
    expect(doc).toContain('BOARD,1,1,A1,PLY-18,');
    expect(doc).toContain('CUT,1,1,1,4,560.0,2440.0,2');
  });

  it('maps head cuts to NC500 code 1', () => {
    const doc = buildBiesseCpoutDocument({
      jobName: 'Head',
      boards: [
        {
          boardNumber: 1,
          materialName: 'MDF',
          width: 1220,
          length: 2440,
          thickness: 18,
          cuts: [
            {
              cutNumber: 1,
              stage: 3,
              axis: 'y',
              positionMm: 600,
              lengthMm: 1220,
              releasesPanelIds: [],
            },
          ],
        },
      ],
    });
    expect(doc).toContain('CUT,1,1,1,1,600.0,1220.0');
  });

  it('buildBiesseSelcoOsiDocument emits XML with Cut nc500 codes', () => {
    const doc = buildBiesseSelcoOsiDocument(sampleInput);
    expect(doc).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(doc).toContain('<Job code="KITCHEN" name="Kitchen" pattern="1"/>');
    expect(doc).toContain('<Board number="1" code="A1" material="PLY-18"');
    expect(doc).toContain('<Cut number="1" nc500="4" position="560.0" length="2440.0" partIndex="2"/>');
  });
});
