import { describe, expect, it } from 'vitest';
import {
  pendingReleaseSteps,
  readFactoryHandoffMeta,
  upsertFactoryHandoffMeta,
} from './factoryHandoffMeta.js';

describe('factoryHandoffMeta', () => {
  it('upserts pin + cutlist hash + nest util without dropping file artifacts', () => {
    const next = upsertFactoryHandoffMeta(
      [{ kind: 'cutlist_csv', url: '/a.csv', filename: 'a.csv' }],
      {
        cutlistHash: 'sha256:abc',
        pinnedRevision: 4,
        nestUtilizationPct: 72.4,
        createdAt: '2026-09-13T00:00:00.000Z',
      }
    );
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ kind: 'cutlist_csv', url: '/a.csv' });
    expect(readFactoryHandoffMeta(next)).toEqual({
      kind: 'factory_handoff',
      cutlistHash: 'sha256:abc',
      pinnedRevision: 4,
      nestUtilizationPct: 72.4,
      createdAt: '2026-09-13T00:00:00.000Z',
    });
  });

  it('preserves workscope on the pin', () => {
    const next = upsertFactoryHandoffMeta([], {
      cutlistHash: 'sha256:scope',
      pinnedRevision: 2,
      createdAt: '2026-09-14T00:00:00.000Z',
      scopeId: 'ws-k',
      scopeName: 'Kitchen',
    });
    expect(readFactoryHandoffMeta(next)).toMatchObject({
      scopeId: 'ws-k',
      scopeName: 'Kitchen',
      pinnedRevision: 2,
    });
  });

  it('reads from a JSON string column', () => {
    const raw = JSON.stringify([
      {
        kind: 'factory_handoff',
        cutlistHash: 'sha256:fff',
        pinnedRevision: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    expect(readFactoryHandoffMeta(raw)?.cutlistHash).toBe('sha256:fff');
  });

  it('resumes a release after labels fail and treats a legacy pin as finished', () => {
    const partial = upsertFactoryHandoffMeta([], {
      cutlistHash: 'sha256:abc',
      pinnedRevision: 4,
      createdAt: '2026-11-20T00:00:00.000Z',
      releaseKey: 'd1:4:all',
      steps: { cutlist: true, labels: false, layout: false },
    });
    expect(pendingReleaseSteps(readFactoryHandoffMeta(partial), 'sha256:abc')).toEqual({
      cutlist: false,
      labels: true,
      layout: true,
      complete: false,
    });
    expect(pendingReleaseSteps(readFactoryHandoffMeta(partial), 'sha256:other').cutlist).toBe(true);
    const legacy = readFactoryHandoffMeta([
      { kind: 'factory_handoff', cutlistHash: 'sha256:abc', pinnedRevision: 4, createdAt: '2026-11-20T00:00:00.000Z' },
    ]);
    expect(pendingReleaseSteps(legacy, 'sha256:abc').complete).toBe(true);
  });
});
