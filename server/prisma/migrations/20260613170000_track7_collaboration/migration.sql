-- Track 7 — share token revocation + comment factory/scene anchors

ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "sceneId" TEXT;
ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "cameraJson" TEXT;
ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "threadId" TEXT;
ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "anchorCutlistPanel" TEXT;
ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "anchorWorkOrderId" TEXT;

CREATE TABLE IF NOT EXISTS "ShareTokenRevocation" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareTokenRevocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ShareTokenRevocation_tokenHash_key" ON "ShareTokenRevocation"("tokenHash");
CREATE INDEX IF NOT EXISTS "ShareTokenRevocation_designId_idx" ON "ShareTokenRevocation"("designId");
