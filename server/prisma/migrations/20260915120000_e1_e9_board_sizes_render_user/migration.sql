-- AlterTable
ALTER TABLE "Material" ADD COLUMN "boardSizes" TEXT;

-- AlterTable
ALTER TABLE "RenderJob" ADD COLUMN "createdByUserId" TEXT;

-- CreateIndex
CREATE INDEX "RenderJob_orgId_createdByUserId_createdAt_idx" ON "RenderJob"("orgId", "createdByUserId", "createdAt");
