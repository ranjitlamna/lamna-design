import type { Module, ModuleType } from '@lamna/types';
import { catalogVolumeExpansion } from './catalogVolumeExpansion.js';

/**
 * WS-P2-14 — default cabinet library generator.
 *
 * Produces a deterministic, **deeply-categorised** catalogue of standard
 * carcass modules used by Indian + EU kitchen, wardrobe, TV/suspended,
 * pantry, bath and entryway projects. The same inputs always yield the
 * same {@link DefaultCabinetItem[]} so the seed script can be re-run
 * idempotently.
 *
 * Categorisation
 * --------------
 * Each item carries a coarse `category` (used by the catalog filter UI
 * and by `categoryForCatalogItem()` for K&W prefs) and a fine
 * `subCategory` (used by the catalog browser sidebar to group items
 * inside a category, e.g. "Drawer banks" inside "Kitchen base").
 *
 *  - `kitchen-base`      single door, double door, drawer banks, sink,
 *                        appliance bases, special pullouts
 *  - `kitchen-wall`      single, double, lift-up, glass-front, hood
 *  - `kitchen-tall`      pantry pullout, larder, broom, wine
 *  - `kitchen-corner`    L-shape base, blind, magic, diagonal wall
 *  - `kitchen-appliance` oven housing, microwave, fridge surround
 *  - `wardrobe-hinged`   2 / 3 / 4 / 6 door
 *  - `wardrobe-sliding`  2 / 3 door tracks
 *  - `wardrobe-walkin`   open hanging modules + drawer banks
 *  - `wardrobe-loft`     above-wardrobe lofts
 *  - `wardrobe-corner`   L-shape carcasses
 *  - `tv-unit`           low decks, suspended consoles, wall paneling
 *  - `living-storage`    floating shelves, bookshelves, bar
 *  - `bedroom-storage`   bedside, dresser, blanket box
 *  - `bath-storage`      vanity, mirror cabinet, tall linen
 *  - `entry-storage`     shoe rack, console
 *  - `partition`         floor-to-ceiling and half-height partition panels
 *
 * Material defaults
 * -----------------
 * Sink + appliance bases default to `BWR Ply` (water-resistant); all
 * other carcasses default to `White Laminate`. K&W prefs override at
 * place-time so this is just a sensible seed.
 */

export type DefaultCabinetCategory =
  | 'kitchen-base'
  | 'kitchen-wall'
  | 'kitchen-tall'
  | 'kitchen-corner'
  | 'kitchen-appliance'
  | 'wardrobe-hinged'
  | 'wardrobe-sliding'
  | 'wardrobe-walkin'
  | 'wardrobe-loft'
  | 'wardrobe-corner'
  | 'tv-unit'
  | 'living-storage'
  | 'dining-storage'
  | 'bedroom-storage'
  | 'bath-storage'
  | 'entry-storage'
  | 'partition';

export interface DefaultCabinetItem {
  /** Stable id used by the seed (`kitchen-base-600x720x580-2d`). */
  id: string;
  name: string;
  type: ModuleType;
  defaultWidth: number;
  defaultHeight: number;
  defaultDepth: number;
  defaultThick: number;
  defaultShelves: number;
  defaultDrawers: number;
  category: DefaultCabinetCategory;
  /** Marketing-friendly second-level group inside `category`. */
  subCategory: string;
  /** Default body material slug (matches DEFAULT_RATES keys in pricing.ts). */
  material: string;
  /** Optional tags surfaced as chips in the catalog UI ("BWR", "soft-close"). */
  tags?: string[];
}

const PLY = 'BWR Ply';
const LAM = 'White Laminate';

function id(prefix: string, w: number, h: number, d: number, suffix?: string): string {
  return [prefix, `${w}x${h}x${d}`, suffix].filter(Boolean).join('-');
}

function item(
  prefix: string,
  category: DefaultCabinetCategory,
  subCategory: string,
  type: ModuleType,
  w: number,
  h: number,
  d: number,
  shelves: number,
  drawers: number,
  name: string,
  material: string = LAM,
  suffix?: string,
  tags?: string[]
): DefaultCabinetItem {
  return {
    id: id(prefix, w, h, d, suffix),
    name,
    type,
    defaultWidth: w,
    defaultHeight: h,
    defaultDepth: d,
    defaultThick: 18,
    defaultShelves: shelves,
    defaultDrawers: drawers,
    category,
    subCategory,
    material,
    ...(tags ? { tags } : {}),
  };
}

// ---------------------------------------------------------------------------
// KITCHEN — base cabinets (height 720 is carcass only; skirting + counter sit outside it)
// ---------------------------------------------------------------------------

