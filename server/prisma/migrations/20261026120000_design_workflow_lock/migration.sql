-- Review/print workflow lock. Separate from the advisory edit lock.
ALTER TABLE "Design"
  ADD COLUMN "workflowLock"           TEXT,
  ADD COLUMN "workflowLockedByUserId" TEXT,
  ADD COLUMN "workflowLockedAt"       TIMESTAMP(3);
