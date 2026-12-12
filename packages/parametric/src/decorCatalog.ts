import type { CatalogItem } from '@lamna/types';
import { catalogThumbWebPath } from './catalogThumbSlug.js';
import { studioProps } from './studioProps.js';
import { kitchenCollection } from './kitchenCollections.js';

/**
 * Built-in decor / furniture / appliance catalog seed.
 *
 * Each entry supplies placement dimensions. Shared furniture code resolves a
 * bundled model by catalogue ID or builds its parametric geometry for the
 * editor and the render worker. Studio model dimensions come from their meshes.
 *
 * Categorisation
 * --------------
 * `category` is a slug consumed by the catalog browser sidebar:
 *
 *  - `decor-seating`     sofas, armchairs, lounge chairs, ottomans
 *  - `decor-tables`      coffee, side, console, dining, nest
 *  - `decor-bedding`     beds (single/queen/king), bunk, divan, headboards
 *  - `decor-rugs`        rugs in standard sizes
 *  - `decor-plants`      planters small/medium/large
 *  - `decor-art`         frames, mirrors, wall murals, slat panels
 *  - `decor-lighting`    pendants, floor lamps, table lamps, wall lamps
 *  - `decor-accessories` vases, books, cushions, throws, sculptures
 *  - `decor-outdoor`     patio chairs, swings, parasols, BBQ
 *  - `appliance-cooking` ovens, hobs, hoods, microwaves, OTGs
 *  - `appliance-cooling` fridges (single/double/SBS/French), wine chillers
 *  - `appliance-cleaning` dishwashers, washing machines, dryers
 *  - `appliance-water`   RO purifiers, water heaters, geysers
 *  - `appliance-elec`    TVs, soundbars, projectors, speakers
 *  - `appliance-comfort` ACs (split / cassette), heaters, fans
 *
 * IDs are namespaced with `built-in:decor:` so org-uploaded items with
 * matching names don't collide with the seed.
 */

type DecorKind = NonNullable<CatalogItem['decorKind']>;

const make = (
  slug: string,
  name: string,
  decorKind: DecorKind,
  category: string,
  width: number,
  depth: number,
  height: number
): CatalogItem => {
  const id = `built-in:decor:${slug}`;
  return {
    id,
    type: 'open',
    name,
    defaultWidth: width,
    defaultHeight: height,
    defaultDepth: depth,
    defaultThick: 18,
    defaultShelves: 0,
    defaultDrawers: 0,
    category,
    /** BI-C1 — second taxonomy level (same slug as leaf for decor seed). */
    subCategory: category,
    decorKind,
    catalogGroupSlug: category,
    thumbnailUrl: catalogThumbWebPath(id),
  };
};

// ---------------------------------------------------------------------------
// SEATING — sofas, lounge chairs, armchairs, benches
// ---------------------------------------------------------------------------

