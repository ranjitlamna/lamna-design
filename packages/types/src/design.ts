import { RoomRenderSetupSchema } from './renderLighting.js';
import { MetalDrawerProfileSchema } from './metalDrawerProfile.js';
import { z } from 'zod';
import { ConstructionMethodSchema, ConstructionMethodTypeDefaultSchema } from './construction-method.js';
import { ModuleTypeSchema } from './module-type.js';
export { ModuleTypeSchema, type ModuleType } from './module-type.js';

// All linear units are millimetres. See docs/COORDINATES.md.


// Legacy `shelf` is kept for carcass generator; CAD imports may use `shelf_fixed` / `shelf_adjustable`.
export const PanelTypeSchema = z.enum([
  'left',
  'right',
  'top',
  'bottom',
  'back',
  'shelf',
  'shelf_fixed',
  'shelf_adjustable',
  'drawer_front',
  'drawer_bottom',
  'drawer_side',
  'drawer_back',
  'shutter',
  'facia',
  'other',
]);
export type PanelType = z.infer<typeof PanelTypeSchema>;

export const ViewModeSchema = z.enum(['top', 'front', 'left', 'right', 'back', 'bottom']);
export type ViewMode = z.infer<typeof ViewModeSchema>;

export const Point2DSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type Point2D = z.infer<typeof Point2DSchema>;

const idString = z.string().min(1).max(128);
const safeName = z.string().min(1).max(200);
const positiveDim = z.number().positive().max(100_000); // 100m hard ceiling
const nonNegativeDim = z.number().nonnegative().max(100_000);

export const FinishSampleSizeSchema = z.object({
  widthMm: z.number().min(50).max(10000),
  heightMm: z.number().min(50).max(10000),
});

const bandSkuOrNone = z.union([z.string().max(64), z.literal('none')]);

/**
 * Tiling / groove / inlay sketch on a shutter face (BI-INF-D1).
 * `poly` is 0–1 UV on the panel face (x = width, y = height).
 * Groove regions are UV *centerlines* (2+ points); `grooveWidthMm` is physical and does not scale.
 */
export const ShutterFaceRegionSchema = z.object({
  id: idString,
  poly: z.array(Point2DSchema).min(2).max(64),
  finishId: z.string().max(120).optional(),
  cutSeparately: z.boolean().optional(),
  stockMaterial: z.string().trim().min(1).max(120).optional(),
  depthMm: z.number().min(0).max(80).optional(),
  kind: z.enum(['panel', 'groove', 'inlay']),
});
export type ShutterFaceRegion = z.infer<typeof ShutterFaceRegionSchema>;

export const ShutterFaceDesignSchema = z.object({
  regions: z.array(ShutterFaceRegionSchema).max(64),
  grooveWidthMm: z.number().min(0.5).max(40).optional(),
});
export type ShutterFaceDesign = z.infer<typeof ShutterFaceDesignSchema>;

export const PanelDefinitionSchema = z.object({
  id: idString,
  type: PanelTypeSchema,
  name: z.string().min(1).max(120),
  width: positiveDim,
  length: positiveDim,
  thick: positiveDim,
  /**
   * Optional expression (mm) evaluated against carcass + {@link CustomModuleSchema.parameters}.
   * Names: `width`, `height`, `depth`, `thick`, `shelves`, `drawers`, `drawerHeight`, plus custom param names.
   * When empty, numeric `width` / `length` / `thick` are used as-is.
   */
  widthExpr: z.string().max(200).optional(),
  lengthExpr: z.string().max(200).optional(),
  thickExpr: z.string().max(200).optional(),
  copies: z.number().int().min(1).max(1000),
  material: z.string().min(1).max(120),
  f: z.string().max(64),
  b: z.string().max(64),
  l: z.string().max(64),
  r: z.string().max(64),
  /**
   * Per-edge band SKU in flat 2D panel view (top/bottom/left/right of the
   * blank). When a field is set it overrides the corresponding f/b/l/r
   * slot (see `resolvePanelDefinitionEdges` in `@lamna/parametric` cutlist).
   */
  edgeBands: z
    .object({
      top: bandSkuOrNone.optional(),
      bottom: bandSkuOrNone.optional(),
      left: bandSkuOrNone.optional(),
      right: bandSkuOrNone.optional(),
    })
    .optional(),
  /** Optional shutter-face tiling / grooves for `type: 'shutter'` (D1). */
  shutterFace: ShutterFaceDesignSchema.optional(),
});
export type PanelDefinition = z.infer<typeof PanelDefinitionSchema>;

/** Author-defined numeric parameter for Component Designer (T-W4a). */
export const CustomModuleParameterSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'Use letters, digits, underscore; must start with a letter'),
  min: z.number().finite(),
  max: z.number().finite(),
  default: z.number().finite(),
  unit: z.string().max(16).optional(),
});
export type CustomModuleParameter = z.infer<typeof CustomModuleParameterSchema>;

export const StockCoreSchema = z.enum(['BWP', 'HDHMR', 'RELWOOD', 'MDF', 'BOARD', 'WPC', 'BWR', 'COMM']);
export type StockCore = z.infer<typeof StockCoreSchema>;

export const ProjectSheetSchema = z.object({
  projectId: z.number().int().positive(),
  materialId: z.number().int().positive(),
  catalogueName: z.string().min(1).max(1000),
  finish: safeName,
  core: StockCoreSchema,
  thick: z.number().positive(),
  width: z.number().positive(),
  length: z.number().positive(),
  hasGrain: z.boolean(),
  /** Stable supplier code carried onto the bill, the label, and Plus. */
  supplierCode: z.string().max(80).optional(),
  /** Plus withdrew this sheet. Issue must stop and name the affected pieces. */
  withdrawn: z.boolean().optional(),
});
export type ProjectSheet = z.infer<typeof ProjectSheetSchema>;

export function sheetScheduleKey(finish: string, core: StockCore | undefined, thick: number): string {
  return JSON.stringify([finish.trim().toLowerCase(), core, thick]);
}

export const ProjectLaminateSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(240),
});
export const EDGE_BAND_THICKNESSES_MM = [0.8, 1, 1.3, 2] as const;
export const PanelMaterialsSchema = z.object({
  core: z.string().max(120).optional(),
  inner: ProjectLaminateSchema.nullable().optional(),
  outer: ProjectLaminateSchema.nullable().optional(),
  edgeBandCode: z.string().max(24).nullable().optional(),
  edgeBandThicknessMm: z.union([z.literal(0.8), z.literal(1), z.literal(1.3), z.literal(2)]).optional(),
  edgeBandMode: z.enum(['matching', 'contrast']).optional(),
  edgeBandContrast: ProjectLaminateSchema.optional(),
});
export const CutlistRowSchema = z.object({
  panelMaterials: PanelMaterialsSchema.optional(),
  edgeBandCodes: z.array(z.string().max(24)).max(4).optional(),
  finishCatalogue: z.object({ manufacturer: z.string(), code: z.string(), laminateMasterId: z.number().int().positive().optional() }).optional(),
  shutterDatum: z.array(z.object({
    sku: z.string().min(1).max(120), frontKey: z.string().min(1).max(256),
    cupX: z.number().finite(), cupY: z.number().finite(), screwX: z.number().finite(), right: z.boolean(),
  })).max(999).optional(),
  stockSelection: ProjectSheetSchema.optional(),
  panel: z.string().min(1).max(120),
  copies: z.number().int().min(1).max(10_000),
  thick: positiveDim,
  width: positiveDim,
  length: positiveDim,
  material: z.string().min(1).max(160),
  stockCore: StockCoreSchema.optional(),
  finishMaterial: z.string().min(1).max(120).optional(),
  f: z.string().max(64),
  b: z.string().max(64),
  l: z.string().max(64),
  r: z.string().max(64),
  info: z.string().max(500).default(''),
  /**
   * Module-level order multiplier (A5). Cutlist stays one row; labels / nest
   * expand via `copies * (qty ?? 1)`. Omit = 1.
   */
  qty: z.number().int().min(1).max(10_000).optional(),
  /** `profile` = running-length moulding / cornice (A7). Omit = panel. */
  kind: z.enum(['panel', 'profile']).optional(),
  /** CNC workpiece rotation chosen to clear machine keep-outs (A6). */
  cncRotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
  grain: z.enum(['length', 'width', 'none']).optional(),
  /** Panel outline for shaped parts (default rectangular bbox). */
  shape: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('rect'),
        holesMm: z.array(z.array(z.tuple([z.number(), z.number()])).min(3).max(500)).max(200).optional(),
      }),
      z.object({
        kind: z.literal('contour'),
        outlineMm: z.array(z.tuple([z.number(), z.number()])).min(3).max(500),
        holesMm: z.array(z.array(z.tuple([z.number(), z.number()])).min(3).max(500)).max(200).optional(),
      }),
    ])
    .optional(),
  /** True-shape nesting footprint hint (see `@lamna/cutlist-engine`). */
  footprint: z.enum(['rect', 'l-cut', 'contour']).optional(),
  contourVertices: z.array(z.tuple([z.number(), z.number()])).max(500).optional(),
  notchW: z.number().nonnegative().max(100_000).optional(),
  notchH: z.number().nonnegative().max(100_000).optional(),
  notchCorner: z.enum(['bl', 'br', 'tl', 'tr']).optional(),
  /** Owning room for a free-standing part such as a scribe filler. */
  roomId: idString.optional(),
  /** Design module that produced this row. Labels use it so two cabinets can share a panel name. */
  moduleId: z.string().min(1).max(128).optional(),
});
export type CutlistRow = z.infer<typeof CutlistRowSchema>;

export const CustomCarcassDefaultsSchema = z.object({
  thick: positiveDim, shelves: z.number().int().min(0).max(100), drawers: z.number().int().min(0).max(100), drawerHeight: positiveDim,
});
export type CustomCarcassDefaults = z.infer<typeof CustomCarcassDefaultsSchema>;

export const CustomModuleSchema = z.object({
  id: idString,
  name: safeName,
  panels: z.array(PanelDefinitionSchema).max(500),
  defaultWidth: positiveDim,
  defaultHeight: positiveDim,
  defaultDepth: positiveDim,
  carcassDefaults: CustomCarcassDefaultsSchema.optional(),
  /** Named numeric params (sliders) for expressions on panels. */
  parameters: z.array(CustomModuleParameterSchema).max(40).optional(),
  createdAt: z.string().optional(),
});
export type CustomModule = z.infer<typeof CustomModuleSchema>;

/** Extra catalog SKUs (hinges, finishes, etc.) tied to a placed module for quote/BOM. */
export const HardwareSheetRefSchema = z.object({
  fileName: z.string().min(1).max(180),
  url: z.string().max(500).regex(/^\/uploads\/\d+\/hardware-specs\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(pdf|png|jpe?g|webp|gif)$/i),
});
export type HardwareSheetRef = z.infer<typeof HardwareSheetRefSchema>;

export const CatalogAccessoryRefSchema = z.object({
  catalogItemId: idString,
  metalDrawerProfile: MetalDrawerProfileSchema.optional(),
  fittingFamily: z.string().max(120).optional(),
  hardwareVariant: z.object({
    nominalSizeMm: z.number().finite().positive().optional(), requiresMinSpaceMm: z.number().finite().positive().optional(),
    typeId: z.number().int().positive(), sizeId: z.number().int().positive(),
    name: z.string().min(1).max(160), sizeLabel: z.string().min(1).max(120),
    brand: z.string().max(120).optional(),
    revision: z.string().max(40).optional(),
    datum: z.string().max(80).optional(),
    /** SHA-256 of the approved sheet. A catalogue name is not this digest. */
    documentDigest: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
    handedness: z.enum(['left', 'right', 'either']).optional(),
    /** Panel name this hole table is allowed to drill. */
    targetPart: z.string().max(120).optional(),
    /** Face token written on the bore, such as F. */
    face: z.string().min(1).max(4).optional(),
    /** Hole table from the signed sheet. Absent holes are not invented from the SKU. */
    holes: z.array(z.object({
      xMm: z.number().finite(),
      yMm: z.number().finite(),
      diameterMm: z.number().positive().max(80),
      depthMm: z.number().positive().max(40),
    })).max(40).optional(),
    sheets: z.array(HardwareSheetRefSchema).max(12),
  }).optional(),
  qualification: z.enum(['qualified', 'unresolved']).optional(),
  hingeMounts: z.array(z.object({
    frontKey: z.string().min(1).max(256),
    side: z.enum(['left', 'right']),
    heightMm: z.number().finite().nonnegative(),
    setbackMm: z.union([z.literal(3), z.literal(4), z.literal(4.5), z.literal(5), z.literal(6), z.literal(7)]),
  })).max(999).optional(),
  /** Vendor code captured when a hardware catalog item is attached. */
  hardwareSku: z.string().trim().min(1).max(120).optional(),
  qty: z.number().int().min(1).max(999).optional(),
  /** Optional UX hint, e.g. `hinge`, `handle-finish`. */
  role: z.string().max(40).optional(),
});
export type CatalogAccessoryRef = z.infer<typeof CatalogAccessoryRefSchema>;

/** Reference to a boolean tool or target solid in the same room. */
export const CsgEntityRefSchema = z.object({
  kind: z.enum(['module', 'sweep-solid']),
  entityId: idString,
});
export type CsgEntityRef = z.infer<typeof CsgEntityRefSchema>;

export const CsgOpSchema = z.object({
  id: idString,
  op: z.enum(['union', 'subtract', 'intersect']),
  toolRef: CsgEntityRefSchema,
});
export type CsgOp = z.infer<typeof CsgOpSchema>;

/** Countertop defaults in global K&W prefs (T-W6a). */
export const KwCountertopPrefsSchema = z.object({
  material: z.string().max(120).optional(),
  thicknessMm: z.number().min(8).max(120).optional(),
  edgeProfile: z.enum(['square', 'eased', 'bullnose', 'mitred', 'ogee']).optional(),
});
export type KwCountertopPrefs = z.infer<typeof KwCountertopPrefsSchema>;

/** Skirting / plinth strip defaults in global K&W prefs (T-W6a). */
export const KwSkirtingPrefsSchema = z.object({
  material: z.string().max(120).optional(),
  thicknessMm: z.number().min(0).max(80).optional(),
  edgeProfile: z.enum(['square', 'eased', 'bullnose', 'mitred', 'ogee']).optional(),
});
export type KwSkirtingPrefs = z.infer<typeof KwSkirtingPrefsSchema>;

export const CARCASE_CORE_OPTIONS = [
  'MR Plywood', 'BWR Plywood', 'BWP Plywood', 'Interior MDF', 'Exterior MDF', 'HDHMR', 'Relwood', 'WPC',
] as const;
export const DEFAULT_SHUTTER_CORE = 'HDHMR';
export const SHUTTER_CORE_OPTIONS = [...CARCASE_CORE_OPTIONS, 'Blockboard'] as const;

export function defaultProjectCarcaseCore(roomCategory: string | undefined, unitType: string): string {
  if (unitType === 'massing') return '';
  if (roomCategory === 'kitchen') {
    if (unitType === 'base' || unitType === 'wall-ro') return 'BWP Plywood';
    if (['wall', 'loft', 'tall', 'corner'].includes(unitType)) return 'MR Plywood';
    return '';
  }
  if (roomCategory === 'living' || roomCategory === 'bedroom' || roomCategory === 'dining' || roomCategory === 'office') return 'MR Plywood';
  return roomCategory === 'utility' || roomCategory === 'outdoor' || roomCategory === 'balcony' ? 'BWP Plywood' : '';
}

