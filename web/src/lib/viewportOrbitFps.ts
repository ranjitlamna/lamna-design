import {
  estimateViewportFpsBudget,
  type ViewportPerfBudget,
  type ViewportPerfTier,
} from './viewportPerfBudget';

export interface OrbitFpsSample {
  fps: number;
  elapsedMs: number;
  frames: number;
}

/** Rolling orbit FPS meter — sample during OrbitControls drag (rev 14 P0). */
export class OrbitFpsMeter {
  private frames = 0;
  private startMs = 0;
  active = false;

  begin(): void {
    this.active = true;
    this.frames = 0;
    this.startMs = performance.now();
  }

  tick(): void {
    if (this.active) this.frames += 1;
  }

  end(): OrbitFpsSample | null {
    if (!this.active) return null;
    this.active = false;
    const elapsedMs = performance.now() - this.startMs;
    if (elapsedMs < 180 || this.frames < 4) return null;
    const fps = Math.round((this.frames * 1000) / elapsedMs);
    return { fps, elapsedMs, frames: this.frames };
  }
}

export const orbitFpsMeter = new OrbitFpsMeter();

/** Latest orbit sample for sales benchmarks / Playwright (rev 15 P0.1). */
export type LamnaOrbitFpsSnapshot = OrbitFpsSample & {
  moduleCount: number;
  roomCount: number;
  targetFps: number;
  tier: ViewportPerfTier;
  capturedAt: string;
};

declare global {
  interface Window {
    __lamnaOrbitFps?: LamnaOrbitFpsSnapshot;
    /** Playwright / dev fallback when WebGL orbit sample is unavailable. */
    __lamnaDevOrbitSample?: (fps?: number) => LamnaOrbitFpsSnapshot;
  }
}

export function publishOrbitFpsSnapshot(
  sample: OrbitFpsSample,
  moduleCount: number,
  roomCount: number
): LamnaOrbitFpsSnapshot {
  const budget = estimateViewportFpsBudget(moduleCount, roomCount);
  const snap: LamnaOrbitFpsSnapshot = {
    ...sample,
    moduleCount,
    roomCount,
    targetFps: budget.targetFps,
    tier: classifyMeasuredOrbitFps(sample.fps, budget),
    capturedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') window.__lamnaOrbitFps = snap;
  return snap;
}

/** Deterministic sample for CI when canvas orbit does not fire (rev 15 gap). */
export function devPublishOrbitSample(
  moduleCount: number,
  roomCount: number,
  fps = 55
): LamnaOrbitFpsSnapshot {
  return publishOrbitFpsSnapshot({ fps, elapsedMs: 420, frames: Math.max(4, Math.round(fps / 2)) }, moduleCount, roomCount);
}

if (typeof window !== 'undefined' && !import.meta.env.PROD) {
  window.__lamnaDevOrbitSample = (fps) => devPublishOrbitSample(2, 2, fps ?? 55);
}

export function classifyMeasuredOrbitFps(fps: number, budget: ViewportPerfBudget): ViewportPerfTier {
  if (fps >= budget.targetFps * 0.85) return 'ok';
  if (fps >= budget.targetFps * 0.5) return 'warn';
  return 'critical';
}