const SEATING: CatalogItem[] = [
  // Sofas
  make('sofa-1seat', 'Sofa · 1-seater (loveseat)', 'sofa', 'decor-seating', 900, 850, 800),
  make('sofa-2seat', 'Sofa · 2-seater', 'sofa', 'decor-seating', 1600, 900, 800),
  make('sofa-3seat', 'Sofa · 3-seater', 'sofa', 'decor-seating', 2200, 950, 800),
  make('sofa-3seat-deep', 'Sofa · 3-seater deep', 'sofa', 'decor-seating', 2400, 1100, 850),
  make('sofa-sectional-L', 'Sofa · L-sectional', 'sofa', 'decor-seating', 2800, 1800, 800),
  make('sofa-sectional-U', 'Sofa · U-sectional', 'sofa', 'decor-seating', 3200, 2200, 800),
  make('sofa-recliner', 'Recliner · 1-seat', 'sofa', 'decor-seating', 950, 1000, 1050),
  make('sofa-recliner-2', 'Recliner · 2-seat', 'sofa', 'decor-seating', 1700, 1000, 1050),
  make('sofa-chesterfield', 'Sofa · Chesterfield 3-seat', 'sofa', 'decor-seating', 2200, 950, 800),
  make('sofa-modular', 'Sofa · modular module', 'sofa', 'decor-seating', 900, 900, 800),
  // Chairs
  make('chair-lounge', 'Lounge chair', 'chair', 'decor-seating', 800, 850, 850),
  make('chair-accent', 'Accent armchair', 'chair', 'decor-seating', 750, 800, 850),
  make('chair-wingback', 'Wingback chair', 'chair', 'decor-seating', 800, 850, 1100),
  make('chair-swivel', 'Swivel chair', 'chair', 'decor-seating', 750, 750, 850),
  make('chair-rocking', 'Rocking chair', 'chair', 'decor-seating', 700, 950, 1050),
  make('chair-dining', 'Dining chair', 'chair', 'decor-seating', 450, 500, 900),
  make('chair-dining-arm', 'Dining chair · with arms', 'chair', 'decor-seating', 600, 600, 950),
  make('chair-bar-stool', 'Bar stool', 'chair', 'decor-seating', 400, 400, 750),
  make('chair-counter-stool', 'Counter stool', 'chair', 'decor-seating', 400, 400, 600),
  make('chair-bench-2', 'Bench · 2-seat', 'chair', 'decor-seating', 1200, 400, 450),
  make('chair-bench-3', 'Bench · 3-seat', 'chair', 'decor-seating', 1800, 400, 450),
  make('chair-ottoman', 'Ottoman pouf', 'chair', 'decor-seating', 600, 600, 400),
  make('chair-ottoman-storage', 'Ottoman · storage', 'chair', 'decor-seating', 1200, 450, 450),
];

// ---------------------------------------------------------------------------
// TABLES — coffee, side, console, dining, nest
// ---------------------------------------------------------------------------

const TABLES: CatalogItem[] = [
  make('dining-draped', 'Dining table · with tablecloth', 'dining', 'decor-tables', 2256, 1390, 877),
  // Coffee tables
  make('table-coffee-rect', 'Coffee table · rect', 'dining', 'decor-tables', 1200, 700, 400),
  make('table-coffee-square', 'Coffee table · square', 'dining', 'decor-tables', 800, 800, 400),
  make('table-coffee-round', 'Coffee table · round', 'dining', 'decor-tables', 900, 900, 400),
  make('table-nest-set', 'Nest of tables (3)', 'dining', 'decor-tables', 600, 400, 500),
  // Side / end tables
  make('table-side-square', 'Side table · square', 'dining', 'decor-tables', 500, 500, 550),
  make('table-side-round', 'Side table · round', 'dining', 'decor-tables', 450, 450, 550),
  make('table-side-c', 'C-table (sofa-side)', 'dining', 'decor-tables', 400, 500, 600),
  // Console
  make('table-console', 'Console table', 'dining', 'decor-tables', 1200, 350, 800),
  make('table-console-long', 'Console table · long', 'dining', 'decor-tables', 1800, 400, 800),
  // Dining
  make('dining-2', 'Dining table · 2 (bistro)', 'dining', 'decor-tables', 700, 700, 750),
  make('dining-4', 'Dining table · 4', 'dining', 'decor-tables', 1200, 800, 750),
  make('dining-4-round', 'Dining table · 4 round', 'dining', 'decor-tables', 1100, 1100, 750),
  make('dining-6', 'Dining table · 6', 'dining', 'decor-tables', 1800, 900, 750),
  make('dining-6-round', 'Dining table · 6 round', 'dining', 'decor-tables', 1500, 1500, 750),
  make('dining-8', 'Dining table · 8', 'dining', 'decor-tables', 2400, 1000, 750),
  make('dining-10', 'Dining table · 10', 'dining', 'decor-tables', 3000, 1100, 750),
  make('dining-extendable', 'Dining table · extendable 6-10', 'dining', 'decor-tables', 2200, 1000, 750),
  // Bar / counter
  make('table-bar', 'Bar height table', 'dining', 'decor-tables', 1400, 700, 1050),
  // Desks
  make('desk-1200', 'Desk 1200 mm', 'dining', 'decor-tables', 1200, 600, 750),
  make('desk-1500', 'Desk 1500 mm', 'dining', 'decor-tables', 1500, 700, 750),
  make('desk-l-shape', 'L-shape desk', 'dining', 'decor-tables', 1600, 1400, 750),
];