export const ProjectMaterialRuleSchema = z.object({
  roomCategory: z.string().max(60),
  unitType: z.union([ModuleTypeSchema, z.enum(['wall-ro', 'loft', 'tall'])]),
  carcassCore: z.string().max(120),
  shutterCore: z.string().max(120).transform(core => core === 'HDFM' ? DEFAULT_SHUTTER_CORE : core),
  inner: ProjectLaminateSchema.nullable(),
  edgeBandCode: z.string().max(24),
  hingeSku: z.string().max(120),
  runnerSku: z.string().max(120).optional(),
  tandemSku: z.string().max(120).optional(),
});
export const ProjectSettingsSchema = z.object({
  rules: z.array(ProjectMaterialRuleSchema).max(100),
  bands: z.array(z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,24}$/),
    laminate: ProjectLaminateSchema,
  })).max(200),
}).refine(value => new Set(value.bands.map(band => band.code)).size === value.bands.length, {
  message: 'Each edge-band code must be unique within the project',
}).refine(value => new Set(value.rules.map(rule => rule.roomCategory + ':' + rule.unitType)).size === value.rules.length, {
  message: 'Each room category and unit type can have one rule',
});
export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;
export type PanelMaterials = z.infer<typeof PanelMaterialsSchema>;
export const PanelSheenSchema = z.enum(['matte', 'low-sheen', 'satin', 'gloss', 'filled-pore-gloss', 'open-pore-gloss', 'suede-hpl']);
export const EdgeBandSheenSchema = PanelSheenSchema.exclude(['suede-hpl', 'low-sheen', 'filled-pore-gloss', 'open-pore-gloss']);
export type PanelSheen = z.infer<typeof PanelSheenSchema>;
export interface LaminateSample {
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  offsetXmm: number;
  offsetYmm: number;
  lockProportions?: boolean;
  wrap?: 'repeat' | 'mirror';
}
const LaminateSampleSchema: z.ZodType<LaminateSample> = z.object({
  widthMm: positiveDim, heightMm: positiveDim,
  lockProportions: z.boolean().optional(),
  wrap: z.enum(['repeat', 'mirror']).optional(),
  rotationDeg: z.number().finite().min(-360).max(360),
  offsetXmm: z.number().finite(), offsetYmm: z.number().finite(),
});
export const PanelSampleSchema = z.object({ outer: LaminateSampleSchema.optional(), inner: LaminateSampleSchema.optional() });
export type PanelSample = z.infer<typeof PanelSampleSchema>;

export const ModuleSchema = z.object({
  id: idString,
  type: ModuleTypeSchema,
  materialRule: ProjectMaterialRuleSchema.optional(),
  wallRo: z.boolean().optional(),
  edgeBanding: z.object({
    exposed: z.array(z.enum(['left', 'right', 'top', 'bottom'])).max(4),
    projectCodes: z.record(z.string().max(24), z.string().max(24)),
  }).optional(),
  panelMaterials: z.record(z.string().max(240), PanelMaterialsSchema).optional(),
  panelSamples: z.record(z.string().max(240), PanelSampleSchema).optional(),
  /** Linear light colour filter for the visible inside face of the cabinet back. */
  backPanelInnerTint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Presentation roundover on solid rectangular cabinet fronts. */
  frontEdgeRadiusMm: z.number().min(1).max(8).optional(),
  /** Render standard horizontal shelves as clear glass. */
  clearGlassShelves: z.literal(true).optional(),
  panelSheen: z.record(z.string().max(240), z.object({
    outer: PanelSheenSchema.optional(),
    inner: PanelSheenSchema.optional(),
    edge: EdgeBandSheenSchema.optional(),
  })).optional(),
  x: z.number().finite(),
  y: z.number().finite(),
  width: positiveDim,
  height: positiveDim,
  depth: positiveDim,
  thick: positiveDim,
  /**
   * Back board setback from the rear face of the carcass, mm.
   * Default 12. Push/pull on the back board changes this, not the carcass depth.
   */
  backOffsetMm: z.number().min(0).max(2000).optional(),
  /** Back board thickness, mm. Default 8. */
  backThickMm: z.number().min(4).max(40).optional(),
  shutterMounting: z.enum(['full-overlay', 'half-overlay', 'inset']).optional(),
  /** Sliding wardrobe rear joint, measured from the outside left face. Omit the dimension to centre it on resize. */
  backJoint: z.object({
    bays: z.number().int().min(2).max(6).optional(),
    fromLeftMm: z.number().nonnegative().finite().optional(),
  }).optional(),
  /** Installation or fixing reference entered by the designer. */
  installationDetail: z.string().max(2000).optional(),
  /** Purchase references for the panel finishes on this unit, captured with the design revision. */
  finishReferences: z.array(z.object({
    material: z.string().min(1).max(240),
    manufacturer: z.string().max(120).optional(),
    catalogueCode: z.string().max(120).optional(),
    laminateMasterId: z.number().int().positive().optional(),
  })).optional(),
  /** Appliance opening measured from the cabinet's back-left origin. Omitted offsets centre that axis. */
  worktopCutout: z.object({
    reference: z.string().trim().min(1).max(120),
    width: positiveDim,
    depth: positiveDim,
    leftMm: nonNegativeDim.optional(),
    backMm: nonNegativeDim.optional(),
    radiusMm: nonNegativeDim.optional(),
  }).optional(),
  installationImage: z.object({
    jpeg: z.string().max(220000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/),
    caption: z.string().max(140),
  }).optional(),
  /** The designer removed a previously issued installation image. */
  installationImageRemoved: z.boolean().optional(),
  /** Decorative face stays on `material` / `faceFinish`. This is the inside face only. */
  innerFinish: z.string().max(120).optional(),
  shutterGapMm: z.number().min(0).max(30).optional(),
  mechanismNote: z.string().max(240).optional(),
  ventNote: z.string().max(240).optional(),
  meshDrawer: z.boolean().optional(),
  /** Height of the underside of a suspended unit above finished floor, mm. */
  mountBottomMm: z.number().nonnegative().finite().optional(),
  /** Blind-corner door width, mm. The rest of the front is a fixed blind panel. */
  shutterWidthMm: z.number().positive().max(5000).optional(),
  /** Cabinet-local sliding construction. Track count comes from the wardrobe system. */
  slidingFront: z.object({
    doorCount: z.number().int().min(2).max(6).optional(),
    overlapMm: z.number().min(0).max(100).optional(),
    trackClearanceMm: z.number().min(0).max(30).optional(),
    systemSku: z.string().trim().min(1).max(120).optional(),
  }).optional(),
  shelves: z.number().int().min(0).max(50),
  drawers: z.number().int().min(0).max(50),
  /** Specified gap between adjacent drawer fronts, mm. Defaults to the cabinet reveal. */
  drawerFrontGapMm: z.number().min(0).max(20).optional(),
  hingedShutterCount: z.union([z.literal(1), z.literal(2)]).optional(),
  material: z.string().min(1).max(120),
  /** Catalogue finish inherited by panels that use the whole-unit material. */
  outerLaminate: ProjectLaminateSchema.optional(),
  localMaterialId: idString.optional(),
  /** Structural grade when the body material is specified by a finish or trade name. */
  stockCore: StockCoreSchema.optional(),
  /** Finish of one physical shutter or drawer front, keyed within this cabinet. */
  frontFinishes: z.record(z.string().min(1).max(240), z.object({
    material: z.string().min(1).max(120),
    localMaterialId: idString.optional(),
    stockCore: StockCoreSchema.optional(),
  })).optional(),
  /** Finish overrides for individual compiled panels, keyed within the module. */
  panelFinishes: z.record(z.string().min(1).max(240), z.object({
    material: z.string().min(1).max(120),
    localMaterialId: idString.optional(),
    stockCore: StockCoreSchema.optional(),
  })).optional(),
  orientation: z.number().min(-360).max(360).optional(),
  /**
   * Pitch / roll for `type === 'massing'` (deg). Plan yaw stays in `orientation`.
   * Three.js order `XYZ` on the module group matches preview + IFC placement.
   */
  massingPitchDeg: z.number().min(-89).max(89).optional(),
  massingRollDeg: z.number().min(-89).max(89).optional(),
  massingRoughness: z.number().min(0).max(1).optional(),
  /** Radius of the eased edges on a rectangular modeled body, in millimetres. */
  massingEdgeRadiusMm: z.number().min(0).max(30).optional(),
  massingOakGrainDirection: z.enum(['horizontal', 'vertical']).optional(),
  /** Physical size of one repeat of the linked finish on a modeled surface. */
  massingFinishRepeat: FinishSampleSizeSchema.optional(),
  massingFinishTint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Worktop whose stone sample continues onto this modeled return. */
  massingFinishWorktopId: idString.optional(),
  /**
   * Optional subset of box faces that show push/pull handles in the massing tool.
   * Omitted = all six faces (`right` … `bottom`).
   */
  massingFaceKeys: z
    .array(z.enum(['right', 'left', 'front', 'back', 'top', 'bottom']))
    .max(6)
    .optional(),
  /**
   * Optional **non-box footprint** for `type === 'massing'`. UV points are in
   * millimetres on the module's local floor plane, **centred** so that the
   * AABB matches `width` × `depth` (so legacy box rendering still works as
   * a fallback). Renderer extrudes along local +Y by `height`; IFC export
   * emits an `IfcArbitraryClosedProfileDef`.
   */
  massingProfile: z
    .object({
      kind: z.literal('polygon'),
      uvPoints: z
        .array(
          z.object({
            u: z.number().finite(),
            v: z.number().finite(),
          })
        )
        .min(3)
        .max(256),
    })
    .optional(),
  customModuleId: idString.optional(),
  customPanels: z.array(CutlistRowSchema).max(500).optional(),
  /**
   * Stable reference to the catalog item this module was placed from.
   * Used by `Preview3D` to load the right GLB without heuristic dim-matching,
   * and by the LamnaPlus stock-module sync to track promotions. Optional
   * because legacy designs predate the field and freehand modules have none.
   */
  catalogItemId: idString.optional(),
  /** Extra catalog SKUs priced on the quote (hardware, finishes, etc.). */
  catalogAccessoryRefs: z.array(CatalogAccessoryRefSchema).max(50).optional(),
  /**
   * Chosen values for {@link CatalogItemSchema.moduleParameters} when this
   * module was placed from a parametric catalog SKU (T-W4a).
   */
  customParameterValues: z
    .record(z.string().max(40), z.number().finite())
    .refine((r) => Object.keys(r).length <= 40, { message: 'At most 40 parameter overrides' })
    .optional(),
  /**
   * Raw parametric panel graph (with expression strings) carried from the
   * published catalog SKU so the cutlist + 3D can be re-resolved at runtime
   * when {@link customParameterValues} change (T-W4c). Falls back to the
   * baked {@link customPanels} snapshot when absent.
   */
  customPanelsRaw: z.array(PanelDefinitionSchema).max(500).optional(),
  layerId: idString.optional(),
  /**
   * Per-face material override. Each entry maps a face name to a material slug
   * that wins over the module's body `material`. Missing faces fall back to
   * `material`. Renderers + cutlist treat the override as the visible finish
   * (cutlist row's `material` still drives stock; finishes are decorative).
   */
  faceFinish: z
    .object({
      front: z.string().max(120).optional(),
      back: z.string().max(120).optional(),
      left: z.string().max(120).optional(),
      right: z.string().max(120).optional(),
      top: z.string().max(120).optional(),
      bottom: z.string().max(120).optional(),
    })
    .partial()
    .optional(),
  faceLaminate: z.object({
    front: ProjectLaminateSchema.optional(), back: ProjectLaminateSchema.optional(),
    left: ProjectLaminateSchema.optional(), right: ProjectLaminateSchema.optional(),
    top: ProjectLaminateSchema.optional(), bottom: ProjectLaminateSchema.optional(),
  }).optional(),
  faceLocalMaterialIds: z.record(z.enum(['front', 'back', 'left', 'right', 'top', 'bottom']), idString).optional(),
  /**
   * Per-edge band override for the visible carcass edges. Notation strings
   * follow the same convention as cutlist rows (`'pvc-2mm'` etc). Empty
   * string or `'none'` suppresses banding for that edge.
   */
  edgeBands: z
    .object({
      front: z.string().max(64).optional(),
      back: z.string().max(64).optional(),
      left: z.string().max(64).optional(),
      right: z.string().max(64).optional(),
    })
    .partial()
    .optional(),
  /**
   * Per-module countertop overrides vs global K&W prefs (T-W6a). Merged with
   * prefs on placement; inspector edits patch this object.
   */
  countertopSpec: KwCountertopPrefsSchema.partial().optional(),
  /**
   * Per-module skirting / plinth strip overrides vs global K&W prefs (T-W6a).
   */
  skirtingSpec: KwSkirtingPrefsSchema.extend({ heightMm: z.number().min(0).max(300).optional() }).optional(),
  /**
   * Placement-time diagnostics (e.g. adjacent swing-door clearance). Surfaced
   * in the inspector + manufacturing rules (T-W7a).
   */
  placementWarnings: z.array(z.string().max(64)).max(8).optional(),
  /**
   * Tessellated mesh override for imported catalog GLB modules (SketchUp-style
   * push/pull in 3D). Vertices are in **module local space in metres** (same
   * units as the Three.js preview). Optional `index` is triangle indices
   * (multiple of 3); if omitted, `positions` is a non-indexed triangle soup
   * (length multiple of 9). At most 200k triangles.
   */
  importMeshGeometry: z
    .object({
      positions: z.array(z.number().finite()).max(900000),
      index: z.array(z.number().int().nonnegative()).max(600000).optional(),
    })
    .refine((g) => g.positions.length % 3 === 0, { message: 'positions length must be a multiple of 3' })
    .refine((g) => !g.index || g.index.length % 3 === 0, { message: 'index length must be a multiple of 3' })
    .refine((g) => {
      const tri = g.index ? g.index.length / 3 : g.positions.length / 9;
      return tri >= 1 && tri <= 200000;
    }, { message: 'Triangle count must be between 1 and 200000' })
    .optional(),
  /** Non-destructive boolean ops replayed when geometry changes (F2). */
  /** Boolean modifier stack. Cap sized for jaali/fretwork batch cuts. */
  csgOps: z.array(CsgOpSchema).max(256).optional(),
  /** Smoothing angle (deg) for imported mesh shading (F5). */
  importMeshSmoothAngleDeg: z.number().min(0).max(180).optional(),
  /** Quick-hide / isolate — omitted from plan + 3D until unhidden. */
  hidden: z.boolean().optional(),
  /** Keep an alternative editable while omitting it from drawings and procurement. */
  excludedFromProduction: z.boolean().optional(),
  /** Shop-readable label synced to LamnaPlus SpaceItem.name (falls back to type + dims). */
  displayName: z.string().min(1).max(120).optional(),
  /**
   * How many copies of this placed module the shop should cut (A5).
   * Default 1. Cutlist emits `qty` — does not duplicate rows.
   */
  orderQuantity: z.number().int().min(1).max(999).optional(),
  /**
   * Default shutter-face design for shutter / facia / drawer-front panels
   * when the panel definition has no `shutterFace` (D1).
   */
  shutterFace: ShutterFaceDesignSchema.optional(),
});
export type Module = z.infer<typeof ModuleSchema>;

/**
 * Wardrobe internal kit — a non-cutlist insert placed inside a wardrobe
 * cabinet. Mirrors, ventilation grills, glass shutters and tinted-glass
 * inlays don't change the parametric carcass but they ARE part of the BOQ
 * + the realtime preview, so they get their own array. Position is in the
 * cabinet's local coords (mm) measured from the bottom-front-left corner.
 */
const LinearProfileOpticSchema = z.literal('focused-60');

