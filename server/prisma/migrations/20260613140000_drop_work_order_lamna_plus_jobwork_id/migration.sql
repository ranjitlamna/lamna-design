-- Design releases link to LamnaPlus Projects only; Jobworks are a separate partner channel.
ALTER TABLE "WorkOrder" DROP COLUMN IF EXISTS "lamnaPlusJobworkId";
