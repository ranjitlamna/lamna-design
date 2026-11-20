-- AlterTable
ALTER TABLE "User" ADD COLUMN "defaultBusinessUnitId" TEXT;

-- CreateTable
CREATE TABLE "BusinessUnit" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OemPartner" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "machineSerial" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "businessUnitId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OemPartner_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Project" ADD COLUMN "businessUnitId" TEXT;

-- AlterTable
ALTER TABLE "CatalogItem" ADD COLUMN "ownerUserId" TEXT;
ALTER TABLE "CatalogItem" ADD COLUMN "businessUnitId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "BusinessUnit_orgId_slug_key" ON "BusinessUnit"("orgId", "slug");
CREATE INDEX "BusinessUnit_orgId_idx" ON "BusinessUnit"("orgId");
CREATE INDEX "OemPartner_orgId_idx" ON "OemPartner"("orgId");
CREATE INDEX "User_defaultBusinessUnitId_idx" ON "User"("defaultBusinessUnitId");
CREATE INDEX "Project_businessUnitId_idx" ON "Project"("businessUnitId");
CREATE INDEX "CatalogItem_ownerUserId_idx" ON "CatalogItem"("ownerUserId");
CREATE INDEX "CatalogItem_businessUnitId_idx" ON "CatalogItem"("businessUnitId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_defaultBusinessUnitId_fkey" FOREIGN KEY ("defaultBusinessUnitId") REFERENCES "BusinessUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BusinessUnit" ADD CONSTRAINT "BusinessUnit_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OemPartner" ADD CONSTRAINT "OemPartner_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OemPartner" ADD CONSTRAINT "OemPartner_businessUnitId_fkey" FOREIGN KEY ("businessUnitId") REFERENCES "BusinessUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_businessUnitId_fkey" FOREIGN KEY ("businessUnitId") REFERENCES "BusinessUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_businessUnitId_fkey" FOREIGN KEY ("businessUnitId") REFERENCES "BusinessUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- K7 backfill: personal SKUs inherit CustomModule.authorId
UPDATE "CatalogItem" AS c
SET "ownerUserId" = cm."authorId"
FROM "CustomModule" AS cm
WHERE c."customModuleId" = cm."id" AND c."ownerUserId" IS NULL;
