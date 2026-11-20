import { describe, expect, it } from 'vitest';
import {
  modulesNeedingNewSpaceItem,
  parseLpResultId,
  shouldReplaceCutlist,
  shouldScheduleLiveSync,
} from './liveSyncSchedule';

describe('shouldScheduleLiveSync', () => {
  it('ignores a no-op tick', () => {
    expect(shouldScheduleLiveSync({ revision: 0, serverRevision: 76 }, { revision: 0, serverRevision: 76 })).toBe(
      false
    );
  });

  it('runs after a designer edit', () => {
    expect(shouldScheduleLiveSync({ revision: 0, serverRevision: 76 }, { revision: 1, serverRevision: 76 })).toBe(true);
  });

  it('runs after hydrateFromServer (revision stays 0)', () => {
    expect(shouldScheduleLiveSync({ revision: 0, serverRevision: 0 }, { revision: 0, serverRevision: 76 })).toBe(true);
  });
});

describe('modulesNeedingNewSpaceItem', () => {
  it('keeps the first module on a shared Plus item and flags the rest', () => {
    const need = modulesNeedingNewSpaceItem(
      [
        { moduleId: 'a', lpSpaceItemId: '83' },
        { moduleId: 'b', lpSpaceItemId: '83' },
        { moduleId: 'c', lpSpaceItemId: '83' },
        { moduleId: 'd', lpSpaceItemId: '90' },
      ],
      ['a', 'b', 'c', 'd']
    );
    expect([...need].sort()).toEqual(['b', 'c']);
  });
});

describe('shouldReplaceCutlist', () => {
  const base = {
    contentHash: 'abc',
    existingHash: 'abc',
    moduleSpaceItemId: '90',
    existingSpaceItemId: '90',
    existingCutlistIds: '[11]',
    panelCount: 4,
  };

  it('skips when hash and Plus id already match', () => {
    expect(shouldReplaceCutlist(base)).toBe(false);
  });

  it('re-pushes after a stolen space-item is replaced', () => {
    expect(shouldReplaceCutlist({ ...base, existingSpaceItemId: '83' })).toBe(true);
  });

  it('re-pushes empty Plus ids once panels resolve', () => {
    expect(shouldReplaceCutlist({ ...base, existingCutlistIds: '[]' })).toBe(true);
  });

  it('does not stamp an empty-panel write', () => {
    expect(shouldReplaceCutlist({ ...base, panelCount: 0, existingCutlistIds: '[]' })).toBe(false);
  });
});

describe('parseLpResultId', () => {
  it('reads lpSpaceId from outbox resultIds', () => {
    expect(parseLpResultId(JSON.stringify({ lpSpaceId: 53 }), 'lpSpaceId')).toBe(53);
  });

  it('returns null on junk', () => {
    expect(parseLpResultId('not-json', 'lpSpaceId')).toBeNull();
    expect(parseLpResultId(undefined, 'lpSpaceId')).toBeNull();
  });
});