export const WardrobeInternalSchema = z.object({
  id: idString,
  /** Module id this insert sits inside. */
  moduleId: idString,
  kind: z.enum([
    'mirror',
    'glass-shutter',
    'tinted-glass',
    'ventilation-grill',
    'pull-out-tie',
    'pull-out-tray',
    'pull-out-trouser',
    'jewelry-tray',
    'sliding-mirror',
    /** Round rod across opening width (T-W5a). */
    'hanger-rod',
    /** Rectangular clothing rail profile (T-W5a). */
    'clothing-rail',
    /** Vertical partition clipped to shutter opening (T-W5b). */
    'vertical-divider',
    /** Horizontal shelf/partition clipped to opening (T-W5b). */
    'horizontal-partition',
    /** Infurnia wardrobe internals (K3). */
    'shelf',
    'drawer',
    'divisional-shutter',
    /** Integrated LED strip with specified output per metre and colour temperature. */
    'led-strip',
  ]),
  /** Anchor inside the carcass: which face the insert mounts to. */
  anchor: z.enum(['back', 'left', 'right', 'top', 'bottom', 'shutter']).default('shutter'),
  /** Local position (mm) on the anchor face — origin = bottom-left of face. */
  u: nonNegativeDim.default(0),
  v: nonNegativeDim.default(0),
  width: positiveDim.default(400),
  height: positiveDim.default(800),
  /** Optional tint hex for tinted-glass / sliding-mirror reflections. */
  tint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** SKU of any accompanying hardware (e.g. pull-out runner). */
  hardwareSku: z.string().max(120).optional(),
  /** Rod / rail centre height above module bottom (mm). T-W5a hanger kinds. */
  rodHeightFromBottomMm: nonNegativeDim.optional(),
  /** Rod diameter (mm), default 25. */
  rodDiameterMm: positiveDim.optional(),
  railFinish: z.enum(['satin-brass', 'matte-black']).optional(),
  boardDepthMm: positiveDim.optional(),
  boardThicknessMm: positiveDim.optional(),
  /** Partition / strip body material slug (T-W5b / T-W5c). */
  insertMaterial: z.string().min(1).max(120).optional(),
  /** Preview and render presentation for an individual horizontal insert. */
  clearGlassShelf: z.boolean().optional(),
  stockCore: StockCoreSchema.optional(),
  /** LED colour temperature (K). T-W5c. */
  ledKelvin: z.number().int().min(2000).max(8000).optional(),
  /** LED output per metre (lm/m). T-W5c. */
  ledLumensPerM: z.number().positive().max(50_000).optional(),
  /** Additional recess from the shelf front for a shutter-anchored LED strip. */
  ledInsetFromFrontMm: nonNegativeDim.optional(),
  /** Aim a front-mounted shelf strip toward the cabinet back. Omitted means down. */
  ledAim: z.enum(['cabinet-back', 'cabinet-back-down', 'cabinet-back-shallow']).optional(),
  /** Optional focusing optic for an integrated LED strip. */
  ledOptic: LinearProfileOpticSchema.optional(),
  /** Constant-current driver SKU for BOQ (T-W5c). */
  ledDriverSku: z.string().max(120).optional(),
});
export type WardrobeInternal = z.infer<typeof WardrobeInternalSchema>;

/**
 * Walls support two shapes:
 * - `straight` (default): a line segment from `start` to `end`.
 * - `arc`: an arc swept between `start` and `end`. `arc.bulge` is the signed
 *   perpendicular distance from the chord midpoint to the arc apex (mm).
 *   Positive bulge = arc bows to the *right* of the chord direction.
 *
 * Walls also support a vertical sub-region via `partialHeight`. When present,
 * the wall is rendered only between `bottom` and `top` (mm above slab),
 * letting designers express knee-walls, half-walls, and parapets without a
 * separate primitive.
 */
/**
 * One layer of a multi-layer wall assembly. Layers stack across the wall's
 * thickness, ordered from interior side (index 0) to exterior. A blank
 * `layers` array means the wall is a single homogenous slab using the
 * legacy `thickness` value, which keeps older designs working unchanged.
 */
export const WallLayerSchema = z.object({
  /** Material slug; resolved against the materials catalog at render time. */
  material: z.string().min(1).max(120),
  /** Layer thickness, mm. The sum across all layers should equal `thickness`. */
  thickness: positiveDim,
  /** Hatch pattern used in section + plan fills (see `HatchPatternSchema`). */
  hatch: z.string().max(40).optional(),
});
export type WallLayer = z.infer<typeof WallLayerSchema>;

export const WallSchema = z.object({
  id: idString,
  /** Stable zero-based elevation mark retained when a wall is subdivided. */
  drawingWallIndex: z.number().int().nonnegative().safe().optional(),
  start: Point2DSchema,
  end: Point2DSchema,
  height: positiveDim,
  thickness: positiveDim,
  shape: z.enum(['straight', 'arc']).optional(),
  arc: z
    .object({
      /** Signed perpendicular bulge from chord midpoint to arc apex (mm). */
      bulge: z.number().min(-50_000).max(50_000),
    })
    .optional(),
  partialHeight: z
    .object({
      bottom: nonNegativeDim,
      top: positiveDim,
    })
    .optional(),
  /**
   * Multi-layer assembly across the wall thickness. When omitted the wall
   * is rendered as a single slab. Order is interior → exterior.
   */
  layers: z.array(WallLayerSchema).max(8).optional(),
  /** Drawing layer id (CAD layer). Renderers filter by `DesignState.layers`. */
  layerId: idString.optional(),
  /** Quick-hide / isolate — suppressed on plan + 3D until unhidden. */
  hidden: z.boolean().optional(),
  /**
   * Persisted elevation auto-dimension chains (D4). Elevation space:
   * X along wall, Z up from slab. `at` is the witness-line offset.
   */
  elevationDimensions: z
    .array(
      z.object({
        axis: z.enum(['x', 'z']),
        start: z.number().finite(),
        end: z.number().finite(),
        at: z.number().finite(),
        kind: z.enum(['overall', 'module', 'shelf', 'opening', 'hardware']),
      })
    )
    .max(400)
    .optional(),
});
export type Wall = z.infer<typeof WallSchema>;

export const DoorSchema = z.object({
  id: idString,
  wallId: idString,
  position: nonNegativeDim,
  width: positiveDim,
  height: positiveDim,
  thickness: positiveDim.optional(),
  swingDirection: z.enum(['left', 'right', 'in', 'out']).optional(),
  presentationStyle: z.enum(['flush', 'recessed-panel']).optional(),
  /** Show the authored interior opening and its neighboring room in native stills. */
  renderPassage: z.boolean().optional(),
  presentationFinish: z.enum(['solid-colour', 'wood-veneer']).optional(),
  presentationColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  leverFinish: z.enum(['none', 'brushed-steel', 'matte-black']).optional(),
  /** Jamb depth (mm), how far the frame protrudes into the opening. */
  jambDepth: nonNegativeDim.optional(),
  /** Header (lintel) height above the opening, mm. */
  headerHeight: nonNegativeDim.optional(),
  /** Frame profile thickness around the perimeter, mm. */
  frameThickness: nonNegativeDim.optional(),
  layerId: idString.optional(),
  hidden: z.boolean().optional(),
});
export type Door = z.infer<typeof DoorSchema>;

export const WindowGlazingSchema = z.enum(['clear', 'frosted', 'anti-reflective', 'low-reflection', 'bronze-tinted', 'rated-clear-t70-v1']);
export const WindowOpeningSchema = z.object({
  id: idString,
  wallId: idString,
  position: nonNegativeDim,
  width: positiveDim,
  height: positiveDim,
  sillHeight: nonNegativeDim.optional(),
  /** Rise of an elliptical window head in mm. Omit for a rectangular opening. */
  archRise: positiveDim.optional(),
  glazing: WindowGlazingSchema.optional(),
  glazingColumns: z.number().int().min(1).max(6).optional(),
  glazingRows: z.number().int().min(1).max(6).optional(),
  glazingBarWidth: z.number().min(8).max(75).optional(),
  /** Jamb depth (mm), how far the frame protrudes into the opening. */
  jambDepth: nonNegativeDim.optional(),
  /** Sill projection (mm), how far the sill cap sticks out from the wall. */
  sillProjection: nonNegativeDim.optional(),
  /** Header (lintel) height above the opening, mm. */
  headerHeight: nonNegativeDim.optional(),
  /** Frame profile thickness around the perimeter, mm. */
  frameThickness: nonNegativeDim.optional(),
  layerId: idString.optional(),
  hidden: z.boolean().optional(),
});
export type WindowOpening = z.infer<typeof WindowOpeningSchema>;

export const ColumnSchema = z.object({
  id: idString,
  x: z.number().finite(),
  y: z.number().finite(),
  width: positiveDim,
  depth: positiveDim,
  height: positiveDim,
  hidden: z.boolean().optional(),
});
export type Column = z.infer<typeof ColumnSchema>;

export const BeamSchema = z.object({
  id: idString,
  start: Point2DSchema,
  end: Point2DSchema,
  width: positiveDim,
  height: positiveDim,
  hidden: z.boolean().optional(),
});
export type Beam = z.infer<typeof BeamSchema>;

/** 2D cross-section point for profile sweep (mm, local u/v). */
export const SweepProfilePointSchema = z.object({
  u: z.number(),
  v: z.number(),
});
export type SweepProfilePoint = z.infer<typeof SweepProfilePointSchema>;

/** Swept solid — profile extruded along a plan path or revolved (lathe). */
export const SweepSolidSchema = z.object({
  id: idString,
  /** Built-in profile id (`rectangle`, `ogee`, …) or `custom`. */
  profileId: z.string().max(64),
  customProfile: z.array(SweepProfilePointSchema).max(128).optional(),
  profileSizeMm: positiveDim.optional(),
  /** Plan path vertices (mm). Ignored when `mode` is `lathe`. */
  path: z.array(Point2DSchema).min(2).max(500),
  mode: z.enum(['path', 'lathe']).optional(),
  latheCenter: Point2DSchema.optional(),
  latheRadius: z.number().positive().max(1e6).optional(),
  latheSegments: z.number().int().min(8).max(128).optional(),
  /** Path elevation in mm (default 0 = floor). */
  elevation: z.number().min(0).max(10000).optional(),
  /** Per-vertex elevation when path runs at varying heights (same length as path). */
  pathElevations: z.array(z.number().min(0).max(10000)).max(500).optional(),
  closedPath: z.boolean().optional(),
  /** Plan transform (mm / deg) applied when rendering. */
  offsetX: z.number().optional(),
  offsetY: z.number().optional(),
  rotationDeg: z.number().optional(),
  materialId: z.string().max(128).optional(),
  layerId: z.string().max(128).optional(),
  hidden: z.boolean().optional(),
  /**
   * Bind path to a panel face or wall edge (A7). Path is parent-local UV
   * (0–1 on the face / along the wall). Compiler re-evaluates on resize.
   */
  bindTo: z
    .union([
      z.object({
        kind: z.literal('panel'),
        moduleId: idString,
        panelId: idString,
        face: z.enum(['front', 'back', 'left', 'right', 'top', 'bottom']),
      }),
      z.object({
        kind: z.literal('wall'),
        wallId: idString,
        edge: z.enum(['top', 'bottom', 'start', 'end']),
      }),
    ])
    .optional(),
});
export type SweepSolid = z.infer<typeof SweepSolidSchema>;

// Wall treatments (Phase 5)
export const TileFinishSchema = z.enum(['matte', 'satin', 'polished']);
export const WallTileMaterialSchema = z.enum(['ceramic', 'grey-marble', 'white-marble', 'beige-travertine']);
const TileSurfaceSchema = z.object({
  surfaceMaterial: WallTileMaterialSchema.optional(),
  stoneRepeatMm: z.number().min(50).max(10000).optional(),
  tileWidth: positiveDim,
  tileHeight: positiveDim,
  grout: z.number().nonnegative().max(50),
  groutColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  finish: TileFinishSchema.optional(),
});

/**
 * Per-side override applied on top of the base treatment. `inside` is
 * the room-facing side (the side opposite the room's outline normal);
 * `outside` is the back side. Either may be undefined to inherit the
 * top-level `paintColor`/`tilePattern`.
 */
const WallSideTreatmentSchema = z.object({
  paintColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  tilePattern: TileSurfaceSchema.optional(),
});
export type WallSideTreatment = z.infer<typeof WallSideTreatmentSchema>;

export const WindowFrameSheenSchema = z.enum(['matte', 'satin', 'gloss']);

export const WallPaintSheenSchema = z.enum(['matte', 'eggshell', 'satin', 'limewash', 'fine-plaster', 'trowelled-clay']);
export type WallPaintSheen = z.infer<typeof WallPaintSheenSchema>;

export const WallLaminateSchema = ProjectLaminateSchema.extend({
  sampleWidthMm: z.number().min(50).max(10000),
  sampleHeightMm: z.number().min(50).max(10000),
  renderRepeat: z.enum(['automatic', 'continuous']).optional(),
  sheen: PanelSheenSchema.exclude(['suede-hpl', 'low-sheen', 'filled-pore-gloss', 'open-pore-gloss']).optional(),
});
export type WallLaminate = z.infer<typeof WallLaminateSchema>;

export const WallTreatmentSchema = z.object({
  wallId: idString,
  paintColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  paintSheen: WallPaintSheenSchema.optional(),
  /** Visible shade variation in a fine-plaster finish. */
  plasterVariationPercent: z.number().min(0).max(100).optional(),
  limewashVariationPercent: z.number().min(0).max(100).optional(),
  /** Pigment and relief strength of a trowelled clay finish. */
  clayTextureStrengthPercent: z.number().min(0).max(100).optional(),
  insideLaminate: WallLaminateSchema.optional(),
  tilePattern: TileSurfaceSchema.optional(),
  /** Optional inside (room-facing) side override. */
  inside: WallSideTreatmentSchema.optional(),
  /** Optional outside (back) side override. */
  outside: WallSideTreatmentSchema.optional(),
  /** Quick-hide wall treatment overlay (e.g. tiling inspector selection). */
  hidden: z.boolean().optional(),
  /**
   * Optional 0–1 window on the wall face (D6). `u` runs along wall length
   * (arc-length when the host is an arc wall); `v` runs slab → head.
   * Absent mask = full wall.
   */
  shapeMask: z
    .object({
      u0: z.number().min(0).max(1),
      u1: z.number().min(0).max(1),
      v0: z.number().min(0).max(1),
      v1: z.number().min(0).max(1),
    })
    .optional(),
});
export type WallTreatment = z.infer<typeof WallTreatmentSchema>;

export interface FalseCeiling {
  enabled: boolean;
  dropMm: number;
  color?: string;
  finish?: 'paint' | 'cast-concrete' | 'panel-formed-concrete';
  lights?: number;
  downlights?: { lumens: number; kelvin: number; beamDeg: number };
  coveHeightMm?: number;
  coveInsetMm?: number;
  coveColor?: string;
  coveFixtureBank?: true;
  coveProfile?: 'concealed-upward';
  polygon?: Point2D[];
}

export const FalseCeilingSchema: z.ZodType<FalseCeiling> = z.object({
  enabled: z.boolean(),
  dropMm: nonNegativeDim,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  finish: z.enum(['paint', 'cast-concrete', 'panel-formed-concrete']).optional(),
  lights: z.number().int().min(0).max(64).optional(),
  downlights: z.object({
    lumens: z.number().min(0).max(3000),
    kelvin: z.number().min(2200).max(6500),
    beamDeg: z.number().min(15).max(120),
  }).optional(),
  /**
   * Optional perimeter cove strip (LED-style indirect light). `coveHeightMm`
   * is the strip's vertical face height, `coveInsetMm` how far the cove sits
   * inboard from the wall. When `coveColor` is set the renderer treats the
   * strip as emissive and tints it.
   */
  coveHeightMm: z.number().nonnegative().max(500).optional(),
  coveInsetMm: z.number().nonnegative().max(2000).optional(),
  coveColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  // Keep intentionally empty fixture banks distinct from older emissive coves.
  coveFixtureBank: z.literal(true).optional(),
  coveProfile: z.literal('concealed-upward').optional(),
  /**
   * Optional custom polygon (mm) that overrides the room outline used to
   * generate the false-ceiling mesh. Lets designers cut bulkheads / drops
   * over only part of the room (e.g. island over the dining table only).
   */
  polygon: z.array(Point2DSchema).min(3).max(64).optional(),
});

