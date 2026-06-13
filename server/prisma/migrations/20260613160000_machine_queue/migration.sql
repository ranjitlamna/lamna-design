-- S2M machine queue (Phase B4)
CREATE TABLE "MachineQueue" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "stationKind" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "claimedByUserId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "payloadJson" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MachineQueue_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MachineQueue_orgId_stationKind_status_priority_idx" ON "MachineQueue"("orgId", "stationKind", "status", "priority");
CREATE INDEX "MachineQueue_workOrderId_idx" ON "MachineQueue"("workOrderId");

ALTER TABLE "MachineQueue" ADD CONSTRAINT "MachineQueue_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MachineQueue" ADD CONSTRAINT "MachineQueue_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
