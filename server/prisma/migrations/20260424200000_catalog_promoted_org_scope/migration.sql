-- BI-C4 — personal custom-module catalog rows can be promoted to org-wide visibility.
ALTER TABLE "CatalogItem" ADD COLUMN "promotedToOrgCatalog" BOOLEAN NOT NULL DEFAULT false;