function kitchenBase(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];

  // Single-door bases (one shelf inside).
  for (const w of [200, 300, 350, 400, 450, 500, 550, 600, 700, 800, 900, 1000, 1200]) {
    out.push(
      item('kbase-1d', 'kitchen-base', 'Single-door base', 'base', w, 720, 580, 1, 0,
        `Base ${w} mm · 1-door`, LAM, '1d', ['hinge:soft-close'])
    );
  }
  // Double-door bases for 800-1200 spans (no centre stile).
  for (const w of [800, 900, 1000, 1100, 1200]) {
    out.push(
      item('kbase-2d', 'kitchen-base', 'Double-door base', 'base', w, 720, 580, 1, 0,
        `Base ${w} mm · 2-door`, LAM, '2d', ['hinge:soft-close'])
    );
  }
  // Drawer banks (2 / 3 / 4 drawer pots-and-pans).
  for (const w of [300, 400, 450, 500, 600, 700, 800, 900, 1000, 1200]) {
    out.push(item('kbase-2dr', 'kitchen-base', 'Drawer base', 'base', w, 720, 580, 0, 2,
      '2 drawers', LAM, '2dr', ['runner:tandem-box']));
    out.push(item('kbase-3dr', 'kitchen-base', 'Drawer base', 'base', w, 720, 580, 0, 3,
      '3 drawers', LAM, '3dr', ['runner:tandem-box']));
  }
  for (const w of [600, 800, 900, 1200]) {
    out.push(item('kbase-4dr', 'kitchen-base', 'Drawer base', 'base', w, 720, 580, 0, 4,
      '4 drawers', LAM, '4dr', ['runner:tandem-box']));
  }
  // Drawer-on-door (door under, 1 top drawer).
  for (const w of [400, 500, 600, 800, 900]) {
    out.push(item('kbase-1dr1d', 'kitchen-base', 'Drawer + door', 'base', w, 720, 580, 1, 1,
      `Base ${w} mm · 1-drawer over door`, LAM, '1dr1d'));
  }
  // Sink bases (single + double bowl, no shelf so trap fits).
  for (const w of [600, 700, 800, 900, 1000, 1200]) {
    out.push(item('ksink', 'kitchen-base', 'Sink base', 'base', w, 720, 580, 0, 0,
      `Sink base ${w} mm · 1-bowl`, PLY, '1b', ['BWR', 'no-shelf']));
  }
  for (const w of [900, 1000, 1200]) {
    out.push(item('ksink', 'kitchen-base', 'Sink base', 'base', w, 720, 580, 0, 0,
      `Sink base ${w} mm · 2-bowl`, PLY, '2b', ['BWR', 'no-shelf']));
  }
  // Specials — pullouts.
  out.push(item('kpull-bin', 'kitchen-base', 'Special pullout', 'base', 300, 720, 580, 0, 0,
    'Waste-bin pullout 300 mm', PLY, undefined, ['Hettich:Cargo', 'BWR']));
  out.push(item('kpull-bin', 'kitchen-base', 'Special pullout', 'base', 450, 720, 580, 0, 0,
    'Waste-bin pullout 450 mm (twin bin)', PLY, 'twin', ['Hettich:Cargo', 'BWR']));
  out.push(item('kpull-spice', 'kitchen-base', 'Special pullout', 'base', 150, 720, 580, 0, 0,
    'Spice pullout 150 mm', LAM, undefined, ['Hettich:Cargo']));
  out.push(item('kpull-spice', 'kitchen-base', 'Special pullout', 'base', 200, 720, 580, 0, 0,
    'Spice pullout 200 mm', LAM));
  out.push(item('kpull-cargo', 'kitchen-base', 'Special pullout', 'base', 300, 720, 580, 0, 0,
    'Cargo pullout 300 mm (4 baskets)', LAM, '4b', ['Kessebohmer']));
  out.push(item('kpull-cargo', 'kitchen-base', 'Special pullout', 'base', 450, 720, 580, 0, 0,
    'Cargo pullout 450 mm (5 baskets)', LAM, '5b', ['Kessebohmer']));
  out.push(item('kpull-cargo', 'kitchen-base', 'Special pullout', 'base', 600, 720, 580, 0, 0,
    'Cargo pullout 600 mm (5 baskets)', LAM, '6b', ['Kessebohmer']));
  out.push(item('kpull-bottle', 'kitchen-base', 'Bottle pull-outs', 'base', 150, 720, 580, 0, 0,
    'Bottle pull-out, wire basket', LAM, undefined, ['narrow']));

  out.push(item('kpull-bottle-tandem', 'kitchen-base', 'Bottle pull-outs', 'base', 200, 720, 580, 0, 0,
    'Bottle pull-out, tandem', LAM, undefined, ['metal box']));
  for (const count of [2, 3, 4]) out.push(item('ktandem-base', 'kitchen-base', 'Tandem base', 'base', 600, 720, 580, 0, count,
    count + ' tandem drawers', LAM, count + 'dr', ['metal box']));

  // Infurnia default base is 720 × 560 (9662030). Stock matrix above stays 580.
  out.push(item('kbase-1d', 'kitchen-base', 'Single-door base', 'base', 600, 720, 560, 1, 0,
    'Base 600 × 720 × 560 mm', LAM, 'inf', ['hinge:soft-close']));
  // Tambour / rolling shutter. Height is carcass only, same as a base unit.
  for (const w of [450, 600, 800, 900, 1000]) {
    out.push(item('kroll', 'kitchen-base', 'Rolling shutter', 'base', w, 720, 560, 2, 0,
      `Rolling shutter ${w} × 720 × 560 mm`, LAM, 'tambour', ['rolling-shutter', 'tambour']));
  }

  return out;
}

// ---------------------------------------------------------------------------
// KITCHEN — wall cabinets (depth 320 standard; 350 for fridge/oven adjacency)
// ---------------------------------------------------------------------------

