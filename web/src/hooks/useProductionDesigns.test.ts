import { describe, expect, it } from 'vitest';
import { productionDesignLinksWorkOrder } from './useProductionDesigns';

describe('productionDesignLinksWorkOrder', () => {
  it('matches primary or scoped sibling', () => {
    const pd = {
      workOrderId: 'wo-1',
      workOrders: [
        { id: 'wo-1', state: 'draft', notes: null, scopeId: 'a', scopeName: 'A' },
        { id: 'wo-2', state: 'draft', notes: 'B', scopeId: 'b', scopeName: 'B' },
      ],
    };
    expect(productionDesignLinksWorkOrder(pd, 'wo-1')).toBe(true);
    expect(productionDesignLinksWorkOrder(pd, 'wo-2')).toBe(true);
    expect(productionDesignLinksWorkOrder(pd, 'wo-3')).toBe(false);
    expect(productionDesignLinksWorkOrder(pd, null)).toBe(false);
  });
});
