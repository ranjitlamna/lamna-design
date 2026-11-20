import { describe, expect, it } from 'vitest';
import { requireDesignVersionId } from './pinned-design-version.js';

describe('requireDesignVersionId', () => {
  it('returns the stored id', () => {
    expect(requireDesignVersionId('ver_1', 'job')).toBe('ver_1');
  });

  it('refuses to fall back when the id was never stored', () => {
    expect(() => requireDesignVersionId(undefined, 'job r02')).toThrow(/refusing to load the latest/);
  });
});
