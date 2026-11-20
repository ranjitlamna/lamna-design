/**
 * Heuristic viewport FPS budget from model size (rev 13 P0).
 * CI gate — not a substitute for DevTools capture on reference hardware.
 */
export type ViewportPerfTier = 'ok' | 'warn' | 'critical';

export interface ViewportPerfBudget {
  moduleCount: number;
  roomCount: number;
  loadScore: number;
  targetFps: number;
  tier: ViewportPerfTier;
}

/** Score = modules + 2× rooms (walls/extrude weight). */
export function viewportLoadScore(moduleCount: number, roomCount: number): number {
  return moduleCount + Math.max(0, roomCount) * 2;
}

export function estimateViewportFpsBudget(moduleCount: number, roomCount: number): ViewportPerfBudget {
  const loadScore = viewportLoadScore(moduleCount, roomCount);
  if (loadScore <= 12) {
    return { moduleCount, roomCount, loadScore, targetFps: 60, tier: 'ok' };
  }
  if (loadScore <= 35) {
    return { moduleCount, roomCount, loadScore, targetFps: 30, tier: 'ok' };
  }
  if (loadScore <= 55) {
    return { moduleCount, roomCount, loadScore, targetFps: 20, tier: 'warn' };
  }
  return { moduleCount, roomCount, loadScore, targetFps: 15, tier: 'critical' };
}
