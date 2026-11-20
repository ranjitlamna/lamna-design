import { describe, expect, it } from 'vitest';
import { estimateViewportFpsBudget, viewportLoadScore } from './viewportPerfBudget';

describe('viewportPerfBudget (rev 13 P0)', () => {
  it('scores small kitchen as 60 fps target', () => {
    const b = estimateViewportFpsBudget(10, 1);
    expect(b.targetFps).toBe(60);
    expect(b.tier).toBe('ok');
  });

  it('scores ~30-module project at 30 fps', () => {
    const b = estimateViewportFpsBudget(28, 2);
    expect(b.targetFps).toBe(30);
    expect(b.tier).toBe('ok');
  });

  it('flags 50+ modules as warn/critical', () => {
    const b = estimateViewportFpsBudget(48, 3);
    expect(b.targetFps).toBeLessThanOrEqual(20);
    expect(['warn', 'critical']).toContain(b.tier);
  });

  it('loadScore weights rooms', () => {
    expect(viewportLoadScore(10, 1)).toBe(12);
  });
});
