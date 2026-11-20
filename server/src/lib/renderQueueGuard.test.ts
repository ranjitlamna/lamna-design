import { describe, expect, it } from 'vitest';
import { renderQueueWouldExceed, renderSlaFromJobs } from './renderQueueGuard.js';

describe('TASK-RENDER-SLA', () => {
  it('blocks when inflight at cap', () => {
    expect(renderQueueWouldExceed({ inflight: 8, maxInflight: 8 })).toBe(true);
    expect(renderQueueWouldExceed({ inflight: 2, maxInflight: 8 })).toBe(false);
  });

  it('averages wait from created→updated', () => {
    const t0 = new Date('2026-09-15T00:00:00Z');
    const t1 = new Date('2026-09-15T00:00:10Z');
    const sla = renderSlaFromJobs([{ createdAt: t0, updatedAt: t1, status: 'done' }]);
    expect(sla.avgWaitMs).toBe(10_000);
    expect(sla.sample).toBe(1);
  });
});