function kitchenWall(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];

  // Single door wall, 720 mm tall (mainstream).
  for (const w of [200, 300, 350, 400, 450, 500, 550, 600, 700]) {
    out.push(item('kwall-1d-720', 'kitchen-wall', 'Single-door wall', 'wall', w, 720, 320, 2, 0,
      `Wall ${w} × 720 mm · 1-door`, LAM, '1d'));
  }
  // Narrow + over-fridge fillers (Infurnia-scale width matrix).
  for (const w of [100, 120, 150, 180, 220, 250]) {
    out.push(item('kwall-1d-360', 'kitchen-wall', 'Narrow wall', 'wall', w, 360, 320, 1, 0,
      `Wall ${w} × 360 mm · 1-door`, LAM, 'narrow'));
  }
  for (const w of [600, 700, 800, 900]) {
    out.push(item('kwall-1d-600', 'kitchen-wall', 'Over-fridge wall', 'wall', w, 600, 320, 2, 0,
      `Wall ${w} × 600 mm · over-fridge`, LAM, 'ofr'));
  }
  // Double door wall, 720 mm tall.
  for (const w of [600, 700, 800, 900, 1000, 1100, 1200]) {
    out.push(item('kwall-2d-720', 'kitchen-wall', 'Double-door wall', 'wall', w, 720, 320, 2, 0,
      `Wall ${w} × 720 mm · 2-door`, LAM, '2d'));
  }
  // 900 / 1200 mm tall walls (extra storage to ceiling).
  for (const w of [400, 500, 600, 700, 800, 900, 1000]) {
    out.push(item('kwall-1d-900', 'kitchen-wall', 'Single-door wall · tall', 'wall', w, 900, 320, 2, 0,
      `Wall ${w} × 900 mm · 1-door`, LAM, '1d'));
  }
  for (const w of [600, 800, 900, 1000, 1200]) {
    out.push(item('kwall-2d-900', 'kitchen-wall', 'Double-door wall · tall', 'wall', w, 900, 320, 2, 0,
      `Wall ${w} × 900 mm · 2-door`, LAM, '2d'));
  }
  for (const w of [800, 900, 1000, 1200]) {
    out.push(item('kwall-2d-1200', 'kitchen-wall', 'Tall wall to ceiling', 'wall', w, 1200, 320, 3, 0,
      `Wall ${w} × 1200 mm · 2-door`, LAM, '2d'));
  }
  // Bi-fold lift-up (Aventos / e-Service style).
  for (const w of [600, 700, 800, 900, 1000, 1200]) {
    out.push(item('kwall-lift', 'kitchen-wall', 'Lift-up wall', 'wall', w, 600, 320, 1, 0,
      `Lift-up wall ${w} × 600 mm`, LAM, undefined, ['Blum:Aventos-HK']));
  }
  // Glass-front display (often above a worktop landing zone).
  for (const w of [400, 500, 600, 800, 900]) {
    out.push(item('kwall-glass', 'kitchen-wall', 'Glass-front display', 'wall', w, 720, 320, 2, 0,
      `Glass display ${w} × 720 mm`, LAM, undefined, ['glass:tempered-4mm']));
  }
  // Open shelf wall units.
  for (const w of [300, 450, 600, 900, 1200]) {
    out.push(item('kwall-open', 'kitchen-wall', 'Open shelf wall', 'open', w, 720, 320, 2, 0,
      `Open wall ${w} × 720 mm`, LAM));
  }
  // Cooker hood housing — 600 / 900 chimney boxes.
  out.push(item('khood', 'kitchen-wall', 'Hood housing', 'wall', 600, 720, 320, 0, 0,
    'Hood housing 600 mm', LAM, undefined, ['ducted']));
  out.push(item('khood', 'kitchen-wall', 'Hood housing', 'wall', 900, 720, 320, 0, 0,
    'Hood housing 900 mm', LAM, undefined, ['ducted']));
  // Microwave shelf (open carcass with reinforced top).
  out.push(item('kmw-shelf', 'kitchen-wall', 'Microwave shelf', 'open', 600, 480, 380, 1, 0,
    'Microwave open shelf 600 mm', LAM, undefined, ['load:30kg']));
  out.push(item('kmw-shelf', 'kitchen-wall', 'Microwave shelf', 'open', 700, 480, 380, 1, 0,
    'Microwave open shelf 700 mm', LAM, undefined, ['load:30kg']));

  return out;
}

// ---------------------------------------------------------------------------
// KITCHEN — corner cabinets
// ---------------------------------------------------------------------------

function kitchenCorner(): DefaultCabinetItem[] {
  return [
    item('kcorn-base-L', 'kitchen-corner', 'L-shape base', 'corner', 900, 720, 900, 1, 0,
      'L-shape corner base 900 × 900 mm', LAM, 'L'),
    item('kcorn-base-L', 'kitchen-corner', 'L-shape base', 'corner', 1000, 720, 1000, 1, 0,
      'L-shape corner base 1000 × 1000 mm', LAM, 'L'),
    item('kcorn-base-blind', 'kitchen-corner', 'Blind corner', 'corner', 900, 720, 580, 1, 0,
      'Blind corner base 900 mm (with filler 100)', LAM, 'blind'),
    item('kcorn-base-magic', 'kitchen-corner', 'Magic corner', 'corner', 900, 720, 900, 0, 0,
      'Magic corner pullout 900 × 900 mm', PLY, 'magic', ['Kessebohmer:LeMans']),
    item('kcorn-base-lazy', 'kitchen-corner', 'Lazy susan', 'corner', 900, 720, 580, 2, 0,
      'Lazy susan 3/4 carousel 900 mm', LAM, 'lazy'),
    item('kcorn-base-diag', 'kitchen-corner', 'Diagonal base', 'corner', 900, 720, 580, 2, 0,
      'Diagonal corner base 900 mm', LAM, 'diag'),
    item('kcorn-wall-L', 'kitchen-corner', 'L-shape wall', 'corner', 600, 720, 600, 2, 0,
      'L-shape corner wall 600 × 600 mm', LAM, 'L'),
    item('kcorn-wall-L', 'kitchen-corner', 'L-shape wall', 'corner', 700, 720, 700, 2, 0,
      'L-shape corner wall 700 × 700 mm', LAM, 'L'),
    item('kcorn-wall-diag', 'kitchen-corner', 'Diagonal wall', 'corner', 600, 720, 320, 2, 0,
      'Diagonal corner wall 600 × 600 mm', LAM, 'diag'),
    item('kcorn-wall-diag', 'kitchen-corner', 'Diagonal wall', 'corner', 600, 900, 320, 3, 0,
      'Diagonal corner wall 600 × 900 mm', LAM, 'diag-tall'),
  ];
}

