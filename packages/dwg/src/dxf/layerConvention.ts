/**
 * DXF layer naming for interoperability (BI-D3).
 *
 * - **`lamna`** — legacy `LMN_*` layers (default, backward compatible).
 * - **`aia`** — short AIA-style discipline prefixes for CAD/BIM exchange.
 */
export type DxfLayerConvention = 'lamna' | 'aia';

export type DxfSemanticRole =
  | 'wall'
  | 'door'
  | 'window'
  | 'cabinet'
  | 'cabinetInterior'
  | 'lighting'
  | 'furniture'
  | 'tiling'
  | 'unitMark'
  | 'worktop'
  | 'cutout'
  | 'dim'
  | 'notes'
  | 'roomLabel';

const LAMNA: Record<DxfSemanticRole, string> = {
  wall: 'LMN_WALLS',
  door: 'LMN_OPENINGS',
  window: 'LMN_OPENINGS',
  cabinet: 'LMN_CABINETS',
  cabinetInterior: 'LMN_CABINET_INTERNALS',
  lighting: 'LMN_LIGHTS',
  furniture: 'LMN_FURNITURE',
  tiling: 'LMN_FLOOR_TILE',
  unitMark: 'LMN_UNIT_MARKS',
  worktop: 'LMN_WORKTOPS',
  cutout: 'LMN_WORKTOP_OPENINGS',
  dim: 'LMN_DIMS',
  notes: 'LMN_NOTES',
  roomLabel: 'LMN_NOTES',
};

const AIA: Record<DxfSemanticRole, string> = {
  wall: 'A-WALL',
  door: 'A-DOOR',
  window: 'A-GLAZ',
  cabinet: 'A-FURN',
  cabinetInterior: 'A-FURN-INT',
  lighting: 'E-LITE-FIXT',
  furniture: 'A-FURN-EQPM',
  tiling: 'A-FLOR-PATT',
  unitMark: 'A-FURN-IDEN',
  worktop: 'A-FURN-TOPS',
  cutout: 'A-FURN-TOPS-OPEN',
  dim: 'A-DIMS',
  notes: 'A-ANNO',
  roomLabel: 'A-ROOM',
};

export function semanticLayerName(
  convention: DxfLayerConvention,
  role: DxfSemanticRole
): string {
  return convention === 'aia' ? AIA[role] : LAMNA[role];
}

/** LAYER table rows (name + display colour) always emitted for the active convention. */
export function builtInLayerRows(
  convention: DxfLayerConvention
): Array<{ name: string; hex: string }> {
  if (convention === 'lamna') {
    return [
      { name: LAMNA.wall, hex: '#1f2937' },
      { name: LAMNA.door, hex: '#7c3aed' },
      { name: LAMNA.cabinet, hex: '#0e7490' },
      { name: LAMNA.lighting, hex: '#ad6820' },
      { name: LAMNA.furniture, hex: '#634979' },
      { name: LAMNA.tiling, hex: '#6c737a' },
      { name: LAMNA.cabinetInterior, hex: '#94a3b8' },
    { name: LAMNA.unitMark, hex: '#195253' },
      { name: LAMNA.worktop, hex: '#236b78' },
      { name: LAMNA.cutout, hex: '#bf5c12' },
      { name: LAMNA.dim, hex: '#dc2626' },
      { name: LAMNA.notes, hex: '#ea580c' },
    ];
  }
  return [
    { name: AIA.wall, hex: '#1f2937' },
    { name: AIA.door, hex: '#b45309' },
    { name: AIA.window, hex: '#0369a1' },
    { name: AIA.cabinet, hex: '#0e7490' },
    { name: AIA.lighting, hex: '#ad6820' },
    { name: AIA.furniture, hex: '#634979' },
    { name: AIA.tiling, hex: '#6c737a' },
    { name: AIA.cabinetInterior, hex: '#94a3b8' },
    { name: AIA.unitMark, hex: '#195253' },
    { name: AIA.worktop, hex: '#236b78' },
    { name: AIA.cutout, hex: '#bf5c12' },
    { name: AIA.dim, hex: '#dc2626' },
    { name: AIA.notes, hex: '#64748b' },
    { name: AIA.roomLabel, hex: '#15803d' },
  ];
}
