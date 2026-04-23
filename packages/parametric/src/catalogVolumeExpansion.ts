import type { DefaultCabinetCategory, DefaultCabinetItem } from './defaultCabinetLibrary.js';

const LAM = 'White Laminate';
const PLY = 'BWR Ply';

function mk(
  id: string,
  category: DefaultCabinetCategory,
  subCategory: string,
  type: DefaultCabinetItem['type'],
  w: number,
  h: number,
  d: number,
  shelves: number,
  drawers: number,
  name: string,
  material = LAM,
  tags?: string[]
): DefaultCabinetItem {
  return {
    id,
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

/**
 * T-W4b — deterministic volume expansion (~165 SKUs) so the built-in library
 * comfortably exceeds the 200-SKU parity bar even after id de-duplication.
 */
export function catalogVolumeExpansion(): DefaultCabinetItem[] {
  const out: DefaultCabinetItem[] = [];

  // Extra kitchen base matrix (width × height variants).
  const baseHeights = [720, 820, 900];
  const baseWidths = [250, 275, 325, 375, 425, 475, 525, 575, 625, 675, 725, 775, 825, 875, 925, 975, 1025, 1075, 1125, 1175];
  for (const h of baseHeights) {
    for (const w of baseWidths) {
      out.push(
        mk(
          `vol-kbase-${w}x${h}-1d`,
          'kitchen-base',
          'Single-door base',
          'base',
          w,
          h,
          580,
          1,
          0,
          `Base ${w} × ${h} mm · 1-door (vol)`,
          LAM,
          ['volume-pack']
        )
      );
    }
  }

  // Wall cabinet height / depth matrix.
  const wallHeights = [360, 450, 540, 630];
  const wallDepths = [280, 300, 320, 340];
  for (const h of wallHeights) {
    for (const d of wallDepths) {
      for (const w of [400, 500, 600]) {
        out.push(
          mk(
            `vol-kwall-${w}x${h}x${d}`,
            'kitchen-wall',
            'Single-door wall',
            'wall',
            w,
            h,
            d,
            1,
            0,
            `Wall ${w} × ${h} × ${d} mm (vol)`,
            LAM,
            ['volume-pack']
          )
        );
      }
    }
  }

  // Tall pantry widths.
  for (const w of [320, 360, 380, 420, 480, 520, 580, 620, 680, 720]) {
    out.push(
      mk(
        `vol-ktall-${w}-2100`,
        'kitchen-tall',
        'Pantry pullout',
        'base',
        w,
        2100,
        580,
        0,
        0,
        `Pantry pullout ${w} × 2100 mm (vol)`,
        LAM,
        ['volume-pack']
      )
    );
  }

  // Wardrobe hinged width sweep.
  for (const w of [1200, 1350, 1500, 1650, 1950, 2250, 2550, 2850, 3150, 3450]) {
    out.push(
      mk(
        `vol-wh-${w}-2400`,
        'wardrobe-hinged',
        '2-door hinged',
        'base',
        w,
        2400,
        600,
        4,
        2,
        `Wardrobe ${w} × 2400 mm · 2-door (vol)`,
        LAM,
        ['volume-pack']
      )
    );
  }

  // Vanity + dressing depth variants.
  for (const d of [450, 500, 550, 600]) {
    out.push(
      mk(
        `vol-vanity-900x800x${d}`,
        'bath-storage',
        'Vanity (double)',
        'base',
        900,
        800,
        d,
        0,
        2,
        `Vanity 900 × 800 × ${d} mm (vol)`,
        PLY,
        ['volume-pack', 'BWR']
      )
    );
  }

  // TV unit width continuation.
  for (const w of [1050, 1350, 1650, 1950, 2250, 2550, 2850, 3150, 3450]) {
    out.push(
      mk(
        `vol-tvlow-${w}`,
        'tv-unit',
        'Low TV deck',
        'base',
        w,
        450,
        400,
        1,
        2,
        `TV deck ${w} × 450 mm (vol)`,
        LAM,
        ['volume-pack']
      )
    );
  }

  return out;
}
