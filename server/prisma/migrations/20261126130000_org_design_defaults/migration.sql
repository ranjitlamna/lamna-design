CREATE TABLE "OrgDesignDefault" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "settings" JSONB NOT NULL
);
CREATE INDEX "OrgDesignDefault_orgId_createdAt_idx" ON "OrgDesignDefault"("orgId", "createdAt");