// ---------------------------------------------------------------------------
// KITCHEN — tall pantry & appliance towers
// ---------------------------------------------------------------------------

function kitchenTall(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];
  // Pantry pullout (1 column, full-height baskets).
  for (const w of [300, 400, 500, 600]) {
    out.push(item('ktall-pull', 'kitchen-tall', 'Pantry pullout', 'base', w, 2100, 580, 0, 0,
      `Pantry pullout ${w} × 2100 mm`, LAM, '5b', ['Kessebohmer:DispenSa']));
    out.push(item('ktall-pull', 'kitchen-tall', 'Pantry pullout', 'base', w, 2400, 580, 0, 0,
      `Pantry pullout ${w} × 2400 mm`, LAM, '6b', ['Kessebohmer:DispenSa']));
  }
  for (const w of [450, 550, 650, 750]) {
    out.push(item('ktall-pull', 'kitchen-tall', 'Pantry pullout', 'base', w, 2100, 580, 0, 0,
      `Pantry pullout ${w} × 2100 mm`, LAM, 'mid'));
    out.push(item('ktall-pull', 'kitchen-tall', 'Pantry pullout', 'base', w, 2400, 580, 0, 0,
      `Pantry pullout ${w} × 2400 mm`, LAM, 'mid-tall'));
  }
  // Open larder (with shelves).
  for (const w of [400, 500, 600, 800]) {
    out.push(item('ktall-larder', 'kitchen-tall', 'Larder cabinet', 'base', w, 2100, 580, 5, 0,
      `Larder ${w} × 2100 mm`, LAM));
    out.push(item('ktall-larder', 'kitchen-tall', 'Larder cabinet', 'base', w, 2400, 580, 6, 0,
      `Larder ${w} × 2400 mm`, LAM));
  }
  // Broom cabinet.
  out.push(item('ktall-broom', 'kitchen-tall', 'Broom cabinet', 'base', 400, 2100, 580, 1, 0,
    'Broom cabinet 400 × 2100 mm', LAM));
  out.push(item('ktall-broom', 'kitchen-tall', 'Broom cabinet', 'base', 500, 2100, 580, 1, 0,
    'Broom cabinet 500 × 2100 mm', LAM));
  // Wine column (X-bin).
  out.push(item('ktall-wine', 'kitchen-tall', 'Wine column', 'open', 300, 2100, 580, 0, 0,
    'Wine column 300 × 2100 mm', LAM, undefined, ['x-bin']));
  out.push(item('ktall-wine', 'kitchen-tall', 'Wine column', 'open', 400, 2100, 580, 0, 0,
    'Wine column 400 × 2100 mm', LAM, undefined, ['x-bin']));
  // Tall corner.
  out.push(item('ktall-corner', 'kitchen-tall', 'Tall corner', 'corner', 900, 2100, 580, 4, 0,
    'Tall corner pantry 900 × 2100 mm', LAM));
  // Infurnia default tall unit is 2040 × 560 (9662030). Height is carcass only.
  out.push(item('ktall-larder', 'kitchen-tall', 'Larder cabinet', 'base', 600, 2040, 560, 5, 0,
    'Larder 600 × 2040 × 560 mm', LAM, 'inf'));

  return out;
}

// ---------------------------------------------------------------------------
// KITCHEN — appliance housings
// ---------------------------------------------------------------------------

