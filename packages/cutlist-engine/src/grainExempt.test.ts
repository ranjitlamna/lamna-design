import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRAIN_EXEMPT_KEYWORDS,
  isGrainExemptPanel,
  resolvePartGrainConstraint,
} from './grainExempt.js';

describe('grainExempt', () => {
  it('matches back panels', () => {
    expect(isGrainExemptPanel('Back Panel')).toBe(true);
    expect(isGrainExemptPanel('Carcass Back')).toBe(true);
  });

  it('does not match visible panels', () => {
    expect(isGrainExemptPanel('FRAME PANEL')).toBe(false);
    expect(isGrainExemptPanel('Side Panel')).toBe(false);
  });

  it('locks all panels on grained material including backs', () => {
    expect(resolvePartGrainConstraint(true, 'Side Panel', DEFAULT_GRAIN_EXEMPT_KEYWORDS)).toBe(true);
    expect(resolvePartGrainConstraint(true, 'Back Panel', DEFAULT_GRAIN_EXEMPT_KEYWORDS)).toBe(true);
  });
});