// Phase 6: planner annotations -- linear dimensions and floor tiling regions.
const DimensionAnchorSchema = z.object({ wallId: idString, endpoint: z.enum(['start', 'end']) });
export const DimensionSchema = z.object({
  autoWallId: idString.optional(),
  tape: z.object({ start: DimensionAnchorSchema.optional(), end: DimensionAnchorSchema.optional() }).optional(),
  id: idString,
  start: Point2DSchema,
  end: Point2DSchema,
  /** Perpendicular offset for the dimension line, mm. Positive = right of vector. */
  offset: z.number().min(-2000).max(2000).optional(),
  /** Optional override label. If absent, length is auto-computed in mm. */
  label: z.string().max(60).optional(),
  /** Locks the dimension so users don't move it accidentally. */
  locked: z.boolean().optional(),
  layerId: idString.optional(),
  hidden: z.boolean().optional(),
});
export type Dimension = z.infer<typeof DimensionSchema>;

/** Tile layout patterns supported by the floor + wall tiling renderers. */
export const TilingPatternSchema = z.enum([
  'grid',
  'running-bond',
  'herringbone',
  'basket-weave',
  'hexagon',
]);
export type TilingPattern = z.infer<typeof TilingPatternSchema>;
export const FloorSurfaceMaterialSchema = z.enum([...WallTileMaterialSchema.options, 'natural-oak', 'concrete-paver', 'room-finish']);

export const FloorTilingSchema = TileSurfaceSchema.extend({
  id: idString,
  /** Intersection of the reference joint axes in plan millimetres. */
  origin: Point2DSchema.optional(),
  /** Polygon ring (mm) that bounds the tiled area. */
  polygon: z.array(Point2DSchema).min(3).max(64),
  /** Pattern angle in degrees. */
  rotation: z.number().min(-180).max(180).optional(),
  /** Layout pattern. Defaults to `'grid'` when absent. */
  pattern: TilingPatternSchema.optional(),
  surfaceMaterial: FloorSurfaceMaterialSchema.optional(),
  woodGrain: z.literal('plain').optional(),
  woodRepeatMm: z.number().min(50).max(10000).optional(),
  woodSheenPercent: z.number().int().min(0).max(100).optional(),
  /** Mean face roughness before the tile texture varies it locally. */
  surfaceRoughness: z.number().min(0).max(1).optional(),
  /** Roughness of the clear finish on satin or polished natural oak. */
  woodCoatRoughness: z.number().min(0).max(1).optional(),
  /** Chamfer width at the edge of each patterned oak board, in millimetres. */
  woodEdgeBevelMm: z.number().min(0).max(2).optional(),
  /** Physical repeat of the selected room photo, independently of tile size. */
  roomFinishRepeat: FinishSampleSizeSchema.optional(),
  /** Linear reflectance multiplier encoded as an sRGB hex colour. */
  roomFinishTint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Weight of the floor finish relief, independent of grout and roughness. */
  roomFinishReliefPercent: z.number().min(0).max(100).optional(),
  hidden: z.boolean().optional(),
});
export type FloorTiling = z.infer<typeof FloorTilingSchema>;

export const BackgroundTraceSchema = z.object({
  id: idString,
  /** Either a data URL or a server-hosted asset URL. */
  src: z.string().min(1).max(4096),
  mime: z.string().max(64).optional(),
  /** Natural pixel size of `src` when known (set on image upload). */
  sourcePixelWidth: z.number().int().positive().optional(),
  sourcePixelHeight: z.number().int().positive().optional(),
  /**
   * Millimetres per source-image pixel (horizontal), after calibration.
   * `widthMm / sourcePixelWidth` when pixel width is known.
   */
  mmPerPx: z.number().positive().optional(),
  /** Layer-set id for visibility (defaults to builtin `layer-tracing`). */
  layerId: z.string().max(64).optional(),
  /** Top-left position in world (mm). */
  x: z.number().finite(),
  y: z.number().finite(),
  /** World width / height in mm after calibration. */
  widthMm: positiveDim,
  heightMm: positiveDim,
  rotation: z.number().min(-180).max(180).optional(),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
  /** DWG tracing: uploads `trace-{id}.dwg` on the server; used with `/tracing/dwg-render`. */
  tracingAssetId: z.string().max(128).optional(),
  /** Sidecar ASCII DXF URL exported from the DWG (for CAD round-trip). */
  vectorDxfUrl: z.string().max(4096).optional(),
  /** DWG layer visibility for filtered SVG underlay re-renders. */
  tracingLayers: z
    .array(
      z.object({
        name: z.string().max(256),
        visible: z.boolean(),
      })
    )
    .max(500)
    .optional(),
});
export type BackgroundTrace = z.infer<typeof BackgroundTraceSchema>;

/**
 * A staircase primitive. Two kinds for now:
 * - `straight`: single linear flight.
 * - `L`: two flights joined by a landing at 90deg (turn = `left|right`).
 *
 * Stairs are expressed in plan coordinates (mm). `position` is the start of
 * the lower flight; `orientation` rotates the whole stair (deg, ccw). Vertical
 * extent is derived from `riserHeight * steps`.
 */
export const StairSchema = z.object({
  id: idString,
  kind: z.enum(['straight', 'L', 'U', 'spiral']),
  position: Point2DSchema,
  /** Rotation around `position`, in degrees ccw. */
  orientation: z.number().min(-360).max(360).default(0),
  /** Width of the tread (mm). */
  width: positiveDim,
  /** Number of risers (steps including the top landing step). */
  steps: z.number().int().min(2).max(60),
  /** Tread depth, mm. */
  treadDepth: positiveDim,
  /** Riser height, mm. */
  riserHeight: positiveDim,
  /** Direction of the L turn (only for kind === 'L'). */
  turn: z.enum(['left', 'right']).optional(),
  /** Floor id this stair starts on (lower). Optional, defaults to active floor. */
  fromFloorId: idString.optional(),
  /** Floor id this stair lands on (upper). */
  toFloorId: idString.optional(),
  /**
   * Optional railing along one or both sides of the flight. When omitted no
   * railing is rendered. `height` is mm above each tread's nose.
   */
  railing: z
    .object({
      sides: z.enum(['left', 'right', 'both']).default('both'),
      height: positiveDim.default(900),
      style: z.enum(['vertical-bar', 'horizontal-cable', 'glass-panel']).default('vertical-bar'),
      postSpacing: positiveDim.default(900),
    })
    .partial({ sides: true, height: true, style: true, postSpacing: true })
    .optional(),
  /**
   * Stringer style:
   * - `closed`: solid angled box under each side (default for L-stairs).
   * - `open`: sawtooth notched stringer.
   * - `mono`: single central beam under the treads.
   * - `none`: hide the stringer (e.g. cantilevered stairs).
   */
  stringerStyle: z.enum(['closed', 'open', 'mono', 'none']).optional(),
  /** Centre radius for spiral stairs, mm (distance from axis to inner tread edge). */
  centerRadius: positiveDim.optional(),
  /** Tread sweep angle for spiral stairs, degrees per tread. */
  treadAngleDeg: z.number().min(5).max(60).optional(),
  hidden: z.boolean().optional(),
});
export type Stair = z.infer<typeof StairSchema>;

/**
 * A placeable lighting fixture. The `iesPreset` slug is mapped to a Blender
 * IES profile by the render worker (see server/scripts/ies/README.md and the
 * `IES_PRESETS` map). Position is in **plan mm**, mounting `z` is mm above
 * the slab.
 */
export const ArchitecturalLightStyleSchema = z.enum([
  'led-panel', 'cob-downlight', 'led-profile', 'mini-spot', 'magnetic-track', 'vanity-bar',
  'under-cabinet-strip', 'shelf-strip',
]);

export const LightFixtureSchema = z.object({
  catalogueRating: z.object({
    lumens: z.number().positive().max(50_000), kelvin: z.number().min(1500).max(8000),
  }).optional(),
  drawingNumber: z.number().int().positive().safe().optional(),
  id: idString,
  kind: z.enum(['recessed', 'pendant', 'spot', 'cove', 'wall-wash', 'strip', 'track', 'rectangular-area']),
  /** Optional physical housing and emitter for architectural fittings. */
  style: ArchitecturalLightStyleSchema.optional(),
  x: z.number().finite(),
  y: z.number().finite(),
  z: nonNegativeDim,
  /** Free emitting rectangle centred at x/y/z, with a one-sided aim and roll. */
  rectangularEmitter: z.object({
    widthMm: z.number().min(10).max(12_000),
    heightMm: z.number().min(10).max(12_000),
    azimuthDeg: z.number().min(-360).max(360),
    elevationDeg: z.number().min(-90).max(90),
    rollDeg: z.number().min(-360).max(360),
    spreadDeg: z.number().min(5).max(180).optional(),
  }).optional(),
  /** IES preset slug (recessed-narrow, recessed-wide, wall-wash, …). */
  iesPreset: z
    .enum(['recessed-narrow', 'recessed-wide', 'wall-wash', 'spot-track', 'cove-strip', 'pendant'])
    .optional(),
  /**
   * Optional URL or `data:` URI of a custom IES profile uploaded by the
   * user. When set, the render worker prefers this over the `iesPreset`
   * lookup. We accept any string up to 300 KB (base64-encoded IES files
   * are tiny) so the in-app file picker can stash a profile inline
   * without a server round-trip.
   */
  iesUrl: z.string().max(300_000).optional(),
  /** Vertical receiver rectangle for an analytic wall-wash distribution. */
  wallWash: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    z: nonNegativeDim,
    widthMm: z.number().min(100).max(12_000),
    heightMm: z.number().min(100).max(12_000),
    angleDeg: z.number().min(-360).max(360),
  }).optional(),
  /** Rotation of the photometric distribution about its aim axis. */
  iesRotationDeg: z.number().min(0).max(360).optional(),
  /** Full outer beam angle, degrees. */
  beamDeg: z.number().min(1).max(180).optional(),
  /** Diameter of the emitting surface of a generic spot or bulb. Zero models a point source. */
  emitterDiameterMm: z.number().min(0).max(1000).optional(),
  lumens: z.number().positive().max(50_000).optional(),
  kelvin: z.number().min(1500).max(8000).optional(),
  /** Color rendering index 0–100 (optional; used in photometric reporting). */
  cri: z.number().min(0).max(100).optional(),
  /** Aim point in millimetres. Omitted z means floor level. */
  target: Point2DSchema.extend({ z: nonNegativeDim.optional() }).optional(),
  /** Absolute aim points for magnetic track heads in rail order. Null uses the fixture aim. */
  headTargets: z.array(Point2DSchema.extend({ z: nonNegativeDim.optional() }).nullable()).max(3).optional(),
  /** Percentage of each magnetic track head's rated output, in rail order. */
  headOutputPercent: z.array(z.number().min(0).max(100)).max(3).optional(),
  /** Fade at the edge of an architectural spot beam, as a percentage. */
  beamEdgeSoftness: z.number().min(0).max(100).optional(),
  /** Emitting face of a linear LED profile. Omitted means down. */
  profileDirection: z.enum(['down', 'up', 'side', 'diagonal-down', 'shallow-down']).optional(),
  /** Optional crosswise focusing optic for architectural linear LED profiles. */
  profileOptic: LinearProfileOpticSchema.optional(),
  /** Task strip centre on the underside of a cabinet panel, in normalized panel coordinates. */
  panelMount: z.object({
    moduleId: idString,
    panelId: idString,
    u: z.number().min(0).max(1),
    v: z.number().min(0).max(1),
    nominalLength: positiveDim,
  }).optional(),
  /** Strip / track length in mm. Only meaningful for `strip`/`track`/`cove`. */
  length: positiveDim.optional(),
  /** Clockwise from the plan's positive X axis, in degrees. */
  rotationDeg: z.number().finite().min(-360).max(360).optional(),
  on: z.boolean().optional(),
  hidden: z.boolean().optional(),
}).refine(fixture => (fixture.kind === 'rectangular-area') === !!fixture.rectangularEmitter,
  { path: ['rectangularEmitter'], message: 'Rectangular area lights require their own dimensions and orientation.' });
export type LightFixture = z.infer<typeof LightFixtureSchema>;

/**
 * Geometric constraint between walls. Solved by
 * `solveConstraints()` in `@lamna/parametric`. The solver mutates wall
 * endpoints to satisfy as many constraints as possible without contradicting
 * earlier ones (declaration-order priority).
 *
 * Kinds:
 * - `parallel`: two walls share angle.
 * - `perpendicular`: two walls differ by 90deg.
 * - `equal`: two walls share length.
 * - `lockDim`: a single wall's length is locked to `value` (mm).
 */
export const ConstraintSchema = z.object({
  id: idString,
  kind: z.enum([
    'parallel',
    'perpendicular',
    'equal',
    'lockDim',
    // Cassowary-style: enforced inside `solveCassowary`.
    'coincident',   // wall start of refs[1] = end of refs[0]
    'lockX',        // refs[0] wall keeps fixed X for both endpoints
    'lockY',        // refs[0] wall keeps fixed Y for both endpoints
    'collinear',    // refs[0] + refs[1] lie on the same infinite line
  ]),
  /** Wall ids participating in the constraint. */
  refs: z.array(idString).min(1).max(4),
  /** Locked length for `lockDim` kind. */
  value: positiveDim.optional(),
  /**
   * Which endpoint stays put for `lockDim`. `end` (default) moves the end.
   * `start` moves the start and keeps the end.
   */
  anchor: z.enum(['start', 'end']).optional(),
});
export type Constraint = z.infer<typeof ConstraintSchema>;

/**
 * Per-face finish override for a single module. When absent the module
 * inherits the room/stylepack defaults. Each face takes a paint colour
 * and/or an edge-band notation.
 */
const FaceFinishSchema = z.object({
  paintColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  edgeBand: z.string().max(32).optional(),
  material: z.string().max(120).optional(),
});
export const ModuleFinishSchema = z.object({
  moduleId: idString,
  front: FaceFinishSchema.optional(),
  back: FaceFinishSchema.optional(),
  left: FaceFinishSchema.optional(),
  right: FaceFinishSchema.optional(),
  top: FaceFinishSchema.optional(),
  bottom: FaceFinishSchema.optional(),
});
export type ModuleFinish = z.infer<typeof ModuleFinishSchema>;

/**
 * Door style + handle pick for a module. Affects 3D appearance only; the
 * cutlist still uses the module's parametric panels.
 */
export const DoorStyleSchema = z.enum(['shaker', 'slab', 'raised', 'glass', 'open']);
export type DoorStyle = z.infer<typeof DoorStyleSchema>;

/** Hardware pull/handle attached to a leaf or drawer front. */
export const PullSchema = z.object({
  kind: z.enum(['bar', 'knob', 'finger', 'recessed', 'none']).default('bar'),
  /** Pull length / knob diameter, mm. */
  size: positiveDim.default(128),
  /** Position on the leaf: top edge, centre, bottom edge, or hinge-side vertical. */
  position: z.enum(['top', 'center', 'bottom', 'side']).default('top'),
  /** Material/finish slug; falls back to a brushed-steel default. */
  finish: z.string().max(60).optional(),
});
export type Pull = z.infer<typeof PullSchema>;

/** Per-leaf hinge override so the swing arc reflects field conditions. */
export const LeafSchema = z.object({
  hingeSide: z.enum(['left', 'right', 'top', 'bottom', 'auto']).default('auto'),
  /** Whether this specific leaf is a drawer front rather than a door. */
  isDrawer: z.boolean().optional(),
  /** Optional per-leaf pull override (otherwise inherits from `ModuleStyle.pull`). */
  pull: PullSchema.partial().optional(),
  /** Per-leaf shutter-face tiling / grooves (D1). */
  shutterFace: ShutterFaceDesignSchema.optional(),
  /** Catalogue SKU for the hinge/sliding system on this leaf (K2). */
  shutterSystemSku: z.string().max(120).optional(),
});
export type Leaf = z.infer<typeof LeafSchema>;

export const CabinetGlassCoatingSchema = z.enum(['anti-reflective', 'low-reflection', 'reflective']);
export type CabinetGlassCoating = z.infer<typeof CabinetGlassCoatingSchema>;

