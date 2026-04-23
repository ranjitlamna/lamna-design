-- Phase C: org catalog/vendor settings, catalog channel/region/price, webhooks
ALTER TABLE "Org" ADD COLUMN "orgSettings" TEXT;

ALTER TABLE "CatalogItem" ADD COLUMN "catalogChannels" TEXT;
ALTER TABLE "CatalogItem" ADD COLUMN "catalogRegions" TEXT;
ALTER TABLE "CatalogItem" ADD COLUMN "listPrice" DOUBLE PRECISION;

CREATE TABLE "WebhookSubscription" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "events" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebhookSubscription_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WebhookSubscription_orgId_idx" ON "WebhookSubscription"("orgId");

ALTER TABLE "WebhookSubscription" ADD CONSTRAINT "WebhookSubscription_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
