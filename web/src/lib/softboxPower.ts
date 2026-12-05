import type { RenderJob } from '../hooks/useRender';

export interface SoftboxPowerSource { watts?: number; jobId?: string }

/** A meter reading belongs to one shot, not to the room's latest job. */
export function powerForSoftboxLock(source: SoftboxPowerSource, jobs: readonly Pick<RenderJob, 'id' | 'status' | 'payload'>[]) {
  const reading = source.watts ?? jobs.find(job => job.id === source.jobId && job.status === 'done'
    && !job.payload?.previewFallback)?.payload?.softboxMeter?.watts;
  return reading != null && reading >= .000001 && reading <= 100000 ? reading : undefined;
}