export const ModuleStyleSchema = z.object({
  moduleId: idString,
  doorStyle: DoorStyleSchema,
  /** Optional visible surround for simple glass fronts in presentation views. */
  glassFrameWidthMm: z.number().min(12).max(60).optional(),
  glassThicknessMm: z.number().min(3).max(12).optional(),
  glassRoughness: z.number().min(.005).max(.15).optional(),
  glassCoating: CabinetGlassCoatingSchema.optional(),
  glassFrameFinish: z.enum(['powder-coated-black', 'satin-brass', 'satin-bronze', 'commercial-bronze']).optional(),
  /** Optional optical tint for presentation glass fronts. Omission preserves clear glass. */
  glassTint: z.enum(['smoke', 'bronze']).optional(),
  glassTexture: z.literal('reeded').optional(),
  glassReedDepthMm: z.number().min(.25).max(1.5).optional(),
  /** Direction of the bundled natural oak scan on unsampled cabinet fronts. */
  oakGrainDirection: z.enum(['horizontal', 'vertical']).optional(),
  /** Per-module-face door style; wins over `doorStyle` for that face. */
  doorStyleBySide: z
    .object({
      top: DoorStyleSchema.optional(),
      bottom: DoorStyleSchema.optional(),
      left: DoorStyleSchema.optional(),
      right: DoorStyleSchema.optional(),
    })
    .partial()
    .optional(),
  /** Optional separate style for drawer fronts when the module mixes doors and drawers. */
  drawerFrontStyle: DoorStyleSchema.optional(),
  /** Hardware SKU id from the catalog (see server/scripts/seed-hardware). */
  handleSku: z.string().max(120).optional(),
  /** Per-side handle / pull SKU; wins over `handleSku` for that side. */
  handleSkuBySide: z
    .object({
      top: z.string().max(120).optional(),
      bottom: z.string().max(120).optional(),
      left: z.string().max(120).optional(),
      right: z.string().max(120).optional(),
    })
    .partial()
    .optional(),
  /** Optional override of the door reveal/gap, mm. */
  revealMm: z.number().min(0).max(20).optional(),
  /** Gap between adjoining shutters, independent of their outside perimeter. */
  shutterGapMm: z.number().min(0).max(20).optional(),
  /** Default pull rendered on every leaf unless overridden in `leaves[i].pull`. */
  pull: PullSchema.partial().optional(),
  /** Per-leaf overrides; `length` should equal the cabinet's leaf count. */
  leaves: z.array(LeafSchema).max(8).optional(),
  /**
   * Toe-kick (plinth) recess at the base of floor cabinets. Renders as a
   * setback at the bottom-front of the body and as a hatched rectangle
   * in plan view. Typical residential values are 75-100 mm tall and
   * 50-75 mm deep. Set `enabled: false` to suppress (e.g. peninsular
   * cabinets visible from both sides).
   */
  toeKick: z
    .object({
      enabled: z.boolean().default(true),
      height: z.number().min(0).max(300).default(100),
      depth: z.number().min(0).max(150).default(60),
      /** Optional finish material slug; otherwise inherits body colour. */
      finishMaterial: z.string().max(120).optional(),
    })
    .partial({ enabled: true, height: true, depth: true })
    .optional(),
});
export type ModuleStyle = z.infer<typeof ModuleStyleSchema>;

/** Free leader-note + arrow on the plan. */
export const LeaderNoteSchema = z.object({
  id: idString,
  /** Anchor (target) point in mm. */
  anchor: Point2DSchema,
  /** Where the text sits (mm). */
  textPos: Point2DSchema,
  text: z.string().min(1).max(500),
  layerId: idString.optional(),
  hidden: z.boolean().optional(),
});
export type LeaderNote = z.infer<typeof LeaderNoteSchema>;

/** Three-point angular dimension between two rays sharing `vertex`. */
export const AngularDimensionSchema = z.object({
  id: idString,
  vertex: Point2DSchema,
  from: Point2DSchema,
  to: Point2DSchema,
  /** Radius of the dimension arc, mm. Defaults to 600. */
  radius: positiveDim.optional(),
  label: z.string().max(60).optional(),
  hidden: z.boolean().optional(),
});
export type AngularDimension = z.infer<typeof AngularDimensionSchema>;

/** Area tag pinned over a polygon - displays computed sqm with optional name. */
export const AreaTagSchema = z.object({
  id: idString,
  /** Position of the label, mm. The polygon is computed from the room. */
  position: Point2DSchema,
  /** Optional explicit polygon (mm). When absent, uses the enclosing room. */
  polygon: z.array(Point2DSchema).min(3).max(64).optional(),
  name: z.string().max(60).optional(),
  /** Drawing layer id. Renderers respect layer visibility. */
  layerId: idString.optional(),
  hidden: z.boolean().optional(),
});
export type AreaTag = z.infer<typeof AreaTagSchema>;

/**
 * A vertical section plane through the room. Defined by two plan-space
 * endpoints; the plane is vertical and perpendicular to the floor.
 * `viewDirection` picks which side of the line the camera sits on
 * (`left` = left of the chord direction, `right` = right of it).
 */
export const SectionPlaneSchema = z.object({
  id: idString,
  start: Point2DSchema,
  end: Point2DSchema,
  viewDirection: z.enum(['left', 'right']).default('right'),
  /**
   * Display name for sheets; defaults to `label` in the UI if omitted.
   * Plan line segment still uses `start` / `end` (equivalent to a vertical
   * section plane: origin in plan = chord midpoint, normal = perpendicular).
   */
  name: z.string().max(80).optional(),
  /** 3D camera stand-off in mm; defaults in `computeSection` if omitted. */
  clipDistanceMm: z.number().min(500).max(100_000).optional(),
  label: z.string().max(60).optional(),
  hidden: z.boolean().optional(),
});
export type SectionPlane = z.infer<typeof SectionPlaneSchema>;

/**
 * Filler / scribe panel between cabinets, or between a cabinet run and a wall.
 * Rendered as a thin parallelepiped in 3D and a hatched strip in plan.
 */
export const FillerSchema = z.object({
  id: idString,
  /** Plan-space rectangle (start corner). */
  position: Point2DSchema,
  /** Width along the run, mm. */
  width: positiveDim,
  /** Depth (matches adjacent cabinet depth), mm. */
  depth: positiveDim,
  /** Vertical extent, mm above slab. */
  bottom: nonNegativeDim,
  top: positiveDim,
  /** Rotation around `position`, deg ccw. */
  orientation: z.number().min(-360).max(360).default(0),
  material: z.string().min(1).max(120).default('mdf-18'),
  /** Whether this filler should be scribed (cut to wall profile) on its outer edge. */
  scribed: z.boolean().optional(),
  hidden: z.boolean().optional(),
});
export type Filler = z.infer<typeof FillerSchema>;

/**
 * A continuous worktop / countertop spanning a row of base cabinets. The
 * polygon is plan-space; thickness extrudes upward from `topZ`.
 */
export const WorktopSchema = z.object({
  id: idString,
  polygon: z.array(Point2DSchema).min(3).max(64),
  /** Top of the worktop, mm above slab. */
  topZ: positiveDim,
  /** Worktop thickness, mm. */
  thickness: positiveDim.default(40),
  /** Front-edge overhang past the cabinet face, mm. */
  overhang: nonNegativeDim.default(20),
  /** Edge profile cut around the perimeter. */
  edgeProfile: z.enum(['square', 'eased', 'bullnose', 'mitred', 'ogee']).default('eased'),
  /** Front water stop height, mm, measured on the issued section. */
  waterStopMm: z.number().min(0).max(80).optional(),
  /** Sink inset from the finished front edge, mm. */
  insetFromFrontMm: z.number().min(0).max(600).optional(),
  /** Slab retained in front of the bowl, mm. */
  retainedSlabMm: z.number().min(0).max(600).optional(),
  fixingInstruction: z.string().max(240).optional(),
  material: z.string().min(1).max(120).default('quartz-white'),
  /** Exact organisation material selected for the worktop finish. */
  materialId: idString.optional(),
  /** Colour of an untextured worktop in the editor and native stills. */
  renderBaseColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  /** Reflective roughness of the finished worktop surface in the editor and native stills. */
  renderRoughness: z.number().min(0).max(1).optional(),
  renderEdgeRoughness: z.number().min(0).max(1).optional(),
  /** Relative microrelief of a stock stone worktop. */
  stoneReliefPercent: z.number().min(0).max(250).optional(),
  renderSubsurfaceMm: z.number().min(0).max(10).optional(),
  /** Clockwise rotation of the supplier sample from its original orientation in plan. */
  finishRotationDeg: z.number().min(-180).max(180).optional(),
  /** Physical size of one complete sample image, before rotation in plan. */
  finishRepeat: z.object({ widthMm: positiveDim, heightMm: positiveDim }).optional(),
  /** Optional seam locations (mm along the polygon perimeter). */
  seams: z.array(positiveDim).max(20).optional(),
  /** Plan-space holes, such as a sink bowl. Saved with the worktop. */
  cutouts: z.array(z.array(Point2DSchema).min(3).max(2048)).max(8).optional(),
  /** Base modules this top was built from. A move of one of them rebuilds the outline. */
  sourceModuleIds: z.array(idString).max(40).optional(),
  /** Set when the designer edits the outline. Later cabinet moves leave that outline. */
  outlineLocked: z.boolean().optional(),
  hidden: z.boolean().optional(),
});
export type Worktop = z.infer<typeof WorktopSchema>;

/** Slab (floor / ceiling plate) under or above a Floor. */
export const SlabSchema = z.object({
  /** Slab thickness, mm. */
  thickness: positiveDim.default(150),
  /** Material slug used for finish + costing. */
  material: z.string().min(1).max(120).default('concrete'),
  /** Hatch pattern slug for section views. */
  hatch: z.string().max(40).optional(),
  /** Top elevation override, mm above the floor's `elevation` field. Defaults to 0. */
  topOffset: z.number().min(-1000).max(1000).optional(),
});
export type Slab = z.infer<typeof SlabSchema>;

/**
 * Pitched roof generated from a footprint polygon. We support gable, hip and
 * shed kinds; the geometry generator lives in `@lamna/parametric/roof`.
 */
export const RoofSchema = z.object({
  id: idString,
  kind: z.enum(['gable', 'hip', 'shed', 'flat']).default('hip'),
  footprint: z.array(Point2DSchema).min(3).max(64),
  /** Pitch in degrees from horizontal. Ignored for `flat`. */
  pitchDeg: z.number().min(0).max(60).default(25),
  /** Eave height above the floor slab, mm. */
  eaveHeight: positiveDim.default(2700),
  /** Eave overhang past the footprint, mm. */
  overhang: nonNegativeDim.default(450),
  /** Direction the shed/gable ridge runs (degrees, 0 = +x). */
  ridgeDirection: z.number().min(-180).max(180).optional(),
  material: z.string().min(1).max(120).default('asphalt-shingle'),
});
export type Roof = z.infer<typeof RoofSchema>;

/** Sun / daylight source for solar studies. */
export const SunSchema = z.object({
  /** Latitude, decimal degrees. */
  lat: z.number().min(-90).max(90).default(28.6),
  /** Longitude, decimal degrees. */
  lon: z.number().min(-180).max(180).default(77.2),
  /** Time of day, 0..24. */
  hour: z.number().min(0).max(24).default(12),
  /** Day of year, 1..366. */
  dayOfYear: z.number().int().min(1).max(366).default(80),
  /** Compass rotation of the building, degrees ccw from north. */
  northRotationDeg: z.number().min(-180).max(180).default(0),
  /** Sky / overcast intensity multiplier. */
  skyIntensity: z.number().min(0).max(5).default(1),
  /** Whether the sun light is enabled in the realtime preview. */
  enabled: z.boolean().default(true),
});
export type Sun = z.infer<typeof SunSchema>;

/**
 * Photometric metadata attached to a fixture catalog item, so dragging
 * the item onto the plan auto-populates the corresponding `LightFixture`.
 */
export const FixturePhotometricsSchema = z.object({
  lumens: z.number().positive().max(50_000),
  kelvin: z.number().min(1500).max(8000),
  beamDeg: z.number().min(1).max(180).optional(),
  iesPreset: z
    .enum(['recessed-narrow', 'recessed-wide', 'wall-wash', 'spot-track', 'cove-strip', 'pendant'])
    .optional(),
  iesUrl: z.string().max(300_000).optional(),
  kind: z.enum(['recessed', 'pendant', 'spot', 'cove', 'wall-wash', 'strip', 'track']),
  style: ArchitecturalLightStyleSchema.optional(),
  length: positiveDim.optional(),
  /** Default mounting height above slab, mm. */
  mountZ: nonNegativeDim.optional(),
});
export type FixturePhotometrics = z.infer<typeof FixturePhotometricsSchema>;

/** Dimension / annotation style preset. */
export const DimStyleSchema = z.object({
  id: idString,
  name: safeName,
  units: z.enum(['mm', 'cm', 'm', 'in-frac', 'in-dec']).default('mm'),
  precision: z.number().int().min(0).max(4).default(0),
  fontSize: z.number().positive().max(200).default(80),
  arrowStyle: z.enum(['tick', 'arrow', 'dot', 'open-arrow']).default('tick'),
  arrowSize: z.number().positive().max(200).default(60),
  lineWeight: z.number().positive().max(10).default(1),
  textColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#1f2937'),
  lineColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#1f2937'),
});
export type DimStyle = z.infer<typeof DimStyleSchema>;

/** Title-block fields displayed on a sheet. */
export const TitleBlockSchema = z.object({
  projectName: z.string().max(200).default(''),
  /** Org / contract project code printed on cover + title block. */
  projectCode: z.string().max(80).optional(),
  clientName: z.string().max(200).optional(),
  drawnBy: z.string().max(120).optional(),
  approvedBy: z.string().max(120).optional(),
  date: z.string().max(40).optional(),
  scale: z.string().max(40).optional(),
  sheetNumber: z.string().max(40).optional(),
  notes: z.string().max(2000).optional(),
  /** HTTPS or data-URL image for the org logo on exported PDFs (T-W9a). */
  orgLogoUrl: z.string().max(500_000).optional(),
  /** Design revision number printed on the title block. */
  revisionStamp: z.string().max(40).optional(),
});
export type TitleBlock = z.infer<typeof TitleBlockSchema>;

export const RevisionSchema = z.object({
  id: idString,
  number: z.string().max(20),
  date: z.string().max(40),
  description: z.string().max(500),
  author: z.string().max(120).optional(),
});
export type Revision = z.infer<typeof RevisionSchema>;

/** A single viewport (plan / section / elevation / 3D) on a sheet. */
export const SheetViewportSchema = z.object({
  id: idString,
  kind: z.enum(['plan', 'section', 'elevation', 'perspective', 'schedule', 'assembly']),
  moduleId: idString.optional(),
  lightingPlan: z.boolean().optional(),
  /** Cabinet mark printed on this generated assembly sheet. */
  drawingUnitNumber: z.number().int().positive().safe().optional(),
  /** Source room / floor / section / schedule id. */
  sourceId: idString.optional(),
  /** Sheet-space position, mm. */
  position: Point2DSchema,
  /** Sheet-space size, mm. */
  width: positiveDim,
  height: positiveDim,
  /** Drawing scale denominator (e.g. 50 → 1:50). */
  scale: z.number().positive().max(10_000).default(50),
  /** Optional viewport title shown above the frame. */
  title: z.string().max(120).optional(),
  scheduleRowOffset: z.number().int().nonnegative().optional(),
  scheduleRoomIds: z.array(idString).optional(),
  /** Catalogue selections captured when a board procurement sheet was generated. */
  scheduleMethodSettings: z.object({
    constructionMethodId: z.string().optional(),
    productionMethods: z.object({ methods: z.array(ConstructionMethodSchema), typeDefaults: z.array(ConstructionMethodTypeDefaultSchema) }),
  }).optional(),
  scheduleStockSelections: z.array(ProjectSheetSchema).max(1000).optional(),
  /** Schedule kind for `kind === 'schedule'`. */
  scheduleKind: z
    .enum(['door', 'window', 'opening-setout', 'light', 'module', 'finish', 'board-stock', 'filler', 'worktop', 'hardware', 'appliance', 'furniture-order', 'boq', 'unified-boq'])
    .optional(),
  /**
   * For `kind === 'elevation'`: explicit wall id to elevate. Falls back
   * to the room's longest wall when missing so older sheets keep their
   * previous look.
   */
  wallId: idString.optional(),
  /**
   * For `kind === 'section'`: id of a `SectionPlane` on the source room.
   * The exporter / preview cuts along that plane instead of the room
   * AABB. Optional for backwards compat.
   */
  sectionPlaneId: idString.optional(),
});
export type SheetViewport = z.infer<typeof SheetViewportSchema>;

