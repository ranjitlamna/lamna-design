/**
 * MAXRECTS-BSSF nesting — implementation moved to `@lamna/cutlist-engine`
 * (lamnaplus repo) per ADR-0001 / Phase 0.2. The canonical optimizer
 * *service* runs in the lamnaplus backend (Phase 0.4); this re-export keeps
 * type compatibility and local previews working until the server proxy
 * cutover completes.
 */
export {
  nestPanels,
  nestPanelsTrueShape,
  nestPanelsGuillotine,
  validateGuillotineLayout,
  sawLayoutError,
  GUILLOTINE_ALGORITHM_ID,
  TRUESHAPE_ALGORITHM_ID,
  optimizePanelOrientation,
  edgebandingProgram,
  edgebandingProgramToCsv,
  edgebandingProgramToHomagCsv,
  edgebandingProgramToBiesseCsv,
  edgebandingProgramToOemCsv,
  type NestPanel,
  type BoardSpec,
  type PlacedRect,
  type RemnantHint,
  type BoardLayout,
  type NestingSummary,
  type NestingResult,
  type EdgebandingProgramLine,
  type EdgebandOemFormat,
  type TrueShapeCutlistRow,
  type GuillotineMachine,
  type GuillotineCut,
  type GuillotineBoardLayout,
  type GuillotineNestingResult,
  type GuillotineNestOptions,
  guillotineCutList,
  guillotineCutListForBoard,
  guillotineCutListText,
  validateGuillotineCutCoverage,
  renderGuillotineBoardSvg,
  renderGuillotineDiagramSheet,
  GUILLOTINE_DIAGRAM_PRINT_CSS,
  type GuillotineCutListLine,
  type GuillotineDiagramOptions,
} from '@lamna/cutlist-engine';
export { sawingCutSequence } from './sawingOrder.js';
