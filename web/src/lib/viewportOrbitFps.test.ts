import { describe, expect, it } from 'vitest';
import { classifyMeasuredOrbitFps, OrbitFpsMeter, publishOrbitFpsSnapshot } from './viewportOrbitFps';
import { estimateViewportFpsBudget } from './viewportPerfBudget';

describe('viewportOrbitFps (rev 14 P0)', () => {
  it('classifies measured fps against heuristic budget', () => {
    const budget = estimateViewportFpsBudget(10, 1);
    expect(classifyMeasuredOrbitFps(55, budget)).toBe('ok');
    expect(classifyMeasuredOrbitFps(35, budget)).toBe('warn');
    expect(classifyMeasuredOrbitFps(8, budget)).toBe('critical');
  });

  it('OrbitFpsMeter ignores very short samples', () => {
    const meter = new OrbitFpsMeter();
    meter.begin();
    meter.tick();
    expect(meter.end()).toBeNull();
  });

  it('publishOrbitFpsSnapshot writes window snapshot (rev 15 P0.1)', () => {
    const snap = publishOrbitFpsSnapshot({ fps: 42, elapsedMs: 500, frames: 21 }, 20, 1);
    expect(snap.targetFps).toBeGreaterThan(0);
    expect(snap.tier).toBeDefined();
    expect(typeof window.__lamnaOrbitFps?.fps).toBe('number');
  });
});
