/**
 * Canonical cutlist types — Cutlist Data Contract v1.
 *
 * Structural (no Zod) so both repos can use them without a shared
 * validation dependency:
 *  - lamna-design's `CutlistRow` / `PanelDefinition` (Zod-inferred in
 *    `@lamna/types`) are structurally assignable to these.
 *  - lamnaplus persists rows via `Cutlist`/`Panel` Prisma models; the field
 *    mapping lives in docs/CAPABILITIES.md (Cutlist engine).
 *
 * All dimensions are millimetres.
 */

export type GrainAxis = 'length' | 'width' | 'none';

/** Canonical interchange row (one logical panel spec, `copies` ≥ 1). */
export interface CutlistRow {
  panel: string;
  copies: number;
  thick: number;
  width: number;
  length: number;
  material: string;
  /** Edge band SKU per side; empty string = no band. */
  f: string;
  b: string;
  l: string;
  r: string;
  /** Machining DSL tokens + free text (see machining.ts). */
  info: string;
  grain?: GrainAxis;
}

/**
 * Minimal authoring-side panel definition. lamna-design's full
 * `PanelDefinition` (expressions, ids) is a structural superset.
 */
export interface PanelDefinitionLike {
  name: string;
  width: number;
  length: number;
  thick: number;
  copies: number;
  material: string;
  f: string;
  b: string;
  l: string;
  r: string;
  /**
   * Optional per-edge band override in flat 2D view; maps top→f, bottom→b,
   * left→l, right→r. `'none'` / `'0'` suppress the inherited band.
   */
  edgeBands?: {
    top?: string;
    bottom?: string;
    left?: string;
    right?: string;
  };
}