// ---------------------------------------------------------------------------
// BEDDING — beds, headboards, divans, bunks
// ---------------------------------------------------------------------------

const BEDDING: CatalogItem[] = [
  make('bed-single', 'Bed · Single (3 ft)', 'bed', 'decor-bedding', 990, 1900, 1100),
  make('bed-superlite', 'Bed · Super single (3.5 ft)', 'bed', 'decor-bedding', 1070, 1900, 1100),
  make('bed-double', 'Bed · Double (4 ft)', 'bed', 'decor-bedding', 1220, 1900, 1100),
  make('bed-queen', 'Bed · Queen (5 ft)', 'bed', 'decor-bedding', 1530, 2030, 1100),
  make('bed-king', 'Bed · King (6 ft)', 'bed', 'decor-bedding', 1830, 2030, 1100),
  make('bed-cal-king', 'Bed · California King', 'bed', 'decor-bedding', 1830, 2130, 1100),
  make('bed-storage', 'Bed · Queen with hydraulic storage', 'bed', 'decor-bedding', 1530, 2030, 1100),
  make('bed-divan', 'Divan · single', 'bed', 'decor-bedding', 990, 1900, 600),
  make('bed-divan-q', 'Divan · queen', 'bed', 'decor-bedding', 1530, 2030, 600),
  make('bed-bunk', 'Bunk bed (single over single)', 'bed', 'decor-bedding', 990, 1900, 1700),
  make('bed-loft', 'Loft bed (single, study below)', 'bed', 'decor-bedding', 990, 1900, 1850),
  make('bed-cot', 'Baby cot', 'bed', 'decor-bedding', 700, 1300, 1000),
  make('bed-headboard', 'Upholstered headboard · King', 'bed', 'decor-bedding', 1830, 100, 1200),
  make('bed-platform', 'Platform bed · King', 'bed', 'decor-bedding', 1830, 2030, 350),
];

// ---------------------------------------------------------------------------
// RUGS
// ---------------------------------------------------------------------------

const RUGS: CatalogItem[] = [
  make('rug-runner', 'Rug · runner 60×200 cm', 'rug', 'decor-rugs', 600, 2000, 10),
  make('rug-1x2', 'Rug · 1×2 m', 'rug', 'decor-rugs', 1000, 2000, 10),
  make('rug-150x210', 'Rug · 150×210 cm', 'rug', 'decor-rugs', 1500, 2100, 10),
  make('rug-2x3', 'Rug · 2×3 m', 'rug', 'decor-rugs', 2000, 3000, 10),
  make('rug-240x340', 'Rug · 240×340 cm', 'rug', 'decor-rugs', 2400, 3400, 10),
  make('rug-3x4', 'Rug · 3×4 m', 'rug', 'decor-rugs', 3000, 4000, 10),
  make('rug-round-150', 'Rug · round Ø150 cm', 'rug', 'decor-rugs', 1500, 1500, 10),
  make('rug-round-200', 'Rug · round Ø200 cm', 'rug', 'decor-rugs', 2000, 2000, 10),
];

// ---------------------------------------------------------------------------
// PLANTS — planter sizes
// ---------------------------------------------------------------------------

const PLANTS: CatalogItem[] = [
  make('plant-tabletop-haworthia', 'Haworthia · tabletop planter', 'plant', 'decor-plants', 168, 185, 267),
  make('plant-foliage-pot', 'Foliage planter · ceramic pot', 'plant', 'decor-plants', 480, 480, 680),
  make('plant-tabletop', 'Plant · tabletop succulent', 'plant', 'decor-plants', 150, 150, 200),
  make('plant-small', 'Plant · small (snake)', 'plant', 'decor-plants', 250, 250, 500),
  make('plant-small-2', 'Plant · small (peace lily)', 'plant', 'decor-plants', 350, 350, 700),
  make('plant-medium', 'Plant · medium (areca)', 'plant', 'decor-plants', 500, 500, 1200),
  make('plant-large', 'Plant · large (fiddle-leaf fig)', 'plant', 'decor-plants', 600, 600, 1800),
  make('plant-xl', 'Plant · XL (palm 2.4 m)', 'plant', 'decor-plants', 900, 900, 2400),
  make('plant-bonsai', 'Plant · bonsai', 'plant', 'decor-plants', 350, 350, 350),
  make('plant-hanging', 'Plant · hanging trail', 'plant', 'decor-plants', 250, 250, 600),
];

