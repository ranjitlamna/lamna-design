import { describe, expect, it, vi } from 'vitest';
import { buildLabelQrPayloadV1 } from '@lamna/parametric';

vi.mock('../db.js', () => ({
  prisma: {
    workOrder: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

import { resolveStationFromLabelQr } from './label-station-resolve.service.js';

describe('resolveStationFromLabelQr', () => {
  it('returns guidance when v1 payload has no matching work order', async () => {
    const qr = buildLabelQrPayloadV1({
      panelUuid: 'uuid-1',
      projectName: 'Kitchen',
      panelName: 'Side-L',
      copyIndex: 1,
      lengthMm: 720,
      widthMm: 580,
      thickMm: 18,
      material: 'BWR Ply',
      designId: 'design_missing',
      clientRevision: 99,
    });
    const res = await resolveStationFromLabelQr('org-test', qr);
    expect(res.workOrderId).toBeUndefined();
    expect(res.designId).toBe('design_missing');
    expect(res.clientRevision).toBe(99);
    expect(res.reason).toMatch(/release to factory/i);
  });

  it('accepts plain work-order id', async () => {
    const res = await resolveStationFromLabelQr('org-test', 'not-a-real-wo-id-xyz');
    expect(res.workOrderId).toBeUndefined();
    expect(res.reason).toBeDefined();
  });
});
