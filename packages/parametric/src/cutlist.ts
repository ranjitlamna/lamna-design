/**
 * Cutlist core — implementation moved to `@lamna/cutlist-engine` (lamnaplus
 * repo) per ADR-0001 / Phase 0.2 (see `docs/engine-consolidation.md`).
 * This module re-exports it so the `@lamna/parametric` API stays stable.
 */
export {
  resolvePanelDefinitionEdges,
  panelsToCutlistRows,
  aggregateCutlist,
  cutlistToCsv,
  type CsvProfile,
  type CutlistCsvOptions,
} from '@lamna/cutlist-engine';