function kitchenAppliance(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];
  // Single oven housing (drawer below).
  for (const w of [600, 700, 750]) {
    out.push(item('kapp-oven', 'kitchen-appliance', 'Oven housing', 'base', w, 2100, 580, 1, 1,
      `Single oven housing ${w} × 2100 mm`, PLY, undefined, ['cutout:600x600', 'BWR']));
  }
  // Double oven (oven + microwave stack).
  for (const w of [600, 700]) {
    out.push(item('kapp-oven2', 'kitchen-appliance', 'Double oven housing', 'base', w, 2400, 580, 1, 1,
      `Oven + microwave tower ${w} × 2400 mm`, PLY, '2cav', ['BWR']));
  }
  // Built-in microwave wall.
  out.push(item('kapp-mw', 'kitchen-appliance', 'Microwave housing', 'base', 600, 720, 580, 0, 0,
    'Built-in microwave housing 600 × 720 mm', PLY, undefined, ['cutout:560x380', 'BWR']));
  // Fridge surround / single-door fridge.
  for (const w of [600, 700, 750, 800, 900]) {
    out.push(item('kapp-fridge', 'kitchen-appliance', 'Fridge surround', 'open', w, 2100, 600, 1, 0,
      `Fridge surround ${w} × 2100 mm`, PLY, undefined, ['BWR', 'top-deck']));
  }
  // American / French door fridge tower (taller).
  out.push(item('kapp-fridge-fr', 'kitchen-appliance', 'French-door fridge tower', 'open', 900, 2200, 700, 1, 0,
    'French-door fridge tower 900 × 2200 mm', PLY, undefined, ['BWR']));
  out.push(item('kapp-fridge-fr', 'kitchen-appliance', 'French-door fridge tower', 'open', 1000, 2200, 700, 1, 0,
    'French-door fridge tower 1000 × 2200 mm', PLY, undefined, ['BWR']));
  // Dishwasher housing (front-panel ready).
  out.push(item('kapp-dw', 'kitchen-appliance', 'Dishwasher housing', 'open', 600, 720, 580, 0, 0,
    'Dishwasher housing 600 × 720 mm', PLY, undefined, ['cutout:600x720', 'BWR']));
  out.push(item('kapp-dw', 'kitchen-appliance', 'Dishwasher housing', 'open', 450, 720, 580, 0, 0,
    'Slimline dishwasher housing 450 × 720 mm', PLY, undefined, ['BWR']));
  // Washing-machine housing (utility kitchens).
  out.push(item('kapp-wm', 'kitchen-appliance', 'Washing-machine housing', 'open', 600, 900, 600, 0, 0,
    'Washing-machine housing 600 × 900 mm', PLY, undefined, ['BWR']));
  // Wine cooler housing.
  out.push(item('kapp-wine', 'kitchen-appliance', 'Wine-cooler housing', 'open', 600, 880, 580, 0, 0,
    'Built-in wine cooler housing 600 × 880 mm', PLY, undefined, ['BWR']));
  // Coffee machine cubby.
  out.push(item('kapp-coffee', 'kitchen-appliance', 'Coffee-machine cubby', 'open', 600, 460, 580, 0, 0,
    'Built-in coffee cubby 600 × 460 mm', PLY, undefined, ['cutout:560x450']));

  return out;
}

// ---------------------------------------------------------------------------
// WARDROBES — hinged, sliding, walk-in modules, lofts, corners
// ---------------------------------------------------------------------------

