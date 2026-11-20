import { describe, expect, it } from 'vitest';
import { shouldRepublishExistingWo } from './production-design-republish.js';

describe('shouldRepublishExistingWo (P1)', () => {
  it('is false when no WO is linked', () => {
    expect(shouldRepublishExistingWo({ workOrderId: null }, { workOrderId: 'wo-1' })).toBe(false);
  });

  it('is false when body omits workOrderId (legacy reject path)', () => {
    expect(shouldRepublishExistingWo({ workOrderId: 'wo-1' }, {})).toBe(false);
  });

  it('is true when body workOrderId matches the linked WO', () => {
    expect(shouldRepublishExistingWo({ workOrderId: 'wo-1' }, { workOrderId: 'wo-1' })).toBe(true);
  });

  it('is false when body targets a different WO', () => {
    expect(shouldRepublishExistingWo({ workOrderId: 'wo-1' }, { workOrderId: 'wo-2' })).toBe(false);
  });

  it('is true when body targets a scoped sibling WO', () => {
    expect(
      shouldRepublishExistingWo(
        { workOrderId: 'wo-1', scopedWorkOrderIds: ['wo-2'] },
        { workOrderId: 'wo-2' }
      )
    ).toBe(true);
  });
});