// ---------------------------------------------------------------------------
// ART — frames, mirrors, murals
// ---------------------------------------------------------------------------

const ART: CatalogItem[] = [
  make('art-timber-slat-panel', 'Timber slat wall panel', 'art', 'decor-art', 960, 34, 2480),
  make('art-frame-a4', 'Art frame · A4 portrait', 'art', 'decor-art', 250, 30, 350),
  make('art-frame-a3', 'Art frame · A3 portrait', 'art', 'decor-art', 350, 30, 500),
  make('art-frame-small', 'Art frame · small (60×40)', 'art', 'decor-art', 600, 50, 400),
  make('art-frame-medium', 'Art frame · medium (90×60)', 'art', 'decor-art', 900, 50, 600),
  make('art-frame-large', 'Art frame · large (120×80)', 'art', 'decor-art', 1200, 50, 800),
  make('art-frame-xl', 'Art frame · XL (180×120)', 'art', 'decor-art', 1800, 50, 1200),
  make('art-gallery-3', 'Art · gallery wall (3-piece)', 'art', 'decor-art', 1500, 30, 800),
  make('art-mural', 'Wall mural panel', 'art', 'decor-art', 2400, 20, 2400),
  make('art-mirror-round', 'Mirror · round Ø900', 'art', 'decor-art', 900, 30, 900),
  make('art-vanity-mirror', 'Vanity mirror · oval brass frame', 'art', 'decor-art', 650, 40, 900),
  make('art-mirror-rect', 'Mirror · rect 600×1500', 'art', 'decor-art', 600, 30, 1500),
  make('art-mirror-arch', 'Mirror · arch 700×1800', 'art', 'decor-art', 700, 30, 1800),
  make('art-clock', 'Wall clock Ø450', 'art', 'decor-art', 450, 50, 450),
];

// ---------------------------------------------------------------------------
// LIGHTING (decor side; the *engineered* fixtures with photometrics live in
// `lighting.ts`).
// ---------------------------------------------------------------------------

const LIGHTING: CatalogItem[] = [
  make('lt-chandelier-classic', 'Chandelier · traditional', 'art', 'decor-lighting', 746, 816, 798),
  make('lt-pendant-small', 'Pendant · small Ø250', 'art', 'decor-lighting', 250, 250, 350),
  make('lt-pendant-large', 'Pendant · large Ø450', 'art', 'decor-lighting', 450, 450, 500),
  make('lt-pendant-bell', 'Bell pendant · spun metal', 'art', 'decor-lighting', 255, 255, 870),
  make('lt-pendant-tube', 'Tube pendant · matte metal', 'art', 'decor-lighting', 54, 54, 720),
  make('lt-pendant-cluster', 'Pendant · cluster (3-arm)', 'art', 'decor-lighting', 600, 600, 800),
  make('lt-chandelier', 'Chandelier · medium', 'art', 'decor-lighting', 800, 800, 800),
  make('lt-chandelier-linear', 'Chandelier · linear opal globes', 'art', 'decor-lighting', 1100, 170, 600),
  make('lt-floor', 'Floor lamp · standing', 'art', 'decor-lighting', 350, 350, 1600),
  make('lt-floor-arc', 'Floor lamp · arc', 'art', 'decor-lighting', 1600, 350, 2000),
  make('lt-table', 'Table lamp', 'art', 'decor-lighting', 300, 300, 550),
  make('lt-table-tall', 'Table lamp · tall', 'art', 'decor-lighting', 350, 350, 750),
  make('lt-wall-sconce', 'Wall sconce', 'art', 'decor-lighting', 200, 150, 350),
  make('lt-task', 'Task lamp / desk', 'art', 'decor-lighting', 250, 200, 500),
  make('lt-tracklight', 'Track light · 4-spot 1.2 m', 'art', 'decor-lighting', 1200, 80, 80),
];

