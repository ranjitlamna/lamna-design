/**
 * Data migration: legacy single-blob `Design` rows -> new hybrid schema
 * (Org / User / Project / Design / DesignVersion).
 *
 * Run AFTER applying the new Prisma migration:
 *   npm -w server run prisma:deploy
 *   npm -w server run data:migrate-hybrid
 *
 * The script is idempotent: it skips designs that already have a
 * `currentVersionId`. It uses a synthetic Org per legacy `userId`
 * (Org id = `legacy-org-<userId>`) so existing data is preserved.
 */
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

async function ensureLegacyOrgAndUser(userId: number) {
  const orgId = `legacy-org-${userId}`;
  const userIdStr = `legacy-user-${userId}`;
  await prisma.org.upsert({
    where: { id: orgId },
    create: { id: orgId, name: `Legacy Org ${userId}` },
    update: {},
  });
  await prisma.user.upsert({
    where: { id: userIdStr },
    create: { id: userIdStr, orgId, fullName: `Legacy User ${userId}`, roles: 'admin' },
    update: { orgId },
  });
  return { orgId, userId: userIdStr };
}

async function migrateDesigns() {
  // Use raw SQL to read pre-migration columns (the new schema may have renamed/dropped them).
  const rows = await prisma.$queryRawUnsafe<{
    id: string;
    userId: number;
    name: string;
    space: string;
    createdAt: Date;
    updatedAt: Date;
    currentVersionId: string | null;
  }[]>(
    `SELECT id, userId, name, space, createdAt, updatedAt, currentVersionId FROM Design`
  );

  let migrated = 0;
  for (const row of rows) {
    if (row.currentVersionId) continue;

    const { orgId, userId } = await ensureLegacyOrgAndUser(row.userId);
    const versionId = randomUUID();

    // Wrap legacy single-room `space` into a DesignState.
    let state: unknown;
    try {
      const parsed = JSON.parse(row.space);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.rooms)) {
        state = parsed; // already a DesignState
      } else {
        state = { designName: row.name, rooms: [parsed] };
      }
    } catch {
      state = { designName: row.name, rooms: [] };
    }

    await prisma.$transaction([
      prisma.design.update({
        where: { id: row.id },
        data: { orgId },
      }),
      prisma.designVersion.create({
        data: {
          id: versionId,
          designId: row.id,
          revision: 1,
          state: JSON.stringify(state),
          authorId: userId,
          message: 'Initial migration from legacy blob',
        },
      }),
      prisma.design.update({
        where: { id: row.id },
        data: { currentVersionId: versionId },
      }),
    ]);
    migrated += 1;
  }
  return migrated;
}

async function migrateCustomModules() {
  const rows = await prisma.$queryRawUnsafe<{
    id: string;
    userId: number;
    name: string;
  }[]>(`SELECT id, userId, name FROM CustomModule`);
  let migrated = 0;
  for (const row of rows) {
    const { orgId, userId } = await ensureLegacyOrgAndUser(row.userId);
    await prisma.customModule.update({
      where: { id: row.id },
      data: { orgId, authorId: userId },
    });
    migrated += 1;
  }
  return migrated;
}

async function main() {
  // eslint-disable-next-line no-console
  console.log('Starting hybrid data migration...');
  const designs = await migrateDesigns();
  const customModules = await migrateCustomModules();
  // eslint-disable-next-line no-console
  console.log(`Migrated ${designs} designs, ${customModules} custom modules`);
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
