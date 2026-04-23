/**
 * WS-P2-14 — **OPTIONAL** materialiser for the built-in cabinet + decor
 * library.
 *
 * The catalogue is now open: `GET /v1/catalog` always returns the ~430
 * built-in items merged with org rows, so no seeding is required for
 * shipping designers the full library. Run this script *only* when an
 * org wants to fork built-ins into their own editable `CatalogItem`
 * rows (e.g. to tweak names, set channel pricing, attach a GLB, restrict
 * regions). Idempotent: re-running upserts existing rows by stable id.
 *
 * Usage:
 *   npx tsx server/scripts/seed-default-cabinets.ts <orgId>
 */
import { DECOR_SEED, defaultCabinetLibrary } from '@lamna/parametric';
import { prisma } from '../src/db.js';

interface SeedRow {
  stableId: string;
  name: string;
  type: string;
  defaultWidth: number;
  defaultHeight: number;
  defaultDepth: number;
  defaultThick: number;
  defaultShelves: number;
  defaultDrawers: number;
  category: string | null;
  subCategory: string | null;
}

async function main(): Promise<void> {
  const orgId = process.argv[2];
  if (!orgId) {
    console.error('Usage: tsx scripts/seed-default-cabinets.ts <orgId>');
    process.exit(1);
  }

  const rows: SeedRow[] = [
    // Cabinets — kitchen, wardrobe, TV, pantry, bath, entry.
    ...defaultCabinetLibrary().map((it) => ({
      stableId: `lib_${orgId}_${it.id}`,
      name: it.name,
      type: it.type,
      defaultWidth: it.defaultWidth,
      defaultHeight: it.defaultHeight,
      defaultDepth: it.defaultDepth,
      defaultThick: it.defaultThick,
      defaultShelves: it.defaultShelves,
      defaultDrawers: it.defaultDrawers,
      category: it.category,
      subCategory: it.subCategory,
    })),
    // Decor + appliance seed (only those with a stable id slug).
    ...DECOR_SEED.filter((d) => !!d.id).map((d) => ({
      stableId: `lib_${orgId}_${(d.id ?? '').replace(/^built-in:/, '')}`,
      name: d.name,
      type: d.type,
      defaultWidth: d.defaultWidth,
      defaultHeight: d.defaultHeight,
      defaultDepth: d.defaultDepth,
      defaultThick: d.defaultThick,
      defaultShelves: d.defaultShelves,
      defaultDrawers: d.defaultDrawers,
      category: d.category ?? null,
      subCategory: null,
    })),
  ];

  let upserts = 0;
  for (const r of rows) {
    await prisma.catalogItem.upsert({
      where: { id: r.stableId },
      create: {
        id: r.stableId,
        orgId,
        name: r.name,
        type: r.type,
        defaultWidth: r.defaultWidth,
        defaultHeight: r.defaultHeight,
        defaultDepth: r.defaultDepth,
        defaultThick: r.defaultThick,
        defaultShelves: r.defaultShelves,
        defaultDrawers: r.defaultDrawers,
        category: r.category,
        subCategory: r.subCategory,
      },
      update: {
        name: r.name,
        defaultWidth: r.defaultWidth,
        defaultHeight: r.defaultHeight,
        defaultDepth: r.defaultDepth,
        defaultThick: r.defaultThick,
        defaultShelves: r.defaultShelves,
        defaultDrawers: r.defaultDrawers,
        category: r.category,
        subCategory: r.subCategory,
      },
    });
    upserts++;
  }
  console.log(`Seeded ${upserts} catalog items (${rows.length - DECOR_SEED.filter((d) => !!d.id).length} cabinets + ${DECOR_SEED.filter((d) => !!d.id).length} decor/appliance) into org ${orgId}.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
