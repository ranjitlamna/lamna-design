import { describe, expect, it } from 'vitest';
import { panelRowKey } from './panel-cut.service.js';
import { resolvePanelKeyFromScan, resolveWorkOrderLookup } from './label-scan-resolve.js';

const rows = [
  { panel: 'Left Panel', length: 720, width: 580, thick: 18, material: 'White Laminate' },
  { panel: 'Right Panel', length: 720, width: 580, thick: 18, material: 'White Laminate' },
];

describe('resolvePanelKeyFromScan', () => {
  it('uses explicit panelKey when it matches a cutlist row', () => {
    const key = panelRowKey(rows[0]!);
    expect(resolvePanelKeyFromScan({ panelKey: key }, rows)).toBe(key);
  });

  it('matches panel name and mint identifier Panel#copy', () => {
    expect(resolvePanelKeyFromScan({ panelIdentifier: 'Left Panel' }, rows)).toBe(panelRowKey(rows[0]!));
    expect(resolvePanelKeyFromScan({ panelIdentifier: 'Left Panel#1' }, rows)).toBe(
      panelRowKey(rows[0]!)
    );
  });

  it('rebuilds panelRowKey from label dimension + material', () => {
    const key = resolvePanelKeyFromScan(
      {
        panelIdentifier: 'uuid-not-a-key',
        panelName: 'Left Panel',
        dimension: '720x580x18',
        material: 'White Laminate',
      },
      rows
    );
    expect(key).toBe(panelRowKey(rows[0]!));
  });

  it('returns null when nothing correlates', () => {
    expect(resolvePanelKeyFromScan({ panelUuid: 'deadbeef' }, rows)).toBeNull();
  });
});

describe('resolveWorkOrderLookup', () => {
  it('prefers workOrderId, then factoryJobId, then designId, then Plus project', () => {
    expect(resolveWorkOrderLookup({ workOrderId: 'wo1', factoryJobId: 'fj_1' })).toEqual({
      workOrderId: 'wo1',
    });
    expect(resolveWorkOrderLookup({ factoryJobId: 'fj_1', designId: 'd1' })).toEqual({
      factoryJobId: 'fj_1',
    });
    expect(resolveWorkOrderLookup({ designId: 'd1', lamnaPlusProjectId: '42' })).toEqual({
      designId: 'd1',
    });
    expect(resolveWorkOrderLookup({ lamnaPlusProjectId: 42 })).toEqual({
      lamnaPlusProjectId: '42',
    });
    expect(resolveWorkOrderLookup({})).toEqual({});
  });
});
