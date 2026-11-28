import { describe, expect, it, vi } from 'vitest';
import { buildLabelQrPayloadV1, upsertFactoryHandoffMeta } from '@lamna/parametric';
import { prisma } from '../db.js';
import { listDesignLabels } from './lamnaplus-cutlist.service.js';

vi.mock('../db.js', () => ({
  prisma: {
    designVersion: { findUnique: vi.fn() },
    workOrder: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));
vi.mock('./lamnaplus-cutlist.service.js', () => ({ listDesignLabels: vi.fn() }));

import { resolveStationFromLabelQr } from './label-station-resolve.service.js';

describe('resolveStationFromLabelQr', () => {
  it('opens the order containing the registered cabinet rather than the last order created', async () => {
    const rooms = ['Kitchen', 'Bedroom'].map(id => ({
      id, name: id, walls: [], modules: [{ id: id + '-cabinet', type: 'custom', x: 0, y: 0,
        width: 800, depth: 600, height: 720, customPanels: [{ panel: 'Shelf', copies: 2,
          width: 400, length: 700, thick: 18, material: 'BWR', info: '', f: '', b: '', l: '', r: '' }] }],
    }));
    const state = { rooms, workscopes: rooms.map(r => ({ id: r.id, roomIds: [r.id] })) };
    const orders = rooms.map(r => ({ id: r.id + '-order', artifacts: JSON.stringify(upsertFactoryHandoffMeta([], {
      scopeId: r.id, cutlistHash: 'fixture', pinnedRevision: 2, createdAt: '2026-11-23',
      steps: { cutlist: true, layout: true, labels: true },
    })) }));
    vi.mocked(prisma.workOrder.findMany).mockImplementationOnce(vi.fn().mockResolvedValue(orders.reverse()));
    vi.mocked(prisma.designVersion.findUnique).mockImplementationOnce(vi.fn().mockResolvedValue({ id: 'v2', state: JSON.stringify(state) }));
    const qr = buildLabelQrPayloadV1({ designId: 'home', clientRevision: 2, panelUuid: 'uuid', copyIndex: 2,
      panelName: 'Shelf', projectName: 'Home', lengthMm: 700, widthMm: 400, thickMm: 18, material: 'BWR' });
    vi.mocked(listDesignLabels).mockResolvedValueOnce([{ panelIdentifier: 'Kitchen-cabinet|Shelf#2', panelUuid: 'uuid', qrPayload: qr }]);
    expect(await resolveStationFromLabelQr('org', qr, 'token')).toMatchObject({
      workOrderId: 'Kitchen-order', panel: { cabinet: 'Kitchen-cabinet', copy: 2 },
    });
  });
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
