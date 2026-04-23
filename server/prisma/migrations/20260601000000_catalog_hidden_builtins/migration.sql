-- Track built-in catalog items hidden platform-wide.
ALTER TABLE "GlobalCatalogSettings" ADD COLUMN "hiddenBuiltIns" TEXT;
