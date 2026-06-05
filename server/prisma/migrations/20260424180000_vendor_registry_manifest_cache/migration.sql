-- BI-C2: signed remote vendor pack registry (global verified manifest cache).
CREATE TABLE "VendorRegistryManifestCache" (
    "packFile" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "etag" TEXT,
    "payload" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,

    CONSTRAINT "VendorRegistryManifestCache_pkey" PRIMARY KEY ("packFile")
);

CREATE INDEX "VendorRegistryManifestCache_checkedAt_idx" ON "VendorRegistryManifestCache"("checkedAt");