function wardrobes(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];

  // -- Hinged carcasses (depth 600 mm — full hangers + door clearance) -----
  // 2-door (one hanging column).
  for (const w of [600, 700, 800, 900, 1000, 1200]) {
    out.push(item('wh-2d', 'wardrobe-hinged', '2-door hinged', 'base', w, 2100, 600, 2, 0,
      `Wardrobe ${w} × 2100 mm · 2-door`, LAM, '2d', ['hanger-rod', 'shelf:upper']));
    out.push(item('wh-2d', 'wardrobe-hinged', '2-door hinged', 'base', w, 2400, 600, 3, 0,
      `Wardrobe ${w} × 2400 mm · 2-door + loft`, LAM, '2d-tall', ['loft-shelf']));
  }
  // 2-door with internal drawers.
  for (const w of [800, 900, 1000, 1200]) {
    out.push(item('wh-2d3dr', 'wardrobe-hinged', '2-door + drawers', 'base', w, 2100, 600, 2, 3,
      `Wardrobe ${w} × 2100 mm · 2-door + 3-drawer`, LAM, '2d3dr'));
  }
  // 3-door (1 hanging + 2 storage columns).
  for (const w of [1500, 1600, 1800, 2000]) {
    out.push(item('wh-3d', 'wardrobe-hinged', '3-door hinged', 'base', w, 2100, 600, 4, 0,
      `Wardrobe ${w} × 2100 mm · 3-door`, LAM, '3d'));
    out.push(item('wh-3d', 'wardrobe-hinged', '3-door hinged', 'base', w, 2400, 600, 5, 2,
      `Wardrobe ${w} × 2400 mm · 3-door + drawers`, LAM, '3d-tall'));
  }
  // 4-door / 6-door.
  for (const w of [2100, 2400, 2700, 3000]) {
    out.push(item('wh-4d', 'wardrobe-hinged', '4-door hinged', 'base', w, 2400, 600, 6, 4,
      `Wardrobe ${w} × 2400 mm · 4-door + drawers`, LAM, '4d'));
  }
  out.push(item('wh-6d', 'wardrobe-hinged', '6-door walk-along', 'base', 3600, 2400, 600, 8, 6,
    'Wardrobe 3600 × 2400 mm · 6-door', LAM, '6d'));

  // -- Sliding wardrobes (depth 600 mm; shelf sits 100 mm back from the front) --
  for (const w of [1800, 2000, 2100]) {
    out.push(item('ws-2t', 'wardrobe-sliding', '2-track sliding', 'base', w, 2100, 600, 4, 2,
      `Sliding wardrobe ${w} × 2100 × 600 mm · 2-track`, LAM, '2t', ['Hettich:TopLine']));
    out.push(item('ws-2t', 'wardrobe-sliding', '2-track sliding', 'base', w, 2400, 600, 5, 3,
      `Sliding wardrobe ${w} × 2400 × 600 mm · 2-track`, LAM, '2t-tall'));
  }
  for (const w of [2400, 2700, 3000, 3600]) {
    out.push(item('ws-3t', 'wardrobe-sliding', '3-track sliding', 'base', w, 2400, 600, 6, 4,
      `Sliding wardrobe ${w} × 2400 × 600 mm · 3-track`, LAM, '3t'));
  }
  // Infurnia swing and sliding default is 2100 × 600 (9662097 / 9668925).
  out.push(item('ws-2t', 'wardrobe-sliding', '2-track sliding', 'base', 1800, 2100, 600, 4, 0,
    'Sliding wardrobe 1800 × 2100 × 600 mm', LAM, 'inf', ['Hettich:TopLine']));

  // -- Walk-in modules — assemble open hanging / shelf / drawer columns -----
  // Hanging columns.
  for (const w of [600, 800, 900, 1000]) {
    out.push(item('wwi-hang', 'wardrobe-walkin', 'Hanging column', 'open', w, 2100, 600, 1, 0,
      `Walk-in hang column ${w} × 2100 mm`, LAM, 'hang', ['hanger-rod']));
    out.push(item('wwi-hang2', 'wardrobe-walkin', 'Double-hang column', 'open', w, 2100, 600, 2, 0,
      `Walk-in double-hang column ${w} × 2100 mm`, LAM, 'hang2', ['hanger-rod×2']));
  }
  // Shelf columns.
  for (const w of [400, 500, 600, 800]) {
    out.push(item('wwi-shelf', 'wardrobe-walkin', 'Shelf column', 'open', w, 2100, 600, 6, 0,
      `Walk-in shelf column ${w} × 2100 mm`, LAM, 'shelf'));
  }
  // Drawer columns.
  for (const w of [500, 600, 800]) {
    out.push(item('wwi-dr', 'wardrobe-walkin', 'Drawer column', 'open', w, 1000, 600, 0, 5,
      `Walk-in drawer column ${w} × 1000 mm · 5-drawer`, LAM, '5dr'));
  }
  // Specialty columns (shoe rack, tie + belt, jewellery).
  out.push(item('wwi-shoe', 'wardrobe-walkin', 'Shoe rack column', 'open', 600, 1800, 350, 6, 0,
    'Walk-in shoe rack 600 × 1800 mm', LAM, undefined, ['flip-shelf']));
  out.push(item('wwi-shoe', 'wardrobe-walkin', 'Shoe rack column', 'open', 900, 1800, 350, 8, 0,
    'Walk-in shoe rack 900 × 1800 mm', LAM));
  out.push(item('wwi-tie', 'wardrobe-walkin', 'Tie + belt pullout', 'open', 400, 200, 600, 0, 0,
    'Tie + belt pullout 400 × 200 mm', LAM, undefined, ['Hettich:Comfort']));
  out.push(item('wwi-jewel', 'wardrobe-walkin', 'Jewellery insert', 'open', 600, 60, 500, 0, 1,
    'Velvet jewellery insert 600 mm', LAM));

  // -- Lofts (above wardrobes, height 600 mm) -------------------------------
  for (const w of [800, 1000, 1200, 1500, 1800, 2400]) {
    out.push(item('wloft', 'wardrobe-loft', 'Loft cabinet', 'wall', w, 600, 600, 1, 0,
      `Loft ${w} × 600 mm`, LAM));
  }
  for (const w of [1500, 1800, 2100, 2400]) {
    out.push(item('wloft-tall', 'wardrobe-loft', 'Loft cabinet (tall)', 'wall', w, 900, 600, 2, 0,
      `Loft ${w} × 900 mm`, LAM));
  }

  // -- Corner wardrobes -----------------------------------------------------
  out.push(item('wcorn-L', 'wardrobe-corner', 'L-shape wardrobe', 'corner', 1200, 2100, 1200, 3, 0,
    'L-shape wardrobe 1200 × 1200 mm', LAM, 'L'));
  out.push(item('wcorn-L', 'wardrobe-corner', 'L-shape wardrobe', 'corner', 1500, 2400, 1500, 4, 2,
    'L-shape wardrobe 1500 × 1500 mm', LAM, 'L-tall'));
  out.push(item('wcorn-diag', 'wardrobe-corner', 'Diagonal wardrobe', 'corner', 1200, 2400, 600, 4, 0,
    'Diagonal corner wardrobe 1200 × 2400 mm', LAM, 'diag'));

  return out;
}

// ---------------------------------------------------------------------------
// TV / SUSPENDED / WALL UNITS
// ---------------------------------------------------------------------------

