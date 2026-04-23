#!/usr/bin/env node
/**
 * Seeds a curated starter catalog (~100 SKUs) into the **platform-global**
 * `CatalogItem` table (`orgId` null). Items are *idempotent* by `name`.
 *
 * Usage:
 *   node prisma/seed-scripts/seed-catalog.mjs            # apply
 *   DRY_RUN=1 node prisma/seed-scripts/seed-catalog.mjs   # preview
 *
 * Categories (matching the canonical ModuleType union in @lamna/types):
 *   base    - floor-standing carcasses (kitchen base units, sink units, drawers)
 *   wall    - wall-hung carcasses
 *   tall    - tall units (pantries, fridge housings, broom cupboards)
 *   corner  - L-shape carcasses
 *   open    - open shelving / rack units
 *   custom  - appliances, decorative items
 *
 * GLB / thumbnail URLs are intentionally left null; org admins can attach
 * GLBs via the existing /uploads pipeline. Each item ships with sensible
 * default dimensions, panel thickness, and shelves/drawers count so the
 * cutlist + nesting engines work out of the box.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

const T = 18; // standard panel thickness (mm)

/** @type {Array<{name:string, type:string, defaultWidth:number, defaultHeight:number, defaultDepth:number, defaultThick:number, defaultShelves?:number, defaultDrawers?:number}>} */
const ITEMS = [
  // ---------- KITCHEN — BASE UNITS ----------
  { name: 'Base 300 / 1 Door',       type: 'base', defaultWidth:  300, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 400 / 1 Door',       type: 'base', defaultWidth:  400, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 450 / 1 Door',       type: 'base', defaultWidth:  450, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 500 / 1 Door',       type: 'base', defaultWidth:  500, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 600 / 1 Door',       type: 'base', defaultWidth:  600, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 600 / 2 Door',       type: 'base', defaultWidth:  600, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 800 / 2 Door',       type: 'base', defaultWidth:  800, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 900 / 2 Door',       type: 'base', defaultWidth:  900, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 1000 / 2 Door',      type: 'base', defaultWidth: 1000, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 1200 / 2 Door',      type: 'base', defaultWidth: 1200, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultShelves: 1 },
  { name: 'Base 600 / 3 Drawers',    type: 'base', defaultWidth:  600, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultDrawers: 3 },
  { name: 'Base 800 / 3 Drawers',    type: 'base', defaultWidth:  800, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultDrawers: 3 },
  { name: 'Base 900 / 4 Drawers',    type: 'base', defaultWidth:  900, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultDrawers: 4 },
  { name: 'Sink Unit 800',           type: 'base', defaultWidth:  800, defaultHeight: 720, defaultDepth: 580, defaultThick: T },
  { name: 'Sink Unit 900',           type: 'base', defaultWidth:  900, defaultHeight: 720, defaultDepth: 580, defaultThick: T },
  { name: 'Sink Unit 1000',          type: 'base', defaultWidth: 1000, defaultHeight: 720, defaultDepth: 580, defaultThick: T },
  { name: 'Hob Cabinet 600',         type: 'base', defaultWidth:  600, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultDrawers: 2 },
  { name: 'Hob Cabinet 800',         type: 'base', defaultWidth:  800, defaultHeight: 720, defaultDepth: 580, defaultThick: T, defaultDrawers: 2 },
  { name: 'Carousel Corner Base 900',type: 'corner', defaultWidth:  900, defaultHeight: 720, defaultDepth: 900, defaultThick: T, defaultShelves: 1 },
  { name: 'L-Corner Base 1000',      type: 'corner', defaultWidth: 1000, defaultHeight: 720, defaultDepth: 1000, defaultThick: T, defaultShelves: 1 },

  // ---------- KITCHEN — WALL UNITS ----------
  { name: 'Wall 300 / 1 Door',       type: 'wall', defaultWidth:  300, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 400 / 1 Door',       type: 'wall', defaultWidth:  400, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 500 / 1 Door',       type: 'wall', defaultWidth:  500, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 600 / 1 Door',       type: 'wall', defaultWidth:  600, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 600 / 2 Door',       type: 'wall', defaultWidth:  600, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 800 / 2 Door',       type: 'wall', defaultWidth:  800, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 900 / 2 Door',       type: 'wall', defaultWidth:  900, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 1000 / 2 Door',      type: 'wall', defaultWidth: 1000, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall 1200 / 2 Door',      type: 'wall', defaultWidth: 1200, defaultHeight: 720, defaultDepth: 320, defaultThick: T, defaultShelves: 2 },
  { name: 'Wall Open Bridge 600',    type: 'open', defaultWidth:  600, defaultHeight: 360, defaultDepth: 320, defaultThick: T },
  { name: 'Wall Open Bridge 800',    type: 'open', defaultWidth:  800, defaultHeight: 360, defaultDepth: 320, defaultThick: T },
  { name: 'Microwave Wall 600',      type: 'wall', defaultWidth:  600, defaultHeight: 600, defaultDepth: 360, defaultThick: T },
  { name: 'Chimney Housing 900',     type: 'wall', defaultWidth:  900, defaultHeight: 720, defaultDepth: 320, defaultThick: T },

  // ---------- KITCHEN — TALL UNITS ----------
  { name: 'Pantry Tall 600',         type: 'tall', defaultWidth:  600, defaultHeight: 2100, defaultDepth: 580, defaultThick: T, defaultShelves: 4 },
  { name: 'Pantry Tall 800',         type: 'tall', defaultWidth:  800, defaultHeight: 2100, defaultDepth: 580, defaultThick: T, defaultShelves: 4 },
  { name: 'Fridge Housing 600',      type: 'tall', defaultWidth:  600, defaultHeight: 2100, defaultDepth: 600, defaultThick: T },
  { name: 'Fridge Housing 700',      type: 'tall', defaultWidth:  700, defaultHeight: 2100, defaultDepth: 650, defaultThick: T },
  { name: 'Oven Tower 600',          type: 'tall', defaultWidth:  600, defaultHeight: 2100, defaultDepth: 580, defaultThick: T, defaultDrawers: 1 },
  { name: 'Broom Cupboard 400',      type: 'tall', defaultWidth:  400, defaultHeight: 2100, defaultDepth: 580, defaultThick: T, defaultShelves: 2 },

  // ---------- WARDROBE ----------
  { name: 'Wardrobe 600 / Hanging',  type: 'tall', defaultWidth:  600, defaultHeight: 2400, defaultDepth: 600, defaultThick: T, defaultShelves: 1 },
  { name: 'Wardrobe 800 / Hanging',  type: 'tall', defaultWidth:  800, defaultHeight: 2400, defaultDepth: 600, defaultThick: T, defaultShelves: 1 },
  { name: 'Wardrobe 900 / Shelves',  type: 'tall', defaultWidth:  900, defaultHeight: 2400, defaultDepth: 600, defaultThick: T, defaultShelves: 5 },
  { name: 'Wardrobe 1000 / Drawers', type: 'tall', defaultWidth: 1000, defaultHeight: 2400, defaultDepth: 600, defaultThick: T, defaultDrawers: 4, defaultShelves: 1 },
  { name: 'Wardrobe 1200 / Combo',   type: 'tall', defaultWidth: 1200, defaultHeight: 2400, defaultDepth: 600, defaultThick: T, defaultDrawers: 3, defaultShelves: 2 },
  { name: 'Wardrobe Loft 600',       type: 'wall', defaultWidth:  600, defaultHeight: 600, defaultDepth: 600, defaultThick: T, defaultShelves: 1 },
  { name: 'Wardrobe Loft 800',       type: 'wall', defaultWidth:  800, defaultHeight: 600, defaultDepth: 600, defaultThick: T, defaultShelves: 1 },
  { name: 'Wardrobe Loft 1000',      type: 'wall', defaultWidth: 1000, defaultHeight: 600, defaultDepth: 600, defaultThick: T, defaultShelves: 1 },
  { name: 'Walk-in Corner 1000',     type: 'corner', defaultWidth: 1000, defaultHeight: 2400, defaultDepth: 1000, defaultThick: T, defaultShelves: 5 },
  { name: 'Mirror Slider 1800',      type: 'tall', defaultWidth: 1800, defaultHeight: 2400, defaultDepth: 600, defaultThick: T, defaultShelves: 4 },

  // ---------- BEDROOM ----------
  { name: 'Bedside 400 / 1 Drawer',  type: 'base', defaultWidth:  400, defaultHeight: 500, defaultDepth: 400, defaultThick: T, defaultDrawers: 1 },
  { name: 'Bedside 500 / 2 Drawer',  type: 'base', defaultWidth:  500, defaultHeight: 500, defaultDepth: 400, defaultThick: T, defaultDrawers: 2 },
  { name: 'Bedside 600 / 3 Drawer',  type: 'base', defaultWidth:  600, defaultHeight: 600, defaultDepth: 450, defaultThick: T, defaultDrawers: 3 },
  { name: 'Dresser 1200',            type: 'base', defaultWidth: 1200, defaultHeight: 800, defaultDepth: 500, defaultThick: T, defaultDrawers: 6 },
  { name: 'Dresser 1500',            type: 'base', defaultWidth: 1500, defaultHeight: 800, defaultDepth: 500, defaultThick: T, defaultDrawers: 8 },
  { name: 'Dressing Table 1200',     type: 'base', defaultWidth: 1200, defaultHeight: 750, defaultDepth: 500, defaultThick: T, defaultDrawers: 3 },

  // ---------- LIVING / TV ----------
  { name: 'TV Unit 1500',            type: 'base', defaultWidth: 1500, defaultHeight: 500, defaultDepth: 400, defaultThick: T, defaultDrawers: 2, defaultShelves: 1 },
  { name: 'TV Unit 1800',            type: 'base', defaultWidth: 1800, defaultHeight: 500, defaultDepth: 400, defaultThick: T, defaultDrawers: 2, defaultShelves: 1 },
  { name: 'TV Unit 2100',            type: 'base', defaultWidth: 2100, defaultHeight: 500, defaultDepth: 400, defaultThick: T, defaultDrawers: 3, defaultShelves: 1 },
  { name: 'TV Unit 2400',            type: 'base', defaultWidth: 2400, defaultHeight: 500, defaultDepth: 400, defaultThick: T, defaultDrawers: 3, defaultShelves: 2 },
  { name: 'TV Wall Panel 1800',      type: 'open', defaultWidth: 1800, defaultHeight: 1200, defaultDepth: 80,  defaultThick: T },
  { name: 'TV Wall Panel 2400',      type: 'open', defaultWidth: 2400, defaultHeight: 1500, defaultDepth: 80,  defaultThick: T },
  { name: 'Open Shelf 600',          type: 'open', defaultWidth:  600, defaultHeight: 1800, defaultDepth: 300, defaultThick: T, defaultShelves: 4 },
  { name: 'Open Shelf 800',          type: 'open', defaultWidth:  800, defaultHeight: 1800, defaultDepth: 300, defaultThick: T, defaultShelves: 4 },
  { name: 'Bookshelf 900 Tall',      type: 'open', defaultWidth:  900, defaultHeight: 2100, defaultDepth: 300, defaultThick: T, defaultShelves: 5 },
  { name: 'Bookshelf 1200 Tall',     type: 'open', defaultWidth: 1200, defaultHeight: 2100, defaultDepth: 300, defaultThick: T, defaultShelves: 5 },
  { name: 'Display Cabinet 800',     type: 'tall', defaultWidth:  800, defaultHeight: 1800, defaultDepth: 400, defaultThick: T, defaultShelves: 4 },
  { name: 'Console Table 1200',      type: 'base', defaultWidth: 1200, defaultHeight: 750, defaultDepth: 350, defaultThick: T, defaultDrawers: 2 },

  // ---------- BATHROOM / VANITY ----------
  { name: 'Vanity 600 / Single',     type: 'base', defaultWidth:  600, defaultHeight: 800, defaultDepth: 500, defaultThick: T, defaultDrawers: 2 },
  { name: 'Vanity 750 / Single',     type: 'base', defaultWidth:  750, defaultHeight: 800, defaultDepth: 500, defaultThick: T, defaultDrawers: 2 },
  { name: 'Vanity 900 / Single',     type: 'base', defaultWidth:  900, defaultHeight: 800, defaultDepth: 500, defaultThick: T, defaultDrawers: 2 },
  { name: 'Vanity 1200 / Double',    type: 'base', defaultWidth: 1200, defaultHeight: 800, defaultDepth: 500, defaultThick: T, defaultDrawers: 4 },
  { name: 'Mirror Cabinet 600',      type: 'wall', defaultWidth:  600, defaultHeight: 700, defaultDepth: 150, defaultThick: T, defaultShelves: 2 },
  { name: 'Mirror Cabinet 900',      type: 'wall', defaultWidth:  900, defaultHeight: 700, defaultDepth: 150, defaultThick: T, defaultShelves: 2 },

  // ---------- HOME OFFICE ----------
  { name: 'Office Desk 1200',        type: 'base', defaultWidth: 1200, defaultHeight: 750, defaultDepth: 600, defaultThick: T, defaultDrawers: 2 },
  { name: 'Office Desk 1500',        type: 'base', defaultWidth: 1500, defaultHeight: 750, defaultDepth: 600, defaultThick: T, defaultDrawers: 3 },
  { name: 'Pedestal 3 Drawer',       type: 'base', defaultWidth:  400, defaultHeight: 600, defaultDepth: 500, defaultThick: T, defaultDrawers: 3 },
  { name: 'Office Cupboard 800',     type: 'tall', defaultWidth:  800, defaultHeight: 1800, defaultDepth: 400, defaultThick: T, defaultShelves: 4 },
  { name: 'Office Pinboard 1200',    type: 'open', defaultWidth: 1200, defaultHeight: 900, defaultDepth: 30,  defaultThick: T },

  // ---------- POOJA / FOYER ----------
  { name: 'Pooja Unit 600',          type: 'wall', defaultWidth:  600, defaultHeight: 900, defaultDepth: 350, defaultThick: T, defaultShelves: 2 },
  { name: 'Pooja Tall 750',          type: 'tall', defaultWidth:  750, defaultHeight: 1800, defaultDepth: 450, defaultThick: T, defaultShelves: 3, defaultDrawers: 1 },
  { name: 'Shoe Rack 800',           type: 'base', defaultWidth:  800, defaultHeight: 600, defaultDepth: 350, defaultThick: T, defaultShelves: 3 },
  { name: 'Shoe Rack 1000',          type: 'base', defaultWidth: 1000, defaultHeight: 600, defaultDepth: 350, defaultThick: T, defaultShelves: 4 },
  { name: 'Foyer Console 1100',      type: 'base', defaultWidth: 1100, defaultHeight: 800, defaultDepth: 350, defaultThick: T, defaultDrawers: 2 },

  // ---------- APPLIANCES (visual placeholders) ----------
  { name: 'Appliance · Refrigerator 600', type: 'custom', defaultWidth:  600, defaultHeight: 1800, defaultDepth: 650, defaultThick: T },
  { name: 'Appliance · Refrigerator 700', type: 'custom', defaultWidth:  700, defaultHeight: 1900, defaultDepth: 700, defaultThick: T },
  { name: 'Appliance · Dishwasher 600',   type: 'custom', defaultWidth:  600, defaultHeight: 820, defaultDepth: 580, defaultThick: T },
  { name: 'Appliance · Washing Machine 600', type: 'custom', defaultWidth: 600, defaultHeight: 850, defaultDepth: 580, defaultThick: T },
  { name: 'Appliance · Built-in Oven 600',type: 'custom', defaultWidth:  600, defaultHeight: 600, defaultDepth: 560, defaultThick: T },
  { name: 'Appliance · Microwave 500',    type: 'custom', defaultWidth:  500, defaultHeight: 320, defaultDepth: 400, defaultThick: T },
  { name: 'Appliance · Hob 600',          type: 'custom', defaultWidth:  600, defaultHeight: 50,  defaultDepth: 520, defaultThick: T },
  { name: 'Appliance · Chimney 900',      type: 'custom', defaultWidth:  900, defaultHeight: 350, defaultDepth: 500, defaultThick: T },
  { name: 'Appliance · TV 55"',           type: 'custom', defaultWidth: 1240, defaultHeight: 720, defaultDepth: 80,  defaultThick: T },
  { name: 'Appliance · TV 65"',           type: 'custom', defaultWidth: 1450, defaultHeight: 840, defaultDepth: 80,  defaultThick: T },

  // ---------- DECOR / FURNITURE BLOCKS ----------
  { name: 'Bed · Single 900',        type: 'custom', defaultWidth:  900, defaultHeight: 400, defaultDepth: 1900, defaultThick: T },
  { name: 'Bed · Queen 1500',        type: 'custom', defaultWidth: 1500, defaultHeight: 400, defaultDepth: 2000, defaultThick: T },
  { name: 'Bed · King 1800',         type: 'custom', defaultWidth: 1800, defaultHeight: 400, defaultDepth: 2000, defaultThick: T },
  { name: 'Sofa · 2 Seater 1500',    type: 'custom', defaultWidth: 1500, defaultHeight: 800, defaultDepth: 850,  defaultThick: T },
  { name: 'Sofa · 3 Seater 2100',    type: 'custom', defaultWidth: 2100, defaultHeight: 800, defaultDepth: 850,  defaultThick: T },
  { name: 'Sofa · L Sectional 2700', type: 'custom', defaultWidth: 2700, defaultHeight: 800, defaultDepth: 1700, defaultThick: T },
  { name: 'Coffee Table 1200',       type: 'custom', defaultWidth: 1200, defaultHeight: 400, defaultDepth: 600,  defaultThick: T },
  { name: 'Dining Table 4P 1400',    type: 'custom', defaultWidth: 1400, defaultHeight: 750, defaultDepth: 800,  defaultThick: T },
  { name: 'Dining Table 6P 1800',    type: 'custom', defaultWidth: 1800, defaultHeight: 750, defaultDepth: 900,  defaultThick: T },
  { name: 'Dining Table 8P 2400',    type: 'custom', defaultWidth: 2400, defaultHeight: 750, defaultDepth: 1000, defaultThick: T },
  { name: 'Dining Chair 450',        type: 'custom', defaultWidth:  450, defaultHeight: 900, defaultDepth: 500,  defaultThick: T },
  { name: 'Bar Stool 400',           type: 'custom', defaultWidth:  400, defaultHeight: 1050, defaultDepth: 400, defaultThick: T },
  { name: 'Office Chair',            type: 'custom', defaultWidth:  600, defaultHeight: 1100, defaultDepth: 600, defaultThick: T },
  { name: 'Plant · Tall',            type: 'custom', defaultWidth:  400, defaultHeight: 1500, defaultDepth: 400, defaultThick: T },
  { name: 'Rug 1600x2300',           type: 'custom', defaultWidth: 1600, defaultHeight:   5, defaultDepth: 2300, defaultThick: T },
  { name: 'Floor Lamp',              type: 'custom', defaultWidth:  300, defaultHeight: 1700, defaultDepth: 300, defaultThick: T },
];

console.log(`[seed-catalog] global catalog items=${ITEMS.length} dryRun=${dryRun}`);

let created = 0;
let updated = 0;
let skipped = 0;

for (const item of ITEMS) {
  const existing = await prisma.catalogItem.findFirst({
    where: { orgId: null, name: item.name },
    select: { id: true },
  });
  const data = {
    orgId: null,
    name: item.name,
    type: item.type,
    defaultWidth: item.defaultWidth,
    defaultHeight: item.defaultHeight,
    defaultDepth: item.defaultDepth,
    defaultThick: item.defaultThick,
    defaultShelves: item.defaultShelves ?? 0,
    defaultDrawers: item.defaultDrawers ?? 0,
  };
  if (dryRun) {
    skipped++;
    continue;
  }
  if (existing) {
    await prisma.catalogItem.update({ where: { id: existing.id }, data });
    updated++;
  } else {
    await prisma.catalogItem.create({ data });
    created++;
  }
}

console.log(`[seed-catalog] done. created=${created} updated=${updated} dryRun-skipped=${skipped}`);
await prisma.$disconnect();
