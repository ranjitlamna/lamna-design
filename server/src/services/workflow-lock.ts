import { HttpError } from '../errors.js';

/** Hard freeze reason. Not the advisory concurrent edit lock. */
export type WorkflowLockReason = 'review' | 'print';

export function parseWorkflowLock(value: unknown): WorkflowLockReason | null {
  return value === 'review' || value === 'print' ? value : null;
}

export function workflowLockHttpError(reason: WorkflowLockReason): HttpError {
  return new HttpError(
    423,
    'WORKFLOW_LOCKED',
    `Design is locked for ${reason}. Unlock it before editing.`
  );
}

/** Reject a design-content write while a review/print lock is held. */
export function assertDesignContentWritable(design: { workflowLock?: string | null }): void {
  const reason = parseWorkflowLock(design.workflowLock);
  if (reason) throw workflowLockHttpError(reason);
}
