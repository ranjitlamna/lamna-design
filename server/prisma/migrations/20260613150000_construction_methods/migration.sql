-- B3 — org-scoped construction method library + per module-type defaults.

CREATE TABLE "ConstructionMethod" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "carcassMaterial" TEXT NOT NULL,
    "backMaterial" TEXT NOT NULL,
    "edgebandSpecJson" TEXT NOT NULL,
    "hardwareJson" TEXT NOT NULL,
    "machiningDefaultsJson" TEXT NOT NULL,
    "isOrgDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConstructionMethod_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConstructionMethodTypeDefault" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "moduleType" TEXT NOT NULL,
    "constructionMethodId" TEXT NOT NULL,

    CONSTRAINT "ConstructionMethodTypeDefault_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ConstructionMethod_orgId_idx" ON "ConstructionMethod"("orgId");

CREATE INDEX "ConstructionMethodTypeDefault_orgId_idx" ON "ConstructionMethodTypeDefault"("orgId");
CREATE INDEX "ConstructionMethodTypeDefault_constructionMethodId_idx" ON "ConstructionMethodTypeDefault"("constructionMethodId");

CREATE UNIQUE INDEX "ConstructionMethodTypeDefault_orgId_moduleType_key" ON "ConstructionMethodTypeDefault"("orgId", "moduleType");

ALTER TABLE "ConstructionMethod" ADD CONSTRAINT "ConstructionMethod_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ConstructionMethodTypeDefault" ADD CONSTRAINT "ConstructionMethodTypeDefault_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ConstructionMethodTypeDefault" ADD CONSTRAINT "ConstructionMethodTypeDefault_constructionMethodId_fkey" FOREIGN KEY ("constructionMethodId") REFERENCES "ConstructionMethod"("id") ON DELETE CASCADE ON UPDATE CASCADE;