// ---------------------------------------------------------------------------
// ACCESSORIES — vases, books, cushions, throws, sculptures
// ---------------------------------------------------------------------------

const ACCESSORIES: CatalogItem[] = [
  make('acc-cushion-pair', 'Throw pillows · woven pair', 'art', 'decor-accessories', 1022, 627, 450),
  make('acc-vase-small', 'Vase · small', 'art', 'decor-accessories', 150, 150, 250),
  make('acc-vase-medium', 'Vase · medium', 'art', 'decor-accessories', 250, 250, 400),
  make('acc-vase-tall', 'Vase · tall floor', 'art', 'decor-accessories', 350, 350, 900),
  make('acc-bowl', 'Decor bowl', 'art', 'decor-accessories', 400, 400, 100),
  make('acc-tray', 'Decor tray', 'art', 'decor-accessories', 500, 350, 50),
  make('acc-books', 'Book stack', 'art', 'decor-accessories', 280, 200, 180),
  make('acc-bookend', 'Bookend pair', 'art', 'decor-accessories', 150, 150, 200),
  make('acc-cushion', 'Cushion · 45×45', 'art', 'decor-accessories', 450, 100, 450),
  make('acc-cushion-l', 'Cushion · 60×60', 'art', 'decor-accessories', 600, 100, 600),
  make('acc-throw', 'Throw blanket', 'art', 'decor-accessories', 1000, 720, 180),
  make('acc-pillow', 'Bed pillow · cotton', 'art', 'decor-accessories', 680, 440, 135),
  make('acc-blanket-folded', 'Blanket · folded wool', 'art', 'decor-accessories', 680, 420, 84),
  make('acc-quilt', 'Quilt · channel stitched', 'art', 'decor-accessories', 1420, 1150, 160),
  make('acc-curtains', 'Curtains · double panel', 'art', 'decor-accessories', 1800, 130, 2300),
  make('acc-venetian-blind', 'Venetian blind', 'art', 'decor-accessories', 1400, 64, 2200),
  make('acc-sculpture', 'Sculpture · small', 'art', 'decor-accessories', 250, 250, 350),
  make('acc-candle', 'Candle pillar set', 'art', 'decor-accessories', 200, 200, 250),
];

// ---------------------------------------------------------------------------
// OUTDOOR / PATIO
// ---------------------------------------------------------------------------

const OUTDOOR: CatalogItem[] = [
  make('out-chair', 'Patio chair', 'chair', 'decor-outdoor', 600, 650, 800),
  make('out-lounger', 'Sun lounger', 'chair', 'decor-outdoor', 700, 1900, 350),
  make('out-table-4', 'Patio table · 4', 'dining', 'decor-outdoor', 1200, 750, 750),
  make('out-table-6', 'Patio table · 6', 'dining', 'decor-outdoor', 1800, 900, 750),
  make('out-swing', 'Garden swing 2-seat', 'sofa', 'decor-outdoor', 1700, 1100, 1900),
  make('out-bbq', 'BBQ grill', 'appliance', 'decor-outdoor', 1300, 600, 1100),
  make('out-parasol', 'Parasol Ø300', 'plant', 'decor-outdoor', 3000, 3000, 2400),
  make('out-firepit', 'Fire pit', 'art', 'decor-outdoor', 800, 800, 350),
];

// ---------------------------------------------------------------------------
// APPLIANCES — cooking, cooling, cleaning, water, electronics, comfort
// ---------------------------------------------------------------------------

