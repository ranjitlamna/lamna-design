-- Infurnia-style catalog foundation: brands, domain, SKU metadata, group slug, sort, price-field support (stored in existing JSON matrix).

CREATE TABLE "CatalogBrand" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogBrand_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CatalogBrand_slug_key" ON "CatalogBrand"("slug");

ALTER TABLE "CatalogItem" ADD COLUMN "domain" TEXT NOT NULL DEFAULT 'module';
ALTER TABLE "CatalogItem" ADD COLUMN "brandId" TEXT;
ALTER TABLE "CatalogItem" ADD COLUMN "skuCode" TEXT;
ALTER TABLE "CatalogItem" ADD COLUMN "description" TEXT;
ALTER TABLE "CatalogItem" ADD COLUMN "catalogGroupSlug" TEXT;
ALTER TABLE "CatalogItem" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "CatalogBrand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "CatalogItem_domain_idx" ON "CatalogItem"("domain");
