import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors.js';
import { assertDesignContentWritable, parseWorkflowLock } from './workflow-lock.js';

describe('workflow lock', () => {
  it('parses only review and print', () => {
    expect(parseWorkflowLock('review')).toBe('review');
    expect(parseWorkflowLock('print')).toBe('print');
    expect(parseWorkflowLock(null)).toBeNull();
    expect(parseWorkflowLock('edit')).toBeNull();
  });

  it('blocks content writes while locked and allows an open file', () => {
    expect(() => assertDesignContentWritable({ workflowLock: null })).not.toThrow();
    expect(() => assertDesignContentWritable({})).not.toThrow();
    try {
      assertDesignContentWritable({ workflowLock: 'review' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(423);
      expect((err as HttpError).code).toBe('WORKFLOW_LOCKED');
      expect((err as HttpError).message).toContain('review');
    }
  });
});