function tvUnits(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];

  // Low TV decks (300-450 high).
  for (const w of [1200, 1500, 1800, 2100, 2400, 2700, 3000]) {
    out.push(item('tv-low', 'tv-unit', 'Low TV deck', 'base', w, 450, 400, 1, 2,
      `TV deck ${w} × 450 mm · 2-drawer`, LAM, '2dr', ['cable-grommet']));
  }
  // Wall-suspended TV consoles (no leg, 350-450 deep, 350-500 tall).
  for (const w of [1200, 1500, 1800, 2100, 2400]) {
    out.push(item('tv-susp-2dr', 'tv-unit', 'Suspended TV console', 'wall', w, 400, 400, 0, 2,
      `Suspended TV console ${w} × 400 mm · 2-drawer`, LAM, '2dr', ['cable-grommet', 'wall-mount']));
    out.push(item('tv-susp-flap', 'tv-unit', 'Suspended TV console', 'wall', w, 400, 400, 1, 0,
      `Suspended TV console ${w} × 400 mm · flap-down`, LAM, 'flap', ['Blum:Aventos-HF', 'wall-mount']));
  }
  // Tall TV cabinet with niche.
  for (const w of [1800, 2100, 2400, 2700, 3000]) {
    out.push(item('tv-tall-niche', 'tv-unit', 'Tall TV with niche', 'base', w, 2400, 400, 4, 4,
      `Tall TV unit ${w} × 2400 mm with niche`, LAM, 'niche'));
  }
  // Open shelving + closed storage TV combo.
  for (const w of [2400, 2700, 3000, 3600]) {
    out.push(item('tv-combo', 'tv-unit', 'TV combo (open + closed)', 'base', w, 2100, 400, 4, 2,
      `TV combo ${w} × 2100 mm`, LAM, 'combo'));
  }
  // TV back panel (decor / wall paneling — open shelf, depth 50).
  for (const w of [1500, 1800, 2100, 2400, 2700, 3000, 3600]) {
    out.push(item('tv-back', 'tv-unit', 'TV back panel', 'open', w, 2400, 50, 0, 0,
      `TV back panel ${w} × 2400 mm`, LAM, undefined, ['veneer-ready']));
  }

  return out;
}

// ---------------------------------------------------------------------------
// LIVING / BEDROOM / BATH / ENTRY storage
// ---------------------------------------------------------------------------

function livingStorage(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];
  // Floating shelves (depth 220, thick 30).
  for (const w of [600, 900, 1200, 1500, 1800]) {
    out.push(item('liv-float', 'living-storage', 'Floating shelf', 'open', w, 30, 220, 0, 0,
      `Floating shelf ${w} mm`, LAM, undefined, ['concealed-bracket']));
  }
  // Tall bookshelf.
  for (const w of [600, 800, 900, 1200]) {
    out.push(item('liv-book', 'living-storage', 'Bookshelf', 'open', w, 2100, 320, 5, 0,
      `Bookshelf ${w} × 2100 mm`, LAM));
  }
  // Storage base: carcass height excludes the plinth. No stone counter.
  for (const w of [600, 800, 900, 1200]) {
    out.push(item('stor-base', 'living-storage', 'Storage base', 'base', w, 720, 560, 1, 0,
      `Storage base ${w} × 720 × 560 mm`, LAM, '1d', ['storage-base']));
  }
  return out;
}

function partitionWork(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];
  for (const w of [600, 900, 1200, 1500, 1800]) {
    out.push(item('part-full', 'partition', 'Full-height partition', 'open', w, 2400, 80, 0, 0,
      `Partition ${w} × 2400 mm`, LAM, undefined, ['partition']));
  }
  for (const w of [900, 1200, 1500, 1800]) {
    out.push(item('part-half', 'partition', 'Half partition', 'open', w, 1200, 80, 0, 0,
      `Half partition ${w} × 1200 mm`, LAM, undefined, ['partition']));
  }
  return out;
}

function diningStorage(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];
  // Bar unit (with bottle rack + glass holder).
  out.push(item('din-bar', 'dining-storage', 'Bar cabinet', 'base', 900, 1200, 450, 2, 1,
    'Bar cabinet 900 × 1200 mm', LAM, undefined, ['bottle-rack', 'glass-rail']));
  out.push(item('din-bar', 'dining-storage', 'Bar cabinet', 'base', 1200, 1500, 450, 3, 2,
    'Bar cabinet 1200 × 1500 mm', LAM, undefined, ['bottle-rack', 'glass-rail']));
  // Crockery / display unit.
  for (const w of [900, 1200, 1500]) {
    out.push(item('din-crockery', 'dining-storage', 'Crockery cabinet', 'base', w, 2100, 450, 4, 2,
      `Crockery cabinet ${w} × 2100 mm`, LAM, undefined, ['glass-doors']));
  }
  // Console / sideboard.
  for (const w of [1200, 1500, 1800]) {
    out.push(item('din-side', 'dining-storage', 'Sideboard', 'base', w, 800, 400, 1, 2,
      `Sideboard ${w} × 800 mm · 2-drawer`, LAM));
  }
  // Buffet hutch.
  out.push(item('din-hutch', 'dining-storage', 'Buffet hutch', 'base', 1500, 2000, 450, 4, 3,
    'Buffet hutch 1500 × 2000 mm', LAM, undefined, ['glass-doors']));
  out.push(item('din-hutch', 'dining-storage', 'Buffet hutch', 'base', 1800, 2000, 450, 4, 3,
    'Buffet hutch 1800 × 2000 mm', LAM, undefined, ['glass-doors']));
  // Wine/bar tall column.
  out.push(item('din-winecol', 'dining-storage', 'Wine column', 'open', 600, 2100, 450, 5, 0,
    'Wine column 600 × 2100 mm', LAM, undefined, ['x-bin']));
  return out;
}

