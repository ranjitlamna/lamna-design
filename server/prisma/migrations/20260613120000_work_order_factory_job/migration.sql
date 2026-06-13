-- B2: factory release correlation id + Plus jobwork link
ALTER TABLE "WorkOrder" ADD COLUMN "factoryJobId" TEXT;
ALTER TABLE "WorkOrder" ADD COLUMN "lamnaPlusJobworkId" TEXT;

CREATE UNIQUE INDEX "WorkOrder_factoryJobId_key" ON "WorkOrder"("factoryJobId");
