import { describe, expect, it } from 'vitest';
import { isPlusTestProject } from './plusTestProject';

describe('isPlusTestProject', () => {
  it('flags e2e and smoke leftovers', () => {
    expect(isPlusTestProject('E2E Live 1790055372985')).toBe(true);
    expect(isPlusTestProject('E2E pre-release procurement msedge')).toBe(true);
    expect(isPlusTestProject('E2E design procurement audit chrome')).toBe(true);
    expect(isPlusTestProject('Smoke field smkmtev580h')).toBe(true);
    expect(isPlusTestProject('Smoke Project smkmppl3fok')).toBe(true);
  });

  it('keeps real jobs', () => {
    expect(isPlusTestProject('Keya Lake Terraces - Satish Kumar')).toBe(false);
    expect(isPlusTestProject('Prestige City - Param Singh')).toBe(false);
  });
});