const COOKING: CatalogItem[] = [
  make('app-oven-built', 'Built-in oven 60 cm', 'appliance', 'appliance-cooking', 600, 560, 600),
  make('app-oven-double', 'Double oven 60 cm', 'appliance', 'appliance-cooking', 600, 560, 900),
  make('app-mw-built', 'Built-in microwave', 'appliance', 'appliance-cooking', 600, 380, 380),
  make('app-mw-counter', 'Countertop microwave', 'appliance', 'appliance-cooking', 500, 400, 300),
  make('app-otg', 'OTG / convection', 'appliance', 'appliance-cooking', 600, 450, 380),
  make('app-hob-2', 'Gas hob · 2-burner', 'appliance', 'appliance-cooking', 350, 510, 90),
  make('app-hob-3', 'Gas hob · 3-burner', 'appliance', 'appliance-cooking', 600, 510, 90),
  make('app-hob-4', 'Gas hob · 4-burner', 'appliance', 'appliance-cooking', 600, 510, 90),
  make('app-hob-5', 'Gas hob · 5-burner', 'appliance', 'appliance-cooking', 900, 510, 90),
  make('app-induction-2', 'Induction · 2-zone', 'appliance', 'appliance-cooking', 300, 520, 60),
  make('app-induction-4', 'Induction · 4-zone', 'appliance', 'appliance-cooking', 600, 520, 60),
  make('app-cooktop-domino', 'Domino cooktop 30 cm', 'appliance', 'appliance-cooking', 300, 520, 60),
  make('app-hood-60', 'Chimney hood 60 cm', 'appliance', 'appliance-cooking', 600, 500, 700),
  make('app-hood-90', 'Chimney hood 90 cm', 'appliance', 'appliance-cooking', 900, 500, 700),
  make('app-hood-island', 'Island hood 90 cm', 'appliance', 'appliance-cooking', 900, 600, 700),
  make('app-coffee-built', 'Built-in coffee machine', 'appliance', 'appliance-cooking', 600, 470, 450),
  make('app-warming', 'Warming drawer 60 cm', 'appliance', 'appliance-cooking', 600, 540, 140),
  make('app-toaster', 'Toaster (4-slice)', 'appliance', 'appliance-cooking', 350, 250, 200),
  make('app-kettle', 'Electric kettle', 'appliance', 'appliance-cooking', 220, 170, 250),
];

const COOLING: CatalogItem[] = [
  make('app-fridge-1d', 'Fridge · single-door (190 L)', 'appliance', 'appliance-cooling', 550, 600, 1230),
  make('app-fridge-2d', 'Fridge · double-door (260 L)', 'appliance', 'appliance-cooling', 550, 650, 1500),
  make('app-fridge-2d-l', 'Fridge · double-door (335 L)', 'appliance', 'appliance-cooling', 600, 650, 1700),
  make('app-fridge-sage-column', 'Fridge freezer · sage enamel', 'appliance', 'appliance-cooling', 615, 708, 1824),
  make('app-fridge-white-enamel', 'Fridge freezer · gloss white', 'appliance', 'appliance-cooling', 600, 717, 1850),
  make('app-fridge-sbs', 'Fridge · side-by-side (570 L)', 'appliance', 'appliance-cooling', 900, 720, 1780),
  make('app-fridge-french', 'Fridge · French door (650 L)', 'appliance', 'appliance-cooling', 900, 720, 1810),
  make('app-fridge-built', 'Fridge · built-in 60 cm', 'appliance', 'appliance-cooling', 540, 545, 1770),
  make('app-fridge-mini', 'Mini fridge', 'appliance', 'appliance-cooling', 450, 470, 850),
  make('app-freezer-chest', 'Chest freezer 200 L', 'appliance', 'appliance-cooling', 950, 530, 850),
  make('app-wine-built', 'Wine cooler · built-in', 'appliance', 'appliance-cooling', 600, 580, 880),
  make('app-wine-tall', 'Wine cooler · tall (40-bottle)', 'appliance', 'appliance-cooling', 500, 580, 1300),
];

