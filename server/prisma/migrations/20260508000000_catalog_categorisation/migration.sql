-- WS-MOD-CAT-1 — add deep categorisation columns to CatalogItem so the
-- expanded built-in library (~430 items) and org-uploaded SKUs can be
-- browsed by category + sub-category in the catalog panel.

ALTER TABLE "CatalogItem"
  ADD COLUMN "category" TEXT,
  ADD COLUMN "subCategory" TEXT;

-- Helpful for the catalog browser sidebar filter ("show all kitchen-base").
CREATE INDEX "CatalogItem_orgId_category_idx" ON "CatalogItem"("orgId", "category");
