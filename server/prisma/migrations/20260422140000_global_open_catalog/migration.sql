-- Open catalog: shared taxonomy + catalog rows visible to every org.

CREATE TABLE "GlobalCatalogSettings" (
    "id" TEXT NOT NULL,
    "catalogTaxonomy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GlobalCatalogSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "GlobalCatalogSettings" ("id", "updatedAt") VALUES ('default', CURRENT_TIMESTAMP);

UPDATE "GlobalCatalogSettings"
SET
    "catalogTaxonomy" = (
        SELECT o."catalogTaxonomy"
        FROM "Org" o
        WHERE o."catalogTaxonomy" IS NOT NULL
        ORDER BY o."updatedAt" DESC
        LIMIT 1
    ),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'default'
  AND EXISTS (SELECT 1 FROM "Org" o2 WHERE o2."catalogTaxonomy" IS NOT NULL);

ALTER TABLE "CatalogItem" DROP CONSTRAINT "CatalogItem_orgId_fkey";

ALTER TABLE "CatalogItem" ALTER COLUMN "orgId" DROP NOT NULL;

UPDATE "CatalogItem" SET "orgId" = NULL;

ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Org" DROP COLUMN IF EXISTS "catalogTaxonomy";
