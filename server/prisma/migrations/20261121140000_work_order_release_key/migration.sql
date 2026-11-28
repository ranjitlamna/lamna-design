-- One persisted reservation per org, design, revision and scope.
ALTER TABLE "WorkOrder" ADD COLUMN "releaseKey" TEXT;

CREATE UNIQUE INDEX "WorkOrder_releaseKey_key" ON "WorkOrder"("releaseKey");