/**
 * Decor / furniture instance placed in a room. Lighter-weight than
 * `Module` because decor doesn't participate in the cutlist; it just
 * carries a catalog reference + transform.
 */
export const SUPPLIER_SUPPORT_COLUMNS = 39;
export const SUPPLIER_SUPPORT_ROWS = 33;
// One little-endian uint16 per sample. Zero means no surface beneath the ray.
const supplierSupportGrid = z.string()
  .length(SUPPLIER_SUPPORT_COLUMNS * SUPPLIER_SUPPORT_ROWS * 8 / 3)
  .regex(/^[A-Za-z0-9+/]+$/).optional();
const supplierVariants = z.array(z.string().min(1).max(120)).max(64).optional();
const decorKindSchema = z.enum(['sofa', 'bed', 'dining', 'chair', 'rug', 'plant', 'art', 'appliance']);
export const CurtainFabricSchema = z.enum(['linen', 'sheer', 'dim-out']);
export const CurtainFoldSchema = z.enum(['relaxed', 'wave']);
export type CurtainFold = z.infer<typeof CurtainFoldSchema>;
export const FurnitureModelUrlSchema = z.string().regex(
  /^\/(?:(?:uploads|api\/v1\/catalog\/personal-models)\/[a-f\d-]{36}|uploads\/imports\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\.glb$/i,
);

const FurnitureLampSchema = z.object({
  on: z.boolean(),
  lumens: z.number().min(1).max(5000),
  kelvin: z.number().min(1800).max(6500),
  globeFinish: z.enum(['clear', 'etched', 'high-haze']).optional(),
  globeDistribution: z.literal('downward').optional(),
  iesUrl: z.string().max(300_000).optional(),
  iesFileName: z.string().max(255).optional(),
});
type FurnitureLamp = z.infer<typeof FurnitureLampSchema>;

export const RugPileSchema = z.enum(['uniform', 'heathered', 'chevron', 'scanned-wool', 'diamond-wool']);

export const DecorInstanceSchema = z.object({
  id: idString,
  finishReference: z.string().max(160).optional(),
  supplierVariant: z.string().min(1).max(120).optional(),
  catalogModel: z.object({
    variants: supplierVariants,
    supplierSupportGrid,
    name: safeName, category: z.string().max(60).optional(), decorKind: decorKindSchema,
    skuCode: z.string().max(80).optional(),
    modelUrl: FurnitureModelUrlSchema.optional(),
    defaultWidth: positiveDim, defaultDepth: positiveDim, defaultHeight: positiveDim,
  }).optional(),
  sizeFactors: z.object({ width: z.number().positive().max(10), depth: z.number().positive().max(10), height: z.number().positive().max(10) }).optional(),
  upholstery: z.enum(['woven', 'leather', 'velvet']).optional(),
  fabricSheenPercent: z.number().min(0).max(100).optional(),
  rugPile: RugPileSchema.optional(),
  rugTextureScalePercent: z.number().int().min(50).max(200).optional(),
  /** Length of the fringe beyond the short edges of a rectangular rug. */
  rugFringeMm: z.number().finite().min(0).max(100).optional(),
  rugFringeColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  tableEdgeRadiusMm: z.number().min(0).max(18).optional(),
  tabletopRoughness: z.number().min(0).max(1).optional(),
  tabletopVarnish: z.enum(['satin', 'gloss']).optional(),
  tabletopStone: z.enum(['White Marble', 'Beige Travertine']).optional(),
  duvetStyle: z.enum(['relaxed', 'long-drape', 'long-drape-throw', 'folded', 'folded-with-throw', 'folded-with-floor-throw', 'gathered-with-floor-throw', 'gathered-with-fuller-pillows', 'long-drape-with-fuller-pillows', 'long-drape-wide-throw']).optional(),
  duvetThrowFinish: z.literal('wool-boucle').optional(),
  duvetTopFold: z.boolean().optional(),
  duvetThrowAsymmetric: z.literal(true).optional(),
  duvetThrowGathered: z.literal(true).optional(),
  duvetLowerFolds: z.literal(true).optional(),
  duvetThrowDeepFolds: z.boolean().optional(),
  duvetThrowFloorDrape: z.boolean().optional(),
  duvetThrowDrapeWidth: z.literal('narrow').optional(),
  duvetThrowColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  duvetThrowWeavePercent: z.number().int().min(50).max(200).optional(),
  beddingDrape: z.literal('hanging').optional(),
  bedFrameFabricColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  sofaArmShape: z.literal('rounded').optional(),
  /** Use separate dielectric and reflective faces on supported stock mirrors. */
  mirrorConstruction: z.literal('back-silvered').optional(),
  ceramicGlaze: z.literal('gloss').optional(),
  porcelainBody: z.literal(true).optional(),
  ovenDoorGlazing: z.literal('smoked').optional(),
  curtainFabric: CurtainFabricSchema.optional(),
  curtainFold: CurtainFoldSchema.optional(),
  /** Yarn width relative to the stock weave at fixed thread spacing. */
  curtainYarnWidthPercent: z.number().min(75).max(135).optional(),
  curtainOpeningPercent: z.number().min(0).max(100).optional(),
  /** Lengthen or shorten the fabric below its fixed heading, in millimetres. */
  curtainDropOffsetMm: z.number().min(-250).max(250).optional(),
  /** Positive angles tip the room-facing edge of the blind slats downward. */
  blindSlatTiltDeg: z.number().min(-80).max(80).optional(),
  blindSlatProfile: z.enum(['flat', 'crowned']).optional(),
  /** Percentage of the blind drop below its fixed headrail. */
  blindDropPercent: z.number().min(0).max(100).optional(),
  pendantCableExtensionMm: z.number().min(0).max(10000).optional(),
  chaiseSide: z.enum(['left', 'right']).optional(),
  /** Furniture placed before separate drawing prefixes keeps its issued AP mark. */
  drawingPrefix: z.enum(['AP', 'FF']).optional(),
  drawingNumber: z.number().int().positive().safe().optional(),
  catalogItemId: idString,
  position: Point2DSchema,
  orientation: z.number().min(-360).max(360).default(0),
  z: z.number().finite().default(0),
  scale: z.number().positive().max(10).default(1),
  tint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  keepWoodGrain: z.boolean().optional(),
  lamp: (FurnitureLampSchema as z.ZodType<FurnitureLamp>).optional(),
});
export type DecorInstance = z.infer<typeof DecorInstanceSchema>;
type DecorInput = z.input<typeof DecorInstanceSchema>;

/**
 * Saved 3D camera pose. Users can name "shots" of a design and jump
 * back to them from the workspace toolbar.
 */
export const CameraBookmarkSchema = z.object({
  id: idString,
  name: safeName,
  roomId: idString.optional(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  target: z.tuple([z.number(), z.number(), z.number()]),
  fov: z.number().min(10).max(120).default(45),
  viewMode: z.enum(['perspective', 'walk', 'section']).default('perspective'),
  /** Workspace editor view (plan / 3d / split …) captured with the scene. */
  editorViewMode: z.string().max(32).optional(),
  /** Snapshot of resolved layer visibility when the scene was saved. */
  layerVisibility: z.record(z.string(), z.boolean()).optional(),
  sectionPlaneId: z.string().max(64).optional(),
  thumbnail: z.string().max(200_000).optional(),
  /** Saved render compare overlay (rev 16 P1 — AI Render scene loop). */
  renderCompareUrl: z.string().max(500_000).optional(),
  renderCompareModelUrl: z.string().max(500_000).optional(),
  renderCompareOpacity: z.number().min(0).max(100).optional(),
  createdAt: z.string().optional(),
});
export type CameraBookmark = z.infer<typeof CameraBookmarkSchema>;

export const SheetIndexRowSchema = z.object({
  sheetNumber: z.string().max(40),
  title: z.string().max(200),
});
export type SheetIndexRow = z.infer<typeof SheetIndexRowSchema>;

export const SheetSchema = z.object({
  id: idString,
  name: safeName,
  /** Paper size — mm dimensions look up from a small lookup table. */
  paper: z.enum(['A0', 'A1', 'A2', 'A3', 'A4', 'ARCH-D', 'ARCH-E']).default('A2'),
  orientation: z.enum(['landscape', 'portrait']).default('landscape'),
  /** Cover / index pages use dedicated PDF layout (T5.2). */
  sheetKind: z.enum(['cover', 'index', 'exceptions']).optional(),
  /** Rows for `sheetKind === 'index'`. */
  indexRows: z.array(SheetIndexRowSchema).max(200).optional(),
  titleBlock: TitleBlockSchema.optional(),
  revisions: z.array(RevisionSchema).max(50).optional(),
  viewports: z.array(SheetViewportSchema).max(40),
  /** When set, working-drawing export groups sheets into per-floor ZIP entries (T-W9c). */
  exportTag: z.string().max(80).optional(),
  /** Identity of an automatically generated sheet within its issue register. */
  drawingSourceKey: z.string().max(1600).optional(),
  /** LayOut-style scrapbook symbols placed in sheet edit mode (R7-P2.2). */
  /** Design revision this sheet viewport reflects (rev 10 P2 stale detection). */
  linkedModelRevision: z.number().int().min(0).optional(),
  /** Shared identity for one issued sign-off pack (C1). Same on every page of the issue. */
  issueId: z.string().max(64).optional(),
  /** Original sheet key embedded on every archived page, including continuations. */
  issuedSheetId: z.string().max(128).optional(),
  symbols: z
    .array(
      z.object({
        id: idString,
        kind: z.enum([
          'north-arrow',
          'scale-bar',
          'door-swing',
          'section-cut',
          'window-tag',
          'furniture-block',
          'dim-leader',
          'grid-north',
          'appliance-tag',
          'light-fixture',
          'detail-callout',
          'room-tag',
          'grid-bubble',
          'revision-delta',
          'cabinet-tag',
          'worktop-tag',
        ]),
        x: z.number(),
        y: z.number(),
        rotationDeg: z.number().default(0),
        scale: z.number().positive().default(1),
        /** Dim-leader endpoint in sheet mm (rev 15 gap). */
        endX: z.number().optional(),
        endY: z.number().optional(),
        /** Display length in mm when end point set. */
        labelMm: z.number().positive().optional(),
      })
    )
    .max(40)
    .optional(),
});
export type Sheet = z.infer<typeof SheetSchema>;

// ---------------------------------------------------------------------------
// Batch 4 (2026-04-20): CAD draft primitives.
//
// `DraftEntity` covers the open-set of 2D authoring strokes that exist
// alongside semantic walls/modules/doors. Lines, polylines and arcs are
// the bread-and-butter of CAD drafting; closed polylines may carry a
// hatch fill so users can shade fills (cement, tile-pattern, hatch).
// Drafts are persisted per-room so they share the room's local origin
// and travel through DXF round-trips alongside walls.
// ---------------------------------------------------------------------------

export const HatchPatternSchema = z.enum([
  'solid',
  'hatch_45',
  'cross_hatch',
  'dot',
  'concrete',
  'sand',
  'tile',
]);
export type HatchPattern = z.infer<typeof HatchPatternSchema>;

const drawingStyle = {
  /** Stroke colour, hex (#rrggbb). */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Stroke weight in mm (matches CAD line-weight semantics). */
  lineWidth: z.number().min(0).max(50).optional(),
  /** Dash pattern (e.g. "5,2") interpreted as mm runs. */
  dash: z.string().max(40).optional(),
  /** Drawing layer id. Renderers respect layer visibility/lock state. */
  layerId: idString.optional(),
  /** Quick-hide / isolate — omitted from plan until unhidden. */
  hidden: z.boolean().optional(),
};

export const DraftLineSchema = z.object({
  kind: z.literal('line'),
  id: idString,
  start: Point2DSchema,
  end: Point2DSchema,
  ...drawingStyle,
});
export type DraftLine = z.infer<typeof DraftLineSchema>;

export const DraftPolylineSchema = z.object({
  kind: z.literal('polyline'),
  id: idString,
  points: z.array(Point2DSchema).min(2).max(500),
  closed: z.boolean().optional(),
  /** Optional hatch fill — only honoured when `closed` is true. */
  hatch: z
    .object({
      pattern: HatchPatternSchema,
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      angle: z.number().min(-360).max(360).optional(),
      scale: z.number().min(0.05).max(50).optional(),
      opacity: z.number().min(0).max(1).optional(),
    })
    .optional(),
  ...drawingStyle,
});
export type DraftPolyline = z.infer<typeof DraftPolylineSchema>;

export const DraftSplineSchema = z.object({
  kind: z.literal('spline'),
  id: idString,
  points: z.array(Point2DSchema).min(2).max(200),
  closed: z.boolean().optional(),
  /** Samples per control span when rendering / extruding. */
  resolution: z.number().int().min(2).max(64).optional(),
  ...drawingStyle,
});
export type DraftSpline = z.infer<typeof DraftSplineSchema>;

export const DraftArcSchema = z.object({
  kind: z.literal('arc'),
  id: idString,
  center: Point2DSchema,
  radius: z.number().min(0.01).max(1_000_000),
  /** Start angle, degrees, CCW from +X. */
  startAngle: z.number().min(-720).max(720),
  /** End angle, degrees, CCW from +X. */
  endAngle: z.number().min(-720).max(720),
  ...drawingStyle,
});
export type DraftArc = z.infer<typeof DraftArcSchema>;

export const DraftCircleSchema = z.object({
  kind: z.literal('circle'),
  id: idString,
  center: Point2DSchema,
  radius: z.number().min(0.01).max(1_000_000),
  /** When set, paints a solid disc using this hex colour. */
  fill: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  ...drawingStyle,
});
export type DraftCircle = z.infer<typeof DraftCircleSchema>;

export const DraftEntitySchema = z.discriminatedUnion('kind', [
  DraftLineSchema,
  DraftPolylineSchema,
  DraftSplineSchema,
  DraftArcSchema,
  DraftCircleSchema,
]);
export type DraftEntity = z.infer<typeof DraftEntitySchema>;

export const RoomLightingPresetSchema = z.enum([
  'sunset', 'dawn', 'night', 'apartment', 'city', 'park', 'studio', 'warehouse', 'forest', 'lobby',
]);

export const SpaceSchema = z.object({
  renderSetup: RoomRenderSetupSchema.optional(),
  projectMaterialRules: z.array(ProjectMaterialRuleSchema).max(100).optional(),
  id: idString,
  name: safeName,
  walls: z.array(WallSchema).max(500),
  modules: z.array(ModuleSchema).max(2000),
  /** Retain issued marks for removed cabinets so a replacement receives its own number. */
  drawingUnitNumbers: z.record(idString, z.number().int().positive().safe()).optional(),
  setoutDatum: z.object({ name: z.string().trim().min(1).max(64), position: Point2DSchema }).optional(),
  drawingDoorNumbers: z.record(idString, z.number().int().positive().safe()).optional(),
  openingTypeNumbers: z.record(z.string().max(512), z.number().int().positive().safe()).optional(),
  drawingWindowNumbers: z.record(idString, z.number().int().positive().safe()).optional(),
  doors: z.array(DoorSchema).max(200).optional(),
  windows: z.array(WindowOpeningSchema).max(200).optional(),
  columns: z.array(ColumnSchema).max(200).optional(),
  beams: z.array(BeamSchema).max(200).optional(),
  sweepSolids: z.array(SweepSolidSchema).max(200).optional(),
  wallTreatments: z.array<z.ZodType<WallTreatment>>(WallTreatmentSchema).max(500).optional(),
  falseCeiling: FalseCeilingSchema.optional(),
  dimensions: z.array(DimensionSchema).max(500).optional(),
  floorTilings: z.array(FloorTilingSchema).max(50).optional(),
  background: BackgroundTraceSchema.optional(),
  // -- Design-capability extensions (2026-04-24) ---------------------------
  stairs: z.array(StairSchema).max(50).optional(),
  lights: z.array(LightFixtureSchema).max(200).optional(),
  /** Sockets and switches referenced to finished floor. Separate from light fixtures. */
  servicePoints: z.array(z.object({
    id: idString,
    kind: z.enum(['socket', 'switch', 'data']),
    x: z.number().finite(),
    y: z.number().finite(),
    heightAboveFinishedFloorMm: z.number().min(0).max(5000),
    wallId: idString.optional(),
    note: z.string().max(240).optional(),
  })).max(200).optional(),
  constraints: z.array(ConstraintSchema).max(200).optional(),
  moduleFinishes: z.array(ModuleFinishSchema).max(2000).optional(),
  moduleStyles: z.array(ModuleStyleSchema).max(2000).optional(),
  leaders: z.array(LeaderNoteSchema).max(200).optional(),
  angularDims: z.array(AngularDimensionSchema).max(200).optional(),
  areaTags: z.array(AreaTagSchema).max(50).optional(),
  sectionPlanes: z.array(SectionPlaneSchema).max(20).optional(),
  fillers: z.array(FillerSchema).max(200).optional(),
  worktops: z.array(WorktopSchema).max(50).optional(),
  decor: z.array<z.ZodType<DecorInstance, z.ZodTypeDef, DecorInput>>(DecorInstanceSchema).max(500).optional(),
  /** Wardrobe internal kit instances (mirrors, glass shutters, grills, etc.). */
  wardrobeInternals: z.array(WardrobeInternalSchema).max(500).optional(),
  /**
   * Cached "bake view" URL for this room. Populated by the bake worker and
   * read by the VR / share viewer for fast load. Plain string so older clients
   * skip it without breaking. Schema: `/uploads/baked/<designId>/<roomId>.glb`.
   */
  bakedViewUrl: z.string().max(2048).optional(),
  bakedViewAt: z.string().max(40).optional(),
  /** CAD draft primitives (lines, polylines, arcs, circles, hatches). */
  drafts: z.array(DraftEntitySchema).max(2000).optional(),
  /**
   * Room category drives the IBL environment preset, default lux
   * thresholds, and other "room-aware" defaults (e.g. counter-task
   * lighting in `kitchen`). Free-form string so orgs can add their own
   * categories; the renderer picks an HDRI based on a short whitelist.
   */
  category: z
    .enum([
      'living',
      'kitchen',
      'bath',
      'bedroom',
      'dining',
      'office',
      'utility',
      'outdoor',
      'balcony',
      'circulation',
      'other',
    ])
    .optional(),
  /**
   * Image-based-lighting controls applied to this room's walkthrough.
   * `intensity` multiplies the HDRI brightness (0..3, default 1).
   * `presetOverride` lets the user pick a non-default preset without
   * changing the room category.
   */
  ibl: z
    .object({
      intensity: z.number().min(0).max(3).default(1),
      presetOverride: RoomLightingPresetSchema.optional(),
    })
    .partial({ intensity: true })
    .optional(),
  /** B3 — room-level construction method override (job > room > type > org default). */
  constructionMethodId: idString.optional(),
  /** Finish applied to the room slab (E11). */
  floorFinishId: idString.optional(),
  floorFinishName: safeName.optional(),
  floorFinishRepeat: FinishSampleSizeSchema.optional(),
  floorFinishMirror: z.boolean().optional(),
  floorFinishSheen: TileFinishSchema.optional(),
  structurePaintColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  ceilingPaintColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  windowFrameColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  windowFrameSheen: WindowFrameSheenSchema.optional(),
  wallSkirting: z.object({
    heightMm: z.number().min(0).max(300),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
  }).optional(),
});
export type Space = z.infer<typeof SpaceSchema>;

/**
 * A floor groups rooms that share an elevation. The legacy schema only had
 * `rooms[]` directly on `DesignState`; we now support an optional `floors[]`
 * array where each floor stacks at a known Y offset (mm). Backwards-compat
 * shims live in the design store: when `floors` is empty we still read/write
 * `rooms` as a virtual ground-floor.
 */
export const FloorSchema = z.object({
  id: idString,
  name: safeName,
  /** Elevation of this floor's slab above the ground floor, in mm. */
  elevation: z.number().min(-100_000).max(100_000),
  /** Floor-to-floor height, mm. Used to stack 3D walls. */
  height: positiveDim,
  rooms: z.array(SpaceSchema).max(50),
  /** Optional slab description (thickness + material). Used for sections + costing. */
  slab: SlabSchema.optional(),
  /** Optional roof attached to this floor's footprint. */
  roof: RoofSchema.optional(),
  /** Optional plan polygon for this floor's base (E11). */
  baseShape: z.array(Point2DSchema).min(3).max(64).optional(),
});
export type Floor = z.infer<typeof FloorSchema>;

// ---------------------------------------------------------------------------
// Batch 1 (2026-04-20): CAD-parity foundations
// Layers + LayerSets + Buildings (World→Bldg→Floor) + Templates + MfgRules.
// All additive; existing designs round-trip cleanly without migration.
// ---------------------------------------------------------------------------

/**
 * A drawing layer (CAD-style). Every visible primitive may carry a `layerId`
 * that resolves against `DesignState.layers[]`. Layers control color,
 * line-weight, visibility, and lock state at the view layer.
 */
export const LayerSchema = z.object({
  id: idString,
  name: safeName,
  /** Hex color used for this layer's strokes/fills in 2D. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#1f2937'),
  /** Line weight in 2D plan view, mm. */
  lineWidth: z.number().positive().max(10).default(1),
  /** Whether the layer renders. */
  visible: z.boolean().default(true),
  /** Whether the layer is locked (no edits / picks). */
  locked: z.boolean().default(false),
  /** True for built-in default layers (walls, doors, …) — not user-deletable. */
  builtin: z.boolean().optional(),
});
export type Layer = z.infer<typeof LayerSchema>;

/**
 * A named bundle of per-layer overrides (visibility + lock). Switching the
 * active layer set is the standard CAD trick for "show only the plumbing
 * layers", "show working drawing", etc. Layers themselves still live on
 * `DesignState.layers`; this just snapshots which are visible/locked.
 */
export const LayerSetSchema = z.object({
  id: idString,
  name: safeName,
  /** Per-layer override. Missing entries inherit the layer's own default. */
  overrides: z.record(
    idString,
    z.object({
      visible: z.boolean().optional(),
      locked: z.boolean().optional(),
    })
  ),
});
export type LayerSet = z.infer<typeof LayerSetSchema>;

/**
 * A building groups floors. Multiple buildings live on a site (Infurnia's
 * World level). When `DesignState.buildings` is empty, `floors` on the
 * design is treated as a single implicit building.
 */
export const BuildingSchema = z.object({
  id: idString,
  name: safeName,
  /** Position on the site, mm. (0,0) when omitted. */
  origin: Point2DSchema.optional(),
  /** Compass rotation, degrees ccw. */
  rotationDeg: z.number().min(-180).max(180).optional(),
  floors: z.array(FloorSchema).max(50),
});
export type Building = z.infer<typeof BuildingSchema>;

/**
 * Predicate AST for `MfgRule.when`. Combines field tests with boolean
 * connectives. Evaluator lives in `@lamna/parametric/mfgRules`.
 */
const MfgPredicateAtomSchema = z.object({
  /** Field path on a `MfgRuleContext`. */
  field: z.enum([
    'componentType',
    'subUnit',
    'materialTag',
    'width',
    'height',
    'depth',
    'thickness',
    'shelves',
    'drawers',
    'edgeFront',
    'edgeBack',
    'edgeLeft',
    'edgeRight',
    /** String tags from `Module.placementWarnings` (T-W7a). */
    'placementWarnings',
    'always',
  ]),
  op: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains', 'truthy']),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.array(z.number())]).optional(),
});
export type MfgPredicateAtom = z.infer<typeof MfgPredicateAtomSchema>;

export type MfgPredicate =
  | MfgPredicateAtom
  | { all: MfgPredicate[] }
  | { any: MfgPredicate[] }
  | { not: MfgPredicate };

export const MfgPredicateSchema: z.ZodType<MfgPredicate> = z.lazy(() =>
  z.union([
    MfgPredicateAtomSchema,
    z.object({ all: z.array(MfgPredicateSchema).min(1).max(20) }),
    z.object({ any: z.array(MfgPredicateSchema).min(1).max(20) }),
    z.object({ not: MfgPredicateSchema }),
  ])
);

/**
 * Effects a rule may apply when its predicate fires. Resolved into the
 * cutlist row by `applyMfgRules()`.
 */
export const MfgEffectSchema = z.object({
  /** Pre-milling value applied to one or more edges, mm. */
  premillMm: z.number().min(0).max(50).optional(),
  /** Override edge-band notation on the named edges. */
  edgeBand: z
    .object({
      notation: z.string().max(32),
      edges: z.array(z.enum(['front', 'back', 'left', 'right'])).min(1),
    })
    .optional(),
  /** Force a connector SKU on the unit (cam-lock, dowel, minifix…). */
  connectorSku: z.string().max(120).optional(),
  /** Override hardware SKU on the module. */
  hardwareSku: z.string().max(120).optional(),
  /** Flag the row for production-designer review (kanban-style). */
  flagReview: z.string().max(200).optional(),
  /**
   * Hard WO gate: when set, matching panels cannot have a work order created
   * until the rule no longer applies. Unlike `flagReview`, the server does not
   * allow `force=true` to bypass this.
   */
  blockPublish: z.string().max(200).optional(),
  /** Force a specific machining program for CNC (e.g. nest tag). */
  cncTag: z.string().max(60).optional(),
});
export type MfgEffect = z.infer<typeof MfgEffectSchema>;

/**
 * Optional sandboxed JavaScript (server-evaluated only). When set, runs after
 * the declarative `then` effect when the predicate matches. Must return a
 * plain object partial of {@link MfgEffect} (e.g. `{ premillMm: 0.5 }`).
 */
export const MfgRuleScriptSchema = z.string().max(4000).optional();

/**
 * A manufacturing rule. The `when` predicate is evaluated against each
 * cutlist row + originating module; `then` patches the row when it matches.
 * Disabled rules are ignored. Rules apply in declaration order so users can
 * encode priority by reordering.
 */
export const MfgRuleSchema = z.object({
  id: idString,
  name: safeName,
  description: z.string().max(500).optional(),
  enabled: z.boolean().default(true),
  when: MfgPredicateSchema,
  then: MfgEffectSchema,
  /** Server-only JS escape hatch — see `mfg-script-eval.service.ts`. */
  script: MfgRuleScriptSchema,
});
export type MfgRule = z.infer<typeof MfgRuleSchema>;

/** Named output scope — room / floor / all (A5). Empty selectors = all. */
export const WorkscopeSchema = z.object({
  id: idString,
  name: safeName,
  roomIds: z.array(idString).max(50).optional(),
  floorIds: z.array(idString).max(20).optional(),
  all: z.boolean().optional(),
});
export type Workscope = z.infer<typeof WorkscopeSchema>;

/** Clamp / gripper keep-out on a CNC bed (A6). */
export const MachineKeepOutRectSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  /** Default axis unit when `xUnit` / `yUnit` omitted. */
  unit: z.enum(['fraction', 'mm']).optional(),
  xUnit: z.enum(['fraction', 'mm']).optional(),
  yUnit: z.enum(['fraction', 'mm']).optional(),
});
export type MachineKeepOutRect = z.infer<typeof MachineKeepOutRectSchema>;

