import { describe, expect, it } from 'vitest';
import { sanitizeToolForView } from './toolContext';

describe('toolContext', () => {
  it('keeps wall tool in plan view', () => {
    expect(sanitizeToolForView('wall', 'plan')).toBe('wall');
  });

  it('falls back to select for massing in plan-only view', () => {
    expect(sanitizeToolForView('massing', 'plan')).toBe('select');
  });

  it('falls back to select for wall tool in 3d-only view', () => {
    expect(sanitizeToolForView('wall', '3d')).toBe('select');
  });

  it('keeps move tool in split view', () => {
    expect(sanitizeToolForView('move', 'split')).toBe('move');
  });
});
