export interface WorkOrderProductionDesignCandidate {
  designId: string;
  status: string;
  workOrderId: string | null;
}

export interface WorkOrderProductionDesignGateInput {
  requireProductionDesign: boolean;
  requestedDesignId: string;
  requestedProductionDesignId?: string;
  productionDesign?: WorkOrderProductionDesignCandidate | null;
}

/**
 * BI-P2: direct work-order creation can stay available, but production-design
 * hardening requires callers to pass a real pending handoff row when enabled.
 */
export function validateWorkOrderProductionDesignGate(
  input: WorkOrderProductionDesignGateInput
): string | null {
  if (input.requireProductionDesign && !input.requestedProductionDesignId) {
    return (
      'productionDesignId is required while REQUIRE_PRODUCTION_DESIGN_FOR_WO=1. ' +
      'Send the design to Production and verify the pinned Production Design before creating a work order.'
    );
  }

  const pd = input.productionDesign;
  if (!pd) return null;

  if (pd.designId !== input.requestedDesignId) {
    return 'productionDesignId does not belong to the requested designId';
  }
  if (pd.workOrderId) {
    return 'Production design already has a linked work order';
  }
  if (pd.status !== 'pending') {
    return 'Production design must be pending verification before creating a work order';
  }

  return null;
}
