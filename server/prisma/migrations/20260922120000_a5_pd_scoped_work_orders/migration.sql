-- A5-PD: N scoped work orders on one ProductionDesign.
-- Keep ProductionDesign.workOrderId unique as the primary pointer.
-- Extra named-scope WOs link via WorkOrder.productionDesignId (N:1).

ALTER TABLE "WorkOrder" ADD COLUMN "productionDesignId" TEXT;

CREATE INDEX "WorkOrder_productionDesignId_idx" ON "WorkOrder"("productionDesignId");

ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_productionDesignId_fkey"
  FOREIGN KEY ("productionDesignId") REFERENCES "ProductionDesign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "WorkOrder" AS wo
SET "productionDesignId" = pd.id
FROM "ProductionDesign" AS pd
WHERE pd."workOrderId" = wo.id;
