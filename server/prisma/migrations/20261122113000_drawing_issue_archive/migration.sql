CREATE TABLE "DrawingIssue" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "versionId" TEXT NOT NULL REFERENCES "DesignVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "issuedBy" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sha256" TEXT NOT NULL,
  "pageCount" INTEGER NOT NULL,
  "pdf" BYTEA NOT NULL
);
CREATE INDEX "DrawingIssue_versionId_issuedAt_idx" ON "DrawingIssue"("versionId", "issuedAt");