export const MachineProfileSchema = z.object({
  id: idString,
  vendor: z.string().min(1).max(80),
  bedX: z.number().positive().max(1e7),
  bedY: z.number().positive().max(1e7),
  maxY: z.number().positive().max(1e7).optional(),
  keepOuts: z.array(MachineKeepOutRectSchema).max(32),
});
export type MachineProfile = z.infer<typeof MachineProfileSchema>;

/**
 * A reusable design template — a snapshot of `DesignState` minus identity
 * fields, stored separately on the server. `DesignStateSchema` does not
 * embed templates; the API layer (and admin UI) own them.
 */
const DesignTemplateStateSchema: z.ZodLazy<typeof DesignStateSchema> = z.lazy(() => DesignStateSchema);

const designTemplateFields = {
  id: idString,
  name: safeName,
  description: z.string().max(1000).optional(),
  /** Org slug that owns the template. `null` for built-in templates. */
  orgId: idString.nullable().optional(),
  /** Thumbnail data URL or asset URL. */
  thumbnailUrl: z.string().max(200_000).optional(),
  /** The starter `DesignState` cloned when a designer picks this template. */
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
};
export const DesignTemplateSchema: z.ZodObject<
  typeof designTemplateFields & { state: typeof DesignTemplateStateSchema }
> = z.object({ ...designTemplateFields, state: DesignTemplateStateSchema });
export type DesignTemplate = z.infer<typeof DesignTemplateSchema>;

/**
 * Global Kitchen & Wardrobe preferences. When set, dropping a new module
 * from the kitchen / wardrobe categories applies these defaults instead of
 * the bare ModuleSchema fallbacks. Per-module edits still win on the spot.
 *
 * Mirrors Infurnia's "Global preferences" panel, but expressed as a typed
 * struct that any panel (CatalogPanel, ComponentDesigner) can consume.
 */
export const KitchenWardrobePrefsSchema = z.object({
  /** 'kitchen' or 'wardrobe' — the prefs are scoped per-category. */
  category: z.enum(['kitchen', 'wardrobe']),
  /** Carcass core material slug (e.g. 'bwr-ply-18'). */
  carcassMaterial: z.string().max(120).optional(),
  /** Back panel material (often thinner). */
  backMaterial: z.string().max(120).optional(),
  backThicknessMm: z.number().min(4).max(40).optional(),
  /** External finish slug (laminate / acrylic / paint). */
  extFinish: z.string().max(120).optional(),
  /** Internal finish slug. */
  intFinish: z.string().max(120).optional(),
  /** Edge banding notation applied to all visible edges. */
  edgeBand: z.string().max(64).optional(),
  /** Default door style for shutters. */
  shutterStyle: z.enum(['shaker', 'slab', 'raised', 'glass', 'open']).optional(),
  /** Default handle SKU (resolved from the hardware catalog). */
  handleSku: z.string().max(120).optional(),
  /** Default hinge SKU (2 per hinged door — written to catalogAccessoryRefs). */
  hingeSku: z.string().max(120).optional(),
  /** Worktop material slug (kitchen only — ignored for wardrobe). */
  countertop: z.string().max(120).optional(),
  /** Structured countertop defaults (material + thickness + edge). T-W6a. */
  countertopSpec: KwCountertopPrefsSchema.optional(),
  /** Structured skirting strip defaults. T-W6a. */
  skirtingSpec: KwSkirtingPrefsSchema.optional(),
  /** Skirting / toe-kick height in mm. */
  skirtingHeightMm: z.number().min(0).max(300).optional(),
  /** Skirting finish material slug. */
  skirtingMaterial: z.string().max(120).optional(),
});
export type KitchenWardrobePrefs = z.infer<typeof KitchenWardrobePrefsSchema>;

/**
 * Compiled "design tour" — a stitched sequence of saved 360° panorama
 * renders that the share page can play as a virtual walkthrough. The pano
 * URLs are filled in by the render worker after `panorama_*` jobs complete.
 */
