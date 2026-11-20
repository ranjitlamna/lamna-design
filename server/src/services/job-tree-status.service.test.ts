import { describe, expect, it } from 'vitest';
import {
  panelCutRatio,
  resolveModuleJobStatus,
  resolveWorkOrderJobStatus,
} from './job-tree-status.service.js';

describe('job-tree-status.service', () => {
  it('maps work order states and cut coverage', () => {
    expect(resolveWorkOrderJobStatus('draft', 0)).toBe('pushed');
    expect(resolveWorkOrderJobStatus('cutting', 0)).toBe('pushed');
    expect(resolveWorkOrderJobStatus('cutting', 0.5)).toBe('cut');
    expect(resolveWorkOrderJobStatus('cutting', 1)).toBe('cut');
    expect(resolveWorkOrderJobStatus('edging', 1)).toBe('cut');
    expect(resolveWorkOrderJobStatus('drilling', 1)).toBe('cut');
    expect(resolveWorkOrderJobStatus('assembly', 1)).toBe('assembled');
    expect(resolveWorkOrderJobStatus('qc', 1)).toBe('assembled');
    expect(resolveWorkOrderJobStatus('dispatch', 1)).toBe('assembled');
    expect(resolveWorkOrderJobStatus('shipped', 1)).toBe('assembled');
  });

  it('resolves module status from quote / push / WO fixtures', () => {
    expect(resolveModuleJobStatus({ hasQuote: true })).toBe('quoted');
    expect(resolveModuleJobStatus({ cutlistPushed: true })).toBe('pushed');
    expect(
      resolveModuleJobStatus({ workOrderState: 'cutting', cutRatio: 0.25 })
    ).toBe('cut');
  });

  it('computes panel cut ratio clamped to 1', () => {
    expect(panelCutRatio(3, 10)).toBeCloseTo(0.3);
    expect(panelCutRatio(12, 10)).toBe(1);
    expect(panelCutRatio(0, 0)).toBe(0);
  });
});
