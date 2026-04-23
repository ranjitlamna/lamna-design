-- Infurnia-style: catalog SKU can reference an org-authored CustomModule for cutlist geometry.

ALTER TABLE "CatalogItem" ADD COLUMN "customModuleId" TEXT;

CREATE INDEX "CatalogItem_customModuleId_idx" ON "CatalogItem"("customModuleId");

ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_customModuleId_fkey" FOREIGN KEY ("customModuleId") REFERENCES "CustomModule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