export const DesignTourStopSchema = z.object({
  id: idString,
  name: safeName,
  /** Optional camera bookmark this stop was rendered from. */
  bookmarkId: idString.optional(),
  /** URL of the 360° panorama image (filled in by the render worker). */
  panoUrl: z.string().max(2048).optional(),
  /** Initial yaw / pitch for the viewer (degrees). */
  initialYawDeg: z.number().min(-180).max(180).optional(),
  initialPitchDeg: z.number().min(-90).max(90).optional(),
  /**
   * One line of narration (shown in the share tour player under the org chip).
   * Complements `name` (per-stop title).
   */
  narration: z.string().max(200).optional(),
  /** Hotspot links to other stops. `targetId` references another stop's id. */
  hotspots: z
    .array(
      z.object({
        targetId: idString,
        yawDeg: z.number().min(-180).max(180),
        pitchDeg: z.number().min(-90).max(90),
        label: z.string().max(80).optional(),
      })
    )
    .max(20)
    .optional(),
});
export type DesignTourStop = z.infer<typeof DesignTourStopSchema>;

export const DesignTourSchema = z.object({
  id: idString,
  name: safeName,
  /** Stops are visited in array order by default. */
  stops: z.array(DesignTourStopSchema).max(40),
  /** Tour-wide auto-advance in seconds (0 = manual). */
  autoAdvanceSec: z.number().min(0).max(120).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type DesignTour = z.infer<typeof DesignTourSchema>;

/**
 * World / site geo metadata. Lives at the top of the hierarchy and lets
 * multi-building campus designs round-trip a true plot footprint, north
 * vector and lat/lon. `plotPolygon` is in mm (site-local).
 */
export const WorldSchema = z.object({
  /** Latitude / longitude in decimal degrees. */
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  /** Compass rotation of the +Y axis from true north, degrees ccw. */
  northRotationDeg: z.number().min(-180).max(180).optional(),
  /** Plot polygon in site-local mm; the site origin sits inside this poly. */
  plotPolygon: z.array(Point2DSchema).max(64).optional(),
  /** Display unit for the site plan view. */
  unit: z.enum(['mm', 'cm', 'm', 'ft-in']).optional(),
});
export type World = z.infer<typeof WorldSchema>;

/** Default layer seed used when a fresh design is created. */
export const DEFAULT_LAYERS: Layer[] = [
  { id: 'layer-walls', name: 'Walls', color: '#1f2937', lineWidth: 2, visible: true, locked: false, builtin: true },
  { id: 'layer-openings', name: 'Doors & Windows', color: '#7c3aed', lineWidth: 1, visible: true, locked: false, builtin: true },
  { id: 'layer-modules', name: 'Cabinets', color: '#0e7490', lineWidth: 1, visible: true, locked: false, builtin: true },
  { id: 'layer-dims', name: 'Dimensions', color: '#dc2626', lineWidth: 1, visible: true, locked: false, builtin: true },
  { id: 'layer-notes', name: 'Notes & Leaders', color: '#ea580c', lineWidth: 1, visible: true, locked: false, builtin: true },
  { id: 'layer-electrical', name: 'Electrical', color: '#facc15', lineWidth: 1, visible: false, locked: false, builtin: true },
  { id: 'layer-plumbing', name: 'Plumbing', color: '#0ea5e9', lineWidth: 1, visible: false, locked: false, builtin: true },
  { id: 'layer-tracing', name: 'Tracing Background', color: '#94a3b8', lineWidth: 1, visible: true, locked: true, builtin: true },
];

const designStateShape = {
  stockSelections: z.array(ProjectSheetSchema).max(1000).refine(
    sheets => new Set(sheets.map(s => sheetScheduleKey(s.finish, s.core, s.thick))).size === sheets.length,
    'Choose one sheet per finish, core and thickness.',
  ).optional(),
  designName: safeName,
  rooms: z.array(SpaceSchema).min(0).max(50),
  /** Optional multi-floor structure. When present, `rooms` is a fallback for
   * the active floor and may be empty. */
  floors: z.array(FloorSchema).max(20).optional(),
  /** Currently active floor id; undefined means use top-level `rooms`. */
  activeFloorId: idString.optional(),
  /** Site-level groupings of floors. Buildings wrap floors when present. */
  buildings: z.array(BuildingSchema).max(20).optional(),
  /** Currently active building id; undefined → flat floor mode. */
  activeBuildingId: idString.optional(),
  /** CAD-style drawing layers. Seeded from `DEFAULT_LAYERS` on new designs. */
  layers: z.array(LayerSchema).max(200).optional(),
  /** Named layer-visibility/lock bundles. */
  layerSets: z.array(LayerSetSchema).max(40).optional(),
  /** Currently applied layer set; undefined → use each layer's own state. */
  activeLayerSetId: idString.optional(),
  /** Manufacturing rules (predicate→effect) applied during cutlist gen. */
  mfgRules: z.array(MfgRuleSchema).max(200).optional(),
  /** Named output scopes (A5). When `activeWorkscopeId` set, cutlist / quote / sheets honour it. */
  workscopes: z.array(WorkscopeSchema).max(40).optional(),
  activeWorkscopeId: idString.optional(),
  /** CNC machine keep-out library stored with mfg rules (A6). */
  machineProfiles: z.array(MachineProfileSchema).max(20).optional(),
  /** Sun / daylight settings for solar studies. */
  sun: SunSchema.optional(),
  /** Reusable dimension styles. The first entry is treated as the default. */
  dimStyles: z.array(DimStyleSchema).max(20).optional(),
  /** Construction-document sheets (multi-page export). */
  sheets: z.array(SheetSchema).max(1000).optional(),
  /** Project-wide fixture reservations, retained after removal and revision restore. */
  drawingLightNumbers: z.record(z.string().max(1600), z.number().int().positive().safe()).optional(),
  drawingApplianceNumbers: z.record(z.string().max(1600), z.number().int().positive().safe()).optional(),
  openingTypeNumbers: z.record(z.string().max(512), z.number().int().positive().safe()).optional(),
  drawingSheetNumbers: z.record(z.string().max(1600), z.string().max(80)).optional(),
  /** Saved camera poses for quick "shot" recall. */
  cameraBookmarks: z.array(CameraBookmarkSchema).max(50).optional(),
  /** Compiled design tours (sequences of stitched 360° panoramas). */
  tours: z.array(DesignTourSchema).max(20).optional(),
  /** Global Kitchen + Wardrobe defaults (max two: one per category). */
  kwPrefs: z.array(KitchenWardrobePrefsSchema).max(2).optional(),
  /** Site-level metadata for multi-building campus designs. */
  world: WorldSchema.optional(),
  /** Server-captured rules for reproducible factory output from this saved revision. */
  productionMethods: z.object({ methods: z.array(ConstructionMethodSchema), typeDefaults: z.array(ConstructionMethodTypeDefaultSchema) }).optional(),
  /** B3 — job-level construction method override (wins over room/type/org). */
  constructionMethodId: idString.optional(),
};
export const DesignStateSchema: z.ZodObject<typeof designStateShape> = z.object(designStateShape);
export type DesignState = z.infer<typeof DesignStateSchema>;

export const CommentSchema = z.object({
  id: idString,
  designId: idString,
  authorId: idString,
  authorName: z.string().max(120).optional(),
  body: z.string().min(1).max(4000),
  /** Optional anchor: a 2D world point or a moduleId. */
  anchorRoomId: idString.optional(),
  anchorX: z.number().finite().optional(),
  anchorY: z.number().finite().optional(),
  anchorModuleId: idString.optional(),
  sceneId: idString.optional(),
  /** JSON-serialized camera bookmark when the comment was placed. */
  cameraJson: z.string().max(8000).optional(),
  threadId: idString.optional(),
  /** Factory anchor — cutlist panel name (T7.3). */
  anchorCutlistPanel: z.string().max(120).optional(),
  anchorWorkOrderId: idString.optional(),
  resolved: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});
export type Comment = z.infer<typeof CommentSchema>;

/** Infurnia-style catalog domain (modules vs materials / hardware libraries). */
export const CatalogDomainSchema = z.enum(['module', 'hardware', 'finish', 'core', 'shutter']);
export type CatalogDomain = z.infer<typeof CatalogDomainSchema>;

/** BI-C4 — catalog origin bucket for scope chips (server + client vendor rows). */
export const CatalogScopeSchema = z.enum(['default', 'org', 'personal', 'vendor']);
export type CatalogScope = z.infer<typeof CatalogScopeSchema>;

export const CatalogItemSchema = z.object({
  /** Stable id (server cuid for org-uploaded items, `built-in:<slug>` for the
   *  hardcoded set). Modules carry this in `catalogItemId` so the 3D viewer
   *  can resolve the GLB without dimension heuristics. */
  id: idString.optional(),
  type: ModuleTypeSchema,
  /** Which admin catalog section this SKU belongs to (defaults to `module`). */
  domain: CatalogDomainSchema.optional(),
  brandId: idString.optional(),
  skuCode: z.string().max(80).optional(),
  description: z.string().max(8000).optional(),
  /** 5th-level group slug under {@link category} (matches taxonomy `groups`). */
  catalogGroupSlug: z.string().max(64).optional(),
  sortOrder: z.number().int().min(0).max(1_000_000).optional(),
  name: safeName,
  defaultWidth: positiveDim,
  defaultHeight: positiveDim,
  defaultDepth: positiveDim,
  defaultThick: positiveDim,
  defaultShelves: z.number().int().min(0).max(50),
  defaultDrawers: z.number().int().min(0).max(50),
  customModuleId: idString.optional(),
  customPanels: z.array(CutlistRowSchema).max(500).optional(),
  modelUrl: z.string().url().optional(), // Phase 5: server-backed catalog
  /**
   * M6 — when true, 3D may show `modelUrl` GLB instead of `panelsOf` solids.
   * Default / omitted: catalog carcass uses `panelsOf` (shop-correct).
   */
  displayOnlyModel: z.boolean().optional(),
  /** Absolute `https://…` URL or root-relative `/…` path (e.g. built-in `/catalog-thumbs/*.webp`). */
  thumbnailUrl: z.string().max(2000).optional(),
  /** Coarse category for the catalog filter (kitchen, wardrobe, bath, …). */
  category: z.string().max(60).optional(),
  /** Second-level label (mirrors DB `subCategory`). */
  subCategory: z.string().max(80).optional(),
  /**
   * Parametric definition copied from a published {@link CustomModuleSchema}
   * so instances can store {@link ModuleSchema.customParameterValues}.
   */
  defaultDrawerHeight: positiveDim.optional(),
  moduleParameters: z.array(CustomModuleParameterSchema).max(40).optional(),
  /**
   * Snapshot cutlist at publish time for custom-module SKUs (panel graph →
   * rows). Merged onto placed modules as `customPanels`.
   */
  publishedCustomCutlist: z.array(CutlistRowSchema).max(500).optional(),
  /**
   * Raw panel graph (with expression strings) from the published custom
   * module — used to re-resolve placed instances when SKU parameters change
   * (T-W4c). Renderer + cutlist prefer this over `publishedCustomCutlist`.
   */
  publishedCustomPanelsRaw: z.array(PanelDefinitionSchema).max(500).optional(),
  /** Default door style applied when this item is dropped onto a plan. */
  defaultDoorStyle: z.enum(['shaker', 'slab', 'raised', 'glass', 'open']).optional(),
  /**
   * Optional per-face finish slugs merged onto new modules at drop time
   * (after kitchen/wardrobe prefs); same keys as {@link ModuleSchema} `faceFinish`.
   */
  defaultFaceFinish: z
    .object({
      front: z.string().max(120).optional(),
      back: z.string().max(120).optional(),
      left: z.string().max(120).optional(),
      right: z.string().max(120).optional(),
      top: z.string().max(120).optional(),
      bottom: z.string().max(120).optional(),
    })
    .partial()
    .optional(),
  /** Optional per-edge banding merged onto new modules at drop time. */
  defaultEdgeBands: z
    .object({
      front: z.string().max(64).optional(),
      back: z.string().max(64).optional(),
      left: z.string().max(64).optional(),
      right: z.string().max(64).optional(),
    })
    .partial()
    .optional(),
  /**
   * Optional photometric metadata. When present, the catalog item represents
   * a lighting fixture and dragging it onto the canvas creates a
   * `LightFixture` rather than a `Module`.
   */
  photometrics: FixturePhotometricsSchema.optional(),
  /**
   * Marks the catalog item as decor / furniture (sofa, bed, dining set,
   * planter, art). Decor items create `DecorInstance` rows on the active
   * room rather than `Module` rows, so they don't enter the cutlist.
   */
  decorKind: decorKindSchema.optional(),
  supplierVariants,
  supplierSupportGrid,
  /** BI-C4 — `default` = platform / built-ins; `vendor` = merged hardware vendor JSON. */
  scope: CatalogScopeSchema.optional(),
  /** BI-C4 — custom-module SKU promoted to org-wide (admin). */
  promotedToOrgCatalog: z.boolean().optional(),
  /** K7 — personal owner; omitted/null on platform / org SKUs. */
  ownerUserId: idString.nullish(),
  /** X3 — optional branch; omitted/null = org-wide. */
  businessUnitId: idString.nullish(),
  /**
   * Purchasing state for a catalogue variant. Omitted or `qualified` can be placed.
   * `unresolved` and `retired` stay on historical issues and block a new placement.
   */
  purchasingStatus: z.enum(['qualified', 'unresolved', 'retired']).optional(),
});
export type CatalogItem = z.infer<typeof CatalogItemSchema>;

// Workspace layout schema -- mirrors the client-side workspace store. Stored
// per-user on the server so the same dock layout follows you between devices.
export const WorkspaceLayoutSchema = z.object({
  sizes: z.object({
    left: z.number().min(0).max(100),
    right: z.number().min(0).max(100),
    bottom: z.number().min(0).max(100),
  }),
  slots: z.record(
    z.string(),
    z.object({
      zone: z.enum(['left', 'right', 'bottom', 'floating']),
      collapsed: z.boolean(),
      visible: z.boolean(),
      order: z.number().int(),
      floatX: z.number().optional(),
      floatY: z.number().optional(),
      floatW: z.number().positive().optional(),
      floatH: z.number().positive().optional(),
    })
  ),
  name: z.string().max(60).optional(),
});
export type WorkspaceLayout = z.infer<typeof WorkspaceLayoutSchema>;

/**
 * Physically-based texture set. URLs are resolved by the asset pipeline;
 * `data:` URIs are accepted for inline previews. The renderer wires them
 * onto a Three.js `MeshPhysicalMaterial` (Three: `map`, `normalMap`,
 * `roughnessMap`, `metalnessMap`, `aoMap`, `displacementMap`).
 */
export const PbrMapsSchema = z.object({
  albedo: z.string().max(4096).optional(),
  normal: z.string().max(4096).optional(),
  roughness: z.string().max(4096).optional(),
  metalness: z.string().max(4096).optional(),
  ao: z.string().max(4096).optional(),
  displacement: z.string().max(4096).optional(),
  /** UV repeat. 1 = world-space 1m tile. */
  repeat: z.number().positive().max(64).optional(),
  /** Base colour tint multiplied with the albedo map. */
  tint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Optional roughness/metalness scalars when the corresponding map is missing. */
  roughnessScalar: z.number().min(0).max(1).optional(),
  metalnessScalar: z.number().min(0).max(1).optional(),
});
export type PbrMaps = z.infer<typeof PbrMapsSchema>;

export const MaterialSchema = z.object({
  id: idString,
  name: safeName,
  edgebandingNotation: z.string().max(32).optional(),
  pricePerSqm: z.number().nonnegative().optional(),
  grainDirection: z.enum(['length', 'width', 'none']).optional(),
  /** PBR texture set for hi-fidelity preview. */
  pbr: PbrMapsSchema.optional(),
  cabinetRoughness: z.string().max(4096).optional(),
  cabinetNormal: z.string().max(4096).optional(),
  cabinetMetalness: z.string().max(4096).optional(),
  /** Stock sheets L×W mm + optional inventory qty (E1). Plus nest still takes `boards[]`. */
  boardSizes: z
    .array(
      z.object({
        length: z.number().positive().max(100_000),
        width: z.number().positive().max(100_000),
        qty: z.number().int().positive().max(10_000).optional(),
      })
    )
    .max(20)
    .optional(),
});
export type Material = z.infer<typeof MaterialSchema>;