function bedroomStorage(): DefaultCabinetItem[] {
  return [
    item('bed-bedside', 'bedroom-storage', 'Bedside cabinet', 'base', 450, 500, 400, 0, 2,
      'Bedside cabinet 450 × 500 mm · 2-drawer', LAM, '2dr'),
    item('bed-bedside', 'bedroom-storage', 'Bedside cabinet', 'base', 500, 500, 400, 0, 3,
      'Bedside cabinet 500 × 500 mm · 3-drawer', LAM, '3dr'),
    item('bed-bedside', 'bedroom-storage', 'Bedside cabinet', 'base', 600, 600, 450, 1, 2,
      'Bedside cabinet 600 × 600 mm', LAM, '6'),
    item('bed-dresser', 'bedroom-storage', 'Dresser', 'base', 1200, 800, 450, 0, 6,
      'Dresser 1200 × 800 mm · 6-drawer', LAM, '6dr'),
    item('bed-dresser', 'bedroom-storage', 'Dresser', 'base', 1500, 800, 450, 0, 9,
      'Dresser 1500 × 800 mm · 9-drawer', LAM, '9dr'),
    item('bed-vanity', 'bedroom-storage', 'Dressing vanity', 'base', 1000, 1800, 450, 1, 4,
      'Dressing vanity 1000 × 1800 mm with mirror', LAM, undefined, ['mirror', 'lights']),
    item('bed-blanket', 'bedroom-storage', 'Blanket box', 'base', 1200, 450, 500, 0, 0,
      'Blanket box 1200 × 450 mm (lift-up)', LAM, undefined, ['Blum:Aventos-HK']),
    item('bed-trunk', 'bedroom-storage', 'Storage trunk', 'base', 900, 450, 500, 0, 0,
      'Storage trunk 900 × 450 mm', LAM),
  ];
}

function bathStorage(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];
  // Vanity (single + double bowl).
  for (const w of [600, 750, 900]) {
    out.push(item('bath-vanity', 'bath-storage', 'Vanity (single)', 'base', w, 800, 500, 0, 2,
      `Vanity ${w} × 800 mm · single bowl`, PLY, '1b', ['BWR', 'cutout']));
  }
  for (const w of [1200, 1500, 1800]) {
    out.push(item('bath-vanity', 'bath-storage', 'Vanity (double)', 'base', w, 800, 500, 0, 4,
      `Vanity ${w} × 800 mm · double bowl`, PLY, '2b', ['BWR']));
  }
  // Mirror cabinet.
  for (const w of [600, 800, 900, 1200]) {
    out.push(item('bath-mirror', 'bath-storage', 'Mirror cabinet', 'wall', w, 720, 150, 2, 0,
      `Mirror cabinet ${w} × 720 mm`, PLY, undefined, ['BWR', 'mirror-front']));
  }
  // Tall linen cabinet.
  out.push(item('bath-linen', 'bath-storage', 'Linen tower', 'base', 400, 1800, 350, 4, 1,
    'Linen tower 400 × 1800 mm', PLY, undefined, ['BWR']));
  out.push(item('bath-linen', 'bath-storage', 'Linen tower', 'base', 600, 2100, 400, 5, 2,
    'Linen tower 600 × 2100 mm', PLY, undefined, ['BWR']));
  return out;
}

function entryStorage(): DefaultCabinetItem[] {
  return [
    item('entry-shoe', 'entry-storage', 'Shoe cabinet', 'base', 600, 1200, 320, 4, 0,
      'Shoe cabinet 600 × 1200 mm · flip', LAM, undefined, ['flip-shelf']),
    item('entry-shoe', 'entry-storage', 'Shoe cabinet', 'base', 900, 1200, 320, 4, 0,
      'Shoe cabinet 900 × 1200 mm · flip', LAM, undefined, ['flip-shelf']),
    item('entry-shoe', 'entry-storage', 'Shoe cabinet', 'base', 1200, 2100, 350, 8, 0,
      'Tall shoe cabinet 1200 × 2100 mm', LAM),
    item('entry-console', 'entry-storage', 'Console with hooks', 'base', 900, 1800, 350, 1, 1,
      'Entry console 900 × 1800 mm with coat hooks', LAM, undefined, ['coat-hooks', 'mirror']),
    item('entry-bench', 'entry-storage', 'Storage bench', 'base', 1200, 450, 400, 0, 0,
      'Storage bench 1200 × 450 mm', LAM, undefined, ['lift-up']),
  ];
}

/**
 * Returns the entire built-in cabinet library (~480+ items, deduplicated by id).
 * Order is stable so the catalog browser can rely on it for A/B groupings.
 */
export function defaultCabinetLibrary(): DefaultCabinetItem[] {
  const all = [
    ...kitchenBase(),
    ...kitchenWall(),
    ...kitchenCorner(),
    ...kitchenTall(),
    ...kitchenAppliance(),
    ...wardrobes(),
    ...tvUnits(),
    ...livingStorage(),
    ...diningStorage(),
    ...bedroomStorage(),
    ...bathStorage(),
    ...entryStorage(),
    ...partitionWork(),
    ...catalogVolumeExpansion(),
  ];
  // Dedup by id (defensive — generators sometimes overlap on rare widths).
  const seen = new Set<string>();
  const out: DefaultCabinetItem[] = [];
  for (const it of all) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    out.push(it);
  }
  return out;
}

/** Convert a library item to a placement-ready {@link Module}. */
export function libraryItemToModule(item: DefaultCabinetItem, x = 0, y = 0): Module {
  return {
    id: `lib-${item.id}-${Math.random().toString(36).slice(2, 8)}`,
    type: item.type,
    x,
    y,
    width: item.defaultWidth,
    height: item.defaultHeight,
    depth: item.defaultDepth,
    thick: item.defaultThick,
    shelves: item.defaultShelves,
    drawers: item.defaultDrawers,
    material: item.material,
  };
}