const CLEANING: CatalogItem[] = [
  make('app-dw-built', 'Dishwasher · built-in 60 cm', 'appliance', 'appliance-cleaning', 600, 580, 815),
  make('app-dw-slim', 'Dishwasher · slim 45 cm', 'appliance', 'appliance-cleaning', 450, 580, 815),
  make('app-dw-counter', 'Dishwasher · countertop', 'appliance', 'appliance-cleaning', 550, 500, 440),
  make('app-wm-fl', 'Washing machine · front-load', 'appliance', 'appliance-cleaning', 600, 580, 850),
  make('app-wm-tl', 'Washing machine · top-load', 'appliance', 'appliance-cleaning', 580, 600, 950),
  make('app-dryer', 'Dryer · 8 kg', 'appliance', 'appliance-cleaning', 600, 600, 850),
  make('app-washdry', 'Washer-dryer combo', 'appliance', 'appliance-cleaning', 600, 600, 850),
  make('app-vacuum', 'Robot vacuum dock', 'appliance', 'appliance-cleaning', 350, 100, 100),
];

const WATER: CatalogItem[] = [
  make('acc-inset-sink', 'Inset stainless basin · Ø480', 'art', 'appliance-sanitary', 480, 480, 180),
  make('bath-pedestal-basin', 'Pedestal washbasin', 'appliance', 'appliance-sanitary', 560, 460, 850),
  make('bath-close-coupled-wc', 'Close-coupled WC', 'appliance', 'appliance-sanitary', 390, 680, 790),
  make('bath-shower-column', 'Rain shower column', 'appliance', 'appliance-sanitary', 240, 420, 2150),
  make('app-ro', 'RO water purifier', 'appliance', 'appliance-water', 380, 250, 510),
  make('app-water-cooler', 'Water dispenser', 'appliance', 'appliance-water', 320, 320, 980),
  make('app-geyser-15', 'Geyser · 15 L', 'appliance', 'appliance-water', 460, 280, 510),
  make('app-geyser-25', 'Geyser · 25 L', 'appliance', 'appliance-water', 480, 320, 580),
  make('app-instant-3', 'Instant geyser · 3 L', 'appliance', 'appliance-water', 250, 200, 280),
];

const ELECTRONICS: CatalogItem[] = [
  make('app-tv-32', 'TV · 32"', 'appliance', 'appliance-elec', 730, 80, 460),
  make('app-tv-43', 'TV · 43"', 'appliance', 'appliance-elec', 970, 80, 580),
  make('app-tv-50', 'TV · 50"', 'appliance', 'appliance-elec', 1130, 80, 670),
  make('app-tv-55', 'TV · 55"', 'appliance', 'appliance-elec', 1240, 80, 730),
  make('app-tv-65', 'TV · 65"', 'appliance', 'appliance-elec', 1460, 80, 850),
  make('app-tv-75', 'TV · 75"', 'appliance', 'appliance-elec', 1680, 80, 970),
  make('app-tv-85', 'TV · 85"', 'appliance', 'appliance-elec', 1900, 80, 1090),
  make('app-tv-100', 'TV · 100" projector-class', 'appliance', 'appliance-elec', 2230, 80, 1280),
  make('app-soundbar', 'Soundbar', 'appliance', 'appliance-elec', 1100, 100, 80),
  make('app-soundbar-l', 'Soundbar · 5.1.2 Atmos', 'appliance', 'appliance-elec', 1200, 130, 90),
  make('app-subwoofer', 'Subwoofer', 'appliance', 'appliance-elec', 320, 320, 410),
  make('app-bookshelf-spk', 'Bookshelf speaker (pair)', 'appliance', 'appliance-elec', 200, 250, 350),
  make('app-floor-spk', 'Floor speaker (pair)', 'appliance', 'appliance-elec', 250, 350, 1100),
  make('app-projector', 'Ceiling projector', 'appliance', 'appliance-elec', 320, 250, 120),
  make('app-screen-100', 'Projector screen · 100"', 'appliance', 'appliance-elec', 2230, 50, 1280),
  make('app-router', 'Wi-Fi router', 'appliance', 'appliance-elec', 230, 150, 50),
  make('app-console', 'Game console', 'appliance', 'appliance-elec', 300, 250, 100),
];

