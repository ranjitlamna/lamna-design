-- BI-C3: SalesChannel + per-design/project channel + catalog item overrides.
CREATE TABLE "SalesChannel" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "regionCode" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesChannel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SalesChannel_orgId_slug_key" ON "SalesChannel"("orgId", "slug");
CREATE INDEX "SalesChannel_orgId_idx" ON "SalesChannel"("orgId");

ALTER TABLE "SalesChannel" ADD CONSTRAINT "SalesChannel_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Project" ADD COLUMN "salesChannelId" TEXT;
ALTER TABLE "Project" ADD CONSTRAINT "Project_salesChannelId_fkey" FOREIGN KEY ("salesChannelId") REFERENCES "SalesChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Design" ADD COLUMN "salesChannelId" TEXT;
ALTER TABLE "Design" ADD CONSTRAINT "Design_salesChannelId_fkey" FOREIGN KEY ("salesChannelId") REFERENCES "SalesChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CatalogItem" ADD COLUMN "channelOverrides" JSONB;
