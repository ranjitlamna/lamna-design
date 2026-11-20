import { describe, expect, it, beforeEach } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import {
  loadPackCutlistSnapshot,
  resolvePackRevisionDiffInput,
  savePackCutlistSnapshot,
} from './packCutlistSnapshot';

const row = (panel: string, copies = 1): CutlistRow => ({
  panel,
  copies,
  thick: 18,
  width: 600,
  length: 560,
  material: 'mdf-18',
  f: '0',
  b: '0',
  l: '0',
  r: '0',
  info: '',
});

describe('packCutlistSnapshot', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves and loads snapshot by design id', () => {
    savePackCutlistSnapshot('d1', 3, [row('a')]);
    const snap = loadPackCutlistSnapshot('d1');
    expect(snap?.revision).toBe(3);
    expect(snap?.rows).toHaveLength(1);
  });

  it('resolves previous rows from snapshot when not passed explicitly', () => {
    savePackCutlistSnapshot('d1', 2, [row('a'), row('b')]);
    const resolved = resolvePackRevisionDiffInput('d1', 4, {});
    expect(resolved.previousRevision).toBe(2);
    expect(resolved.previousRows).toHaveLength(2);
  });

  it('prefers explicit previous rows over snapshot', () => {
    savePackCutlistSnapshot('d1', 1, [row('old')]);
    const explicit = { previousRows: [row('new')], previousRevision: 5 };
    const resolved = resolvePackRevisionDiffInput('d1', 6, explicit);
    expect(resolved).toEqual(explicit);
  });
});