const COMFORT: CatalogItem[] = [
  make('app-ac-split', 'AC · split indoor 1.5 T', 'appliance', 'appliance-comfort', 990, 220, 320),
  make('app-ac-split-2t', 'AC · split indoor 2 T', 'appliance', 'appliance-comfort', 1080, 220, 340),
  make('app-ac-cassette', 'AC · cassette 4-way', 'appliance', 'appliance-comfort', 840, 840, 240),
  make('app-ac-window', 'AC · window 1.5 T', 'appliance', 'appliance-comfort', 660, 565, 425),
  make('app-ac-portable', 'AC · portable', 'appliance', 'appliance-comfort', 460, 400, 760),
  make('app-fan-ceiling', 'Ceiling fan Ø1200', 'appliance', 'appliance-comfort', 1200, 1200, 350),
  make('app-fan-tower', 'Tower fan', 'appliance', 'appliance-comfort', 320, 320, 1100),
  make('app-fan-pedestal', 'Pedestal fan', 'appliance', 'appliance-comfort', 500, 500, 1300),
  make('app-air-purifier', 'Air purifier', 'appliance', 'appliance-comfort', 350, 250, 600),
  make('app-heater', 'Room heater', 'appliance', 'appliance-comfort', 400, 200, 450),
];

/**
 * Full built-in decor + appliance seed (~150 items). Stable order so the
 * catalog browser can group consistently.
 */
export const DECOR_SEED: CatalogItem[] = [
  ...studioProps.map(({ slug, name, kind, category, width, depth, height }) =>
    make(slug, name, kind, category, width, depth, height)),
  ...SEATING,
  ...TABLES,
  ...BEDDING,
  ...RUGS,
  ...PLANTS,
  ...ART,
  ...LIGHTING,
  ...ACCESSORIES,
  ...OUTDOOR,
  ...COOKING,
  ...COOLING,
  ...CLEANING,
  ...WATER,
  ...ELECTRONICS,
  ...COMFORT,
  ...kitchenCollection.map(({slug,name,kind,category,width,depth,height}) =>
    make(slug,name,kind,category,width,depth,height)),
];

/** Distinct decor categories surfaced in the catalog browser sidebar. */
export const DECOR_CATEGORIES: ReadonlyArray<{
  slug: string;
  label: string;
  group: 'decor' | 'appliance';
}> = [
  { slug: 'decor-seating', label: 'Seating', group: 'decor' },
  { slug: 'decor-tables', label: 'Tables', group: 'decor' },
  { slug: 'decor-bedding', label: 'Bedding', group: 'decor' },
  { slug: 'decor-rugs', label: 'Rugs', group: 'decor' },
  { slug: 'decor-plants', label: 'Plants', group: 'decor' },
  { slug: 'decor-flowers', label: 'Flowers', group: 'decor' },
  { slug: 'decor-art', label: 'Art & mirrors', group: 'decor' },
  { slug: 'decor-lighting', label: 'Lighting', group: 'decor' },
  { slug: 'decor-accessories', label: 'Accessories', group: 'decor' },
  { slug: 'decor-objects', label: 'Decor & sculpture', group: 'decor' },
  { slug: 'decor-vessels', label: 'Vases & vessels', group: 'decor' },
  { slug: 'decor-tableware', label: 'Kitchen & tableware', group: 'decor' },
  { slug: 'decor-produce', label: 'Fruit & produce', group: 'decor' },
  { slug: 'decor-study', label: 'Study & leisure', group: 'decor' },
  { slug: 'decor-storage', label: 'Storage & utility', group: 'decor' },
  { slug: 'decor-bath', label: 'Bathroom accessories', group: 'decor' },
  { slug: 'decor-textiles', label: 'Soft furnishings', group: 'decor' },
  { slug: 'decor-outdoor', label: 'Outdoor', group: 'decor' },
  { slug: 'appliance-cooking', label: 'Cooking', group: 'appliance' },
  { slug: 'appliance-cooling', label: 'Cooling', group: 'appliance' },
  { slug: 'appliance-cleaning', label: 'Laundry & cleaning', group: 'appliance' },
  { slug: 'appliance-water', label: 'Water', group: 'appliance' },
  { slug: 'appliance-sanitary', label: 'Sanitary fixtures', group: 'appliance' },
  { slug: 'appliance-elec', label: 'Electronics', group: 'appliance' },
  { slug: 'appliance-comfort', label: 'Climate & fans', group: 'appliance' },
];
