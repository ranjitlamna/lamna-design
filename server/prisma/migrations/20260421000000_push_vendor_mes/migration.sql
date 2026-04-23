-- WS-D-26 / WS-P2-13 / WS-P2-20 — VAPID push subs, vendor pack versions, MES usage ledger.
-- Idempotent: safe to apply on top of `20260420010000_init_postgres` whether
-- those tables already exist (e.g. via earlier `prisma db push --force-reset`)
-- or not.

-- ---------------------------------------------------------------------------
-- WebPushSubscription
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "WebPushSubscription" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "authKey" TEXT NOT NULL,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    CONSTRAINT "WebPushSubscription_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WebPushSubscription_endpoint_key"
    ON "WebPushSubscription"("endpoint");
CREATE INDEX IF NOT EXISTS "WebPushSubscription_userId_idx"
    ON "WebPushSubscription"("userId");
CREATE INDEX IF NOT EXISTS "WebPushSubscription_orgId_idx"
    ON "WebPushSubscription"("orgId");

-- ---------------------------------------------------------------------------
-- VendorPackVersion
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "VendorPackVersion" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "vendor" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "etag" TEXT,
    "payload" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VendorPackVersion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "VendorPackVersion_orgId_vendor_packId_version_key"
    ON "VendorPackVersion"("orgId", "vendor", "packId", "version");
CREATE INDEX IF NOT EXISTS "VendorPackVersion_orgId_vendor_active_idx"
    ON "VendorPackVersion"("orgId", "vendor", "active");
CREATE INDEX IF NOT EXISTS "VendorPackVersion_orgId_syncedAt_idx"
    ON "VendorPackVersion"("orgId", "syncedAt");

-- ---------------------------------------------------------------------------
-- MesUsageRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "MesUsageRecord" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subjectId" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unitCost" DOUBLE PRECISION,
    "meta" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MesUsageRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MesUsageRecord_orgId_kind_recordedAt_idx"
    ON "MesUsageRecord"("orgId", "kind", "recordedAt");
CREATE INDEX IF NOT EXISTS "MesUsageRecord_orgId_recordedAt_idx"
    ON "MesUsageRecord"("orgId", "recordedAt");
