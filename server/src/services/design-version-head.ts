import type { Prisma } from '@prisma/client';

/** Allocate the next revision only after any editor or socket writer has committed. */
export async function lockDesignVersionHead(tx: Prisma.TransactionClient, orgId: string, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "Design" WHERE "id" = ${id} AND "orgId" = ${orgId} FOR UPDATE`;
  return tx.design.findFirst({ where: { id, orgId }, include: { currentVersion: true } });
}
