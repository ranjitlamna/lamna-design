-- Persist design revision labels, published cabinet parameters and vector signatures on upgraded and fresh databases.
ALTER TABLE "DesignVersion" ADD COLUMN IF NOT EXISTS "versionLabel" TEXT;
ALTER TABLE "CustomModule" ADD COLUMN IF NOT EXISTS "parameters" TEXT;
ALTER TABLE "CatalogItem"
  ADD COLUMN IF NOT EXISTS "moduleParametersJson" TEXT,
  ADD COLUMN IF NOT EXISTS "publishedCutlistJson" TEXT,
  ADD COLUMN IF NOT EXISTS "publishedPanelsRawJson" TEXT;
ALTER TABLE "QuoteAcceptance"
  ADD COLUMN IF NOT EXISTS "signatureSvg" TEXT,
  ALTER COLUMN "signaturePng" DROP NOT NULL;
