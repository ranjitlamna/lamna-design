-- 2026-05-07: edit-lock + design templates flag.
ALTER TABLE "Design"
  ADD COLUMN "lockedByUserId"      TEXT,
  ADD COLUMN "lockedAt"            TIMESTAMP(3),
  ADD COLUMN "isTemplate"          BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "templateThumbUrl"    TEXT,
  ADD COLUMN "templateDescription" TEXT;

CREATE INDEX "Design_orgId_isTemplate_idx" ON "Design"("orgId", "isTemplate");
