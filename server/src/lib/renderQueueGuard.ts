export function renderQueueWouldExceed(opts: {
  inflight: number;
  maxInflight: number;
}): boolean {
  return opts.maxInflight > 0 && opts.inflight >= opts.maxInflight;
}

export function renderSlaFromJobs(
  jobs: Array<{ createdAt: Date; updatedAt: Date; status: string }>
): { sample: number; avgWaitMs: number; failed: number } {
  const done = jobs.filter((j) => j.status === 'done' || j.status === 'failed');
  const waits = done.map((j) => Math.max(0, j.updatedAt.getTime() - j.createdAt.getTime()));
  const avgWaitMs = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : 0;
  return {
    sample: done.length,
    avgWaitMs,
    failed: jobs.filter((j) => j.status === 'failed').length,
  };
}
