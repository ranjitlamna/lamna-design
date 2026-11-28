import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import {
  buildIssueEnvelope,
  hardwareSkusFromModules,
  moduleAccessoryHardware,
  readIssueEnvelope,
  stampIssueEnvelope,
} from './issueEnvelope.js';

it('supplies both TANDEM locks per runner pair and credits explicit locks', () => {
  const lines = moduleAccessoryHardware({
    id: 'drawer',
    orderQuantity: 3,
    catalogAccessoryRefs: [
      { catalogItemId: 'built-in:blum-560H6000B', role: 'runner', qty: 2 },
      { catalogItemId: 'lock-left', hardwareSku: 'T51.1700.04 L', qty: 1 },
    ],
  });
  for (const sku of ['560H6000B', 'T51.1700.04 L', 'T51.1700.04 R']) {
    expect(lines.filter(line => line.sku === sku).reduce((sum, line) => sum + line.qty, 0)).toBe(6);
  }
});

const row: CutlistRow = {
  panel: 'Top',
  copies: 2,
  qty: 1,
  thick: 18,
  width: 560,
  length: 614,
  material: 'mdf-18',
  f: '1',
  b: '0',
  l: '0',
  r: '0',
  info: '',
  grain: 'length',
};

describe('issue envelope', () => {
  it('stamps schema, per-copy identity, hardware, and a draft receipt', () => {
    const envelope = buildIssueEnvelope({
      tenantId: 'org-1',
      projectId: '24',
      designId: 'design-1',
      revision: 8101,
      scopeId: 'kitchen',
      releaseKey: 'org-1:design-1:8101:kitchen',
      contentHash: 'sha256:abc',
      drawingHash: 'dwg:sha256:abc',
      rows: [row],
      hardwareSkus: hardwareSkusFromModules([
        {
          catalogAccessoryRefs: [
            { catalogItemId: 'BLUM-110', qty: 2, role: 'hinge' },
            { catalogItemId: 'TANDEM-450', qty: 1, role: 'runner' },
          ],
        },
      ]),
      receipt: 'draft',
    });
    expect(envelope.schemaVersion).toBe('lamna.issue.v1');
    expect(envelope.pieces.map((piece) => piece.copyId)).toEqual(['Top#1', 'Top#2']);
    expect(envelope.pieces[0]).toMatchObject({
      material: 'mdf-18',
      edge: '1/0/0/0',
      grain: 'length',
      lengthMm: 614,
    });
    expect(envelope.hardwareSkus).toEqual(['BLUM-110', 'TANDEM-450']);
    expect(envelope.receipt).toBe('draft');
    const stored = stampIssueEnvelope([{ kind: 'cutlist_csv' }], envelope);
    expect(readIssueEnvelope(stored)?.releaseKey).toBe('org-1:design-1:8101:kitchen');
  });

  it('accepts the four factory receipts', () => {
    for (const receipt of ['draft', 'failed', 'accepted', 'superseded'] as const) {
      const envelope = buildIssueEnvelope({
        tenantId: 'org-1',
        projectId: '24',
        designId: 'design-1',
        revision: 1,
        scopeId: 'all',
        releaseKey: 'k',
        contentHash: 'h',
        drawingHash: 'd',
        rows: [],
        hardwareSkus: [],
        receipt,
      });
      expect(envelope.receipt).toBe(receipt);
    }
  });
});
