-- A6.1 — optional face/edge defaults stored per catalog row (JSON text).
ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "placementDefaults" TEXT;
