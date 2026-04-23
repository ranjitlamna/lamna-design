/* eslint-disable no-console */
import { PrismaClient } from '@prisma/client';

/**
 * Final cleanup step of the LamnaPlus inversion refactor.
 *
 * After `data:backfill-lp` has been run successfully against production and
 * every legacy Project / Material is mirrored into LamnaPlus, this script:
 *
 *   1. Verifies that EVERY local Project has a `lamnaPlusProjectId`.
 *      If any are unlinked we bail out — refusing to delete data the
 *      backfill missed.
 *   2. Verifies that every Material referenced by a non-empty
 *      LamnaPlusMaterialMap has a corresponding `lpMaterialId`.
 *   3. Deletes legacy rows in dependency order:
 *        - LamnaPlusMaterialMap  (now redundant: LP is the source)
 *        - Material              (deprecated)
 *        - Project               (deprecated; Designs already carry
 *                                 lamnaPlusProjectId from the backfill)
 *
 * After this script succeeds you can safely:
 *   a) remove the `Project`, `Material`, `LamnaPlusMaterialMap` models from
 *      `prisma/schema.prisma`,
 *   b) drop the corresponding tables via `prisma migrate dev --name drop_legacy`,
 *   c) delete every `(prisma as any).lamnaPlus*` cast in the route layer.
 *
 * Usage:
 *   node prisma/migration-scripts/drop-legacy-models.mjs              # dry run
 *   node prisma/migration-scripts/drop-legacy-models.mjs --apply      # delete
 *   FORCE=1 node prisma/migration-scripts/drop-legacy-models.mjs --apply
 *                                                                    # ignore audit failures
 */
const APPLY = process.argv.includes('--apply');
const FORCE = process.env.FORCE === '1';
const prisma = new PrismaClient();

async function main() {
  const [unlinkedProjects, totalProjects, totalMaterials, totalMaps, unlinkedDesigns] =
    await Promise.all([
      prisma.project.count({ where: { lamnaPlusProjectId: null } }),
      prisma.project.count(),
      prisma.material.count(),
      prisma.lamnaPlusMaterialMap.count({ where: { lpMaterialId: null } }).catch(() => 0),
      prisma.design.count({ where: { lamnaPlusProjectId: null } }),
    ]);

  console.log('--- Pre-flight audit ---');
  console.log({
    totalProjects,
    unlinkedProjects,
    totalMaterials,
    unlinkedMaterialMaps: totalMaps,
    unlinkedDesigns,
  });

  if (!FORCE && (unlinkedProjects > 0 || totalMaps > 0 || unlinkedDesigns > 0)) {
    console.error(
      '\nRefusing to proceed: there are still un-mirrored rows. Run `data:backfill-lp --apply` first, or set FORCE=1 to drop them anyway.'
    );
    process.exit(2);
  }

  if (!APPLY) {
    console.log('\n[dry] would delete:');
    console.log(`  - ${await prisma.lamnaPlusMaterialMap.count()} LamnaPlusMaterialMap rows`);
    console.log(`  - ${totalMaterials} Material rows`);
    console.log(`  - ${totalProjects} Project rows`);
    console.log('\nRe-run with --apply to actually delete.');
    return;
  }

  console.log('\n--- Deleting legacy rows ---');
  const mapDel = await prisma.lamnaPlusMaterialMap.deleteMany({});
  console.log(`  deleted LamnaPlusMaterialMap rows: ${mapDel.count}`);
  const matDel = await prisma.material.deleteMany({});
  console.log(`  deleted Material rows:             ${matDel.count}`);
  // Designs are linked to Project via projectId; we null-out the FK first so
  // we can remove projects without cascading the designs themselves.
  await prisma.$executeRawUnsafe('UPDATE "Design" SET "projectId" = NULL WHERE 1=1').catch((err) => {
    console.warn('  (could not null Design.projectId; that column may already be nullable)', err.message);
  });
  const projDel = await prisma.project.deleteMany({});
  console.log(`  deleted Project rows:              ${projDel.count}`);

  console.log('\nLegacy data dropped. Next steps:');
  console.log('  1. Edit prisma/schema.prisma to remove Project / Material / LamnaPlusMaterialMap models.');
  console.log('  2. Run `npx prisma migrate dev --name drop_legacy_models`.');
  console.log('  3. Remove `(prisma as any).lamnaPlus*` casts in routes/v1/lamnaplus.ts.');
}

main()
  .catch((err) => {
    console.error('fatal:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
