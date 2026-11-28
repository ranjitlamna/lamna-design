/** Module-definition kernel (CUT-08…13). Origin = min corner; x = width, y = height, z = depth (front = 0). */

export type Vec3 = [number, number, number];

export type AssemblyRole =
  | 'side'
  | 'topbottom'
  | 'back'
  | 'door'
  | 'drawerfront'
  | 'drawerbox'
  | 'shelf'
  | 'partition'
  | 'skirting'
  | 'hanging'
  | 'panel';

export type AssemblySide = 'left' | 'right' | 'top' | 'bottom' | 'back';

export type JointKind = 'butt' | 'groove' | 'shelfPins' | 'hinge' | 'runner' | 'screwed';

export interface AssemblyPart {
  partId: string;
  name: string;
  /** Original panel name from generation — machining maps by this, not `name`. */
  sourceName: string;
  role: string;
  side?: AssemblySide;
  origin: Vec3;
  size: Vec3;
  thick: number;
  material: string;
  copies: number;
  /** Face dimensions before 3D placement (cutlist width / length). */
  cutW: number;
  cutL: number;
}

export interface AssemblyJoint {
  kind: JointKind;
  a: string;
  b: string;
}

export interface Assembly {
  parts: AssemblyPart[];
  joints: AssemblyJoint[];
  bounds: Vec3;
  /** Machining panel name → partId. Survives part-name rename. */
  machiningPartIds: Record<string, string>;
  /** Source parametric module; used by assemblyToMachining. */
  parametric?: unknown;
}

export interface ModuleDefinition {
  kind: 'parametric';
  module: ParametricInput;
}

export interface ParametricDims {
  W?: number;
  H?: number;
  D?: number;
}

export interface ShelfInput {
  has?: boolean;
  count?: number;
  fullWidth?: boolean;
  customSize?: number;
  depthMode?: 'full' | 'reduced' | 'offset';
  vpZoneCount?: number;
  midAboveDrawers?: boolean;
}

export interface DrawerInput {
  has?: boolean;
  count?: number;
  layout?: 'side_by_side' | 'top_bottom';
  drawerHeights?: number[];
  bankHeight?: number;
}

export interface ExpoInput {
  leftExpo?: boolean;
  rightExpo?: boolean;
  topExpo?: boolean;
  bottomExpo?: boolean;
  backExpo?: boolean;
}

export interface GeneralInput {
  hasBackPanel?: boolean;
  backPanelThickness?: 8 | 14 | 18 | number;
  hasShutter?: boolean;
  numberOfShutters?: number;
  shutterType?: 'overlay' | 'inset';
  shutterMechanism?: 'hinged' | 'sliding';
  handleType?: string;
  hingeSides?: ('left' | 'right')[];
  topJoint?: 'between' | 'over';
  backFixing?: 'groove' | 'screwed';
  base?: 'plinth' | 'legs';
}

export type SectionContent =
  | { kind: 'open' }
  | { kind: 'shelves'; count: number; adjustable?: boolean; centers?: number[]; setback?: number; setbacks?: number[] }
  | { kind: 'drawers'; count: number; heights?: number[]; boxDepth?: number; boxDepths?: number[] }
  | { kind: 'hanging'; rodCount?: number; centers?: number[] }
  | { kind: 'doors'; count: number; widths?: number[] }
  | { kind: 'sink'; doorCount?: number; railHeight?: number; plumbingShelf?: boolean }
  | { kind: 'oven'; openingHeight?: number }
  | { kind: 'pullout'; count?: number };

export interface ModuleSectionInput {
  widthFraction?: number;
  fixedWidth?: number;
  content: SectionContent;
}

export type ZoneSplitDir = 'cols' | 'rows';

export interface ZoneChildInput {
  weight?: number;
  fixedSize?: number;
  zone: ModuleZoneInput;
}

export type ModuleZoneInput =
  | { kind: 'split'; dir: ZoneSplitDir; children: ZoneChildInput[] }
  | { kind: 'content'; content: SectionContent };

export interface ZoneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ZoneLeaf {
  rect: ZoneRect;
  content: SectionContent;
  path: string;
}

export interface ZoneDividerRect {
  rect: ZoneRect;
  dir: ZoneSplitDir;
}

export interface ParametricInput {
  moduleType?: string;
  width: number;
  height: number;
  depth: number;
  width1?: number;
  width2?: number;
  /** L-corner second-leg depth. Absent or 0 ⇒ `depth`. */
  depth2?: number;
  /** Blind-corner panel width (mm). The cut uses `depth`; the wizard stores that same number here. */
  blindStile?: number;
  blindSide?: 'left' | 'right';
  thick: number;
  skirtingHeight?: number;
  material?: string;
  internalLaminate?: string;
  shutterLaminate?: string;
  exposeLaminate?: string;
  skirtingLaminate?: string;
  expo?: ExpoInput;
  general?: GeneralInput;
  fixedShelves?: ShelfInput;
  adjustableShelves?: ShelfInput;
  verticalPartitions?: ShelfInput;
  drawers?: DrawerInput;
  hardwareTokens?: Record<string, number>;
  hasLoft?: boolean;
  loftHeight?: number;
  hangingRods?: number;
  sections?: ModuleSectionInput[];
  layout?: ModuleZoneInput;
}

export interface DraftPart {
  name: string;
  role: AssemblyRole;
  side?: AssemblySide;
  cutW: number;
  cutL: number;
  thick: number;
  copies: number;
  material: string;
  /** Place in the carcass (false = park beside the module). */
  carcass: boolean;
}

export interface AssemblyRow {
  partId: string;
  panel: string;
  width: number;
  length: number;
  thick: number;
  copies: number;
  material: string;
}

export interface AssemblyMachiningPanel {
  partId: string;
  panel: string;
  ops: { type: string; kind: string; x: number; y: number; [k: string]: unknown }[];
  width: number;
  length: number;
  thickness: number;
  notes: string[];
  role: string;
  face: 'A';
}

export type ParametricMachiningFn = (
  mod: unknown,
  cfg?: Record<string, unknown>,
) => { panels: Array<Omit<AssemblyMachiningPanel, 'partId'> & { partId?: string; face?: 'A' | 'B' }> };
