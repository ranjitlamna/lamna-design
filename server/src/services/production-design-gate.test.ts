import { describe, expect, it } from 'vitest';
import { validateWorkOrderProductionDesignGate } from './production-design-gate.js';

describe('validateWorkOrderProductionDesignGate', () => {
  it('requires productionDesignId when the hardening flag is enabled', () => {
    expect(
      validateWorkOrderProductionDesignGate({
        requireProductionDesign: true,
        requestedDesignId: 'design-1',
      })
    ).toContain('productionDesignId is required');
  });

  it('allows flag-off direct work order creation without a production design', () => {
    expect(
      validateWorkOrderProductionDesignGate({
        requireProductionDesign: false,
        requestedDesignId: 'design-1',
      })
    ).toBeNull();
  });

  it('accepts a pending unlinked production design for the requested design', () => {
    expect(
      validateWorkOrderProductionDesignGate({
        requireProductionDesign: true,
        requestedDesignId: 'design-1',
        requestedProductionDesignId: 'pd-1',
        productionDesign: {
          designId: 'design-1',
          status: 'pending',
          workOrderId: null,
        },
      })
    ).toBeNull();
  });

  it('rejects mismatched, linked, or already verified production designs', () => {
    expect(
      validateWorkOrderProductionDesignGate({
        requireProductionDesign: true,
        requestedDesignId: 'design-1',
        requestedProductionDesignId: 'pd-1',
        productionDesign: { designId: 'design-2', status: 'pending', workOrderId: null },
      })
    ).toContain('requested designId');

    expect(
      validateWorkOrderProductionDesignGate({
        requireProductionDesign: true,
        requestedDesignId: 'design-1',
        requestedProductionDesignId: 'pd-1',
        productionDesign: { designId: 'design-1', status: 'pending', workOrderId: 'wo-1' },
      })
    ).toContain('already has a linked work order');

    expect(
      validateWorkOrderProductionDesignGate({
        requireProductionDesign: true,
        requestedDesignId: 'design-1',
        requestedProductionDesignId: 'pd-1',
        productionDesign: { designId: 'design-1', status: 'verified', workOrderId: null },
      })
    ).toContain('pending verification');
  });
});
