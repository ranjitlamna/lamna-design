-- BI-P2: ProductionDesign gate before work orders (optional env-enforced WO create).

CREATE TABLE "ProductionDesign" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "designVersionId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'shared',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "workOrderId" TEXT,
    "createdByUserId" TEXT,
    "verifiedByUserId" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductionDesign_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductionDesign_workOrderId_key" ON "ProductionDesign"("workOrderId");

CREATE INDEX "ProductionDesign_orgId_status_idx" ON "ProductionDesign"("orgId", "status");
CREATE INDEX "ProductionDesign_designId_status_idx" ON "ProductionDesign"("designId", "status");

ALTER TABLE "ProductionDesign" ADD CONSTRAINT "ProductionDesign_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductionDesign" ADD CONSTRAINT "ProductionDesign_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductionDesign" ADD CONSTRAINT "ProductionDesign_designVersionId_fkey" FOREIGN KEY ("designVersionId") REFERENCES "DesignVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductionDesign" ADD CONSTRAINT "ProductionDesign_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
