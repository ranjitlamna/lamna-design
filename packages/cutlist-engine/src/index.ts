/**
 * @lamna/cutlist-engine — canonical cutlist engine shared by lamnaplus and
 * lamna-design (see docs/CAPABILITIES.md — Cutlist engine).
 *
 * Consumed:
 *  - lamnaplus backend: optimizer service, cutlist sync, label batches
 *  - lamnaplus frontend: cutlist workspace
 *  - lamna-design `@lamna/parametric`: build-time re-export (API stays stable)
 */

export type { CutlistRow, PanelDefinitionLike, GrainAxis } from './types.js';

export {
  resolvePanelDefinitionEdges,
  panelsToCutlistRows,
  aggregateRows,
  aggregateCutlist,
  cutlistToCsv,
  formatExportLengthMmCompact,
  type CsvProfile,
  type CutlistCsvOptions,
  type ExportDisplayUnit,
} from './cutlist.js';

export {
  parseMachiningOps,
  machiningOpsToInfo,
  parsedMachiningToOps,
  type PanelBore,
  type PanelDado,
  type PanelSystem32,
  type ParsedMachining,
  type StructuredHoleOp,
  type StructuredGrooveOp,
  type StructuredMachiningOp,
} from './machining.js';

export {
  nestPanels,
  NESTING_ALGORITHM_ID,
  type NestPanel,
  type BoardSpec,
  type PlacedRect,
  type RemnantHint,
  type BoardLayout,
  type NestingSummary,
  type NestingResult,
} from './nesting.js';

export {
  nestBoardId,
  stampNestBoardIds,
  panelBoardIdsFromNest,
  boardIdsForCutlistRows,
  nestBoardLabel,
} from './nestBoardId.js';

export {
  sawingCutSequence,
  guillotineCutList,
  guillotineCutListForBoard,
  guillotineCutListText,
  validateGuillotineCutCoverage,
  type GuillotineCutListLine,
} from './sawingOrder.js';

export {
  renderGuillotineBoardSvg,
  renderGuillotineDiagramSheet,
  GUILLOTINE_DIAGRAM_PRINT_CSS,
  type GuillotineDiagramOptions,
} from './guillotineDiagram.js';

export {
  cutlistRowKey,
  nestPanelId,
  rowKeyFromNestPanelId,
} from './cutlistRowKey.js';

export {
  edgebandingProgram,
  edgebandingProgramToCsv,
  edgebandingProgramToHomagCsv,
  edgebandingProgramToHomagNative,
  edgebandingProgramToBiesseCsv,
  edgebandingProgramToBiesseNative,
  edgebandingProgramToOemCsv,
  type EdgebandingProgramLine,
  type EdgebandingProgramOptions,
  type EdgebandOemFormat,
} from './edgebandingProgram.js';

export {
  nestPanelsTrueShape,
  lCutFootprint,
  polygonAreaMm2,
  optimizePanelOrientation,
  optimizeContourOrientation,
  optimizeRectOrientation,
  optimizeLCutOrientation,
  inferLCutFromRow,
  enrichTrueShapeRows,
  TRUESHAPE_ALGORITHM_ID,
  type NestFootprint,
  type TrueShapeCutlistRow,
} from './trueShapeNesting.js';

export {
  buildTrueShapeBoardCutHints,
  findCommonLineSegments,
  suggestCutTabs,
  type CommonLineSegment,
  type CutTabHint,
  type TrueShapeBoardCutHints,
  type TrueShapeCutHintOptions,
} from './trueShapeCutHints.js';

export {
  nestPanelsGuillotine,
  validateGuillotineLayout,
  buildGuillotineLayoutFromPlacements,
  GUILLOTINE_ALGORITHM_ID,
  GUILLOTINE_STRIP_ALGORITHM_ID,
  type GuillotineMachine,
  type GuillotineCut,
  type GuillotineBoardLayout,
  type GuillotineNestingResult,
  type GuillotineNestOptions,
} from './guillotineNesting.js';

export {
  boardPatternKey,
  buildStackingMeta,
  countSawOperations,
  groupStackedBoards,
  normalizeStackHeight,
  stackCountAt,
  stackCountForBoard,
  type StackedBoardGroup,
  type StackingMeta,
} from './stackedBoards.js';

export {
  applyDestackOrder,
  moduleKeyFromPanel,
  orderBoardsForDestack,
  peakOpenStacks,
} from './destackOrder.js';

export {
  leftoverCount,
  pickBeamSearchCandidate,
  wastePct,
} from './guillotineBeamSearch.js';

export {
  DEFAULT_NEST_COST_RATES,
  pickCostKind,
  remnantCount,
  scoreNestCost,
  type CostPickKind,
  type NestCostRates,
  type NestCostScore,
} from './nestCostScore.js';

export {
  MAXRECTS_GUILLOTINE_ALGORITHM_ID,
  packCutlistRowsMaxRects,
  type MaxRectsNestRuntimeOptions,
} from './maxRectsNestBridge.js';

export {
  encodeOptimizerRowInfo,
  decodeOptimizerRowInfo,
  type OptimizerRowMeta,
} from './optimizerRowMeta.js';

export {
  buildLabelQrPayloadV1,
  buildOffcutQrPayloadV1,
  parseLabelQrInput,
  isOffcutQrPayload,
  type LabelQrPayloadV1,
  type OffcutQrPayloadV1,
  type BuildLabelQrPayloadInput,
  type BuildOffcutQrPayloadInput,
  type ParsedLabelQrInput,
} from './labelPayload.js';

export {
  mergeOffcutBoards,
  offcutRecordToBoardSpec,
  computeRemnantsFromPlacements,
  remnantsToOffcutCandidates,
  remainingRowsAfterPlaced,
  isAvailableOffcutStatus,
  claimOffcut,
  filterOffcutCandidates,
  shouldKeepOffcutCandidate,
  DEFAULT_OFFCUT_MIN_WIDTH_MM,
  DEFAULT_OFFCUT_MIN_LENGTH_MM,
  type OffcutBoardSpec,
  type OffcutInventoryRecord,
  type OffcutCandidateInput,
  type OffcutAutoDiscardRules,
} from './offcutLibrary.js';

export {
  detectBookMatchPairs,
  buildBookMatchStackMeta,
  type BookMatchPair,
  type BookMatchStackMeta,
} from './bookMatchStacking.js';

export {
  buildNestedSheetDxf,
  nestedSheetDxfFilename,
  type NestedSheetBoard,
  type NestedSheetPlacement,
} from './nestedSheetExport.js';

export {
  buildNestedSheetGcode,
  nestedSheetGcodeFilename,
  DEFAULT_GCODE_NEST_PROFILE,
  type GcodeNestProfile,
  type GcodeToolSpec,
} from './gcodeNestExport.js';

export { buildPanelBan, banFilename, type BanExportOptions } from './banExport.js';
export { buildPanelTcn } from './tcnExport.js';
export { buildPanelXxl, type XxlExportOptions } from './xxlExport.js';

export {
  buildZipBytes,
  type ZipEntry,
} from './zipStore.js';


export {
  buildPanelDxf,
  buildPanelCix,
  buildPanelMpr,
  buildPanelMprWoodTech,
  buildMachiningPanelFile,
  bundleMachiningZipEntries,
  sanitizeMachiningFileName,
  transformPanelForProfile,
  DEFAULT_MACHINING_EXPORT_PROFILE,
  type MachineFormat,
  type MachiningExportPanel,
  type MachiningExportProfile,
  type MachiningExportOp,
} from './machiningFileExport.js';

export {
  parseCadImport,
  parseDxfPanelOutlines,
  cadRowsToBulkPanels,
  type CadImportSource,
  type CadImportPanelRow,
  type CadImportResult,
  type CadImportOptions,
} from './cadImport.js';

export {
  buildPtxDocument,
  type PtxExportInput,
  type PtxExportOptions,
  type PtxLayoutBoard,
  type PtxPartReq,
  type PtxPlacedPart,
} from './ptxExport.js';

export {
  parsePtxDocument,
  splitPtxLine,
  ptxImportToExportInput,
  type ParsedPtxDocument,
} from './ptxImport.js';

export {
  buildMesQueueCsv,
  buildMesQueueJson,
  buildMesQueueRows,
  type MesQueueBoard,
  type MesQueueExportInput,
  type MesQueuePartRef,
  type MesQueueRow,
  type MesQueueStatus,
} from './mesQueueExport.js';

export {
  buildEdgebandQueuePayload,
  buildEdgebandQueueRows,
  isValidEdgebandQueueStatus,
  summarizeEdgebandQueueRows,
  type EdgebandQueuePayload,
  type EdgebandQueueRow,
  type EdgebandQueueStatus,
} from './edgebandQueueExport.js';

export {
  buildHomagSawDocument,
  buildBiesseCpoutDocument,
  buildBiesseNc500Document,
  buildBiesseSelcoOsiDocument,
  type HomagSawExportOptions,
  type SawProgramBoard,
  type SawProgramExportInput,
  type SawProgramPartRef,
} from './sawProgramExport.js';

export {
  moduleDefinitionFromParametric,
  evaluateAssembly,
  assemblyToCutlistRows,
  assemblyToMachining,
  bindParametricMachining,
} from './assembly/evaluate.js';

export {
  planLeafRows,
  SLIDING_TRACK_ZONE_MM,
  slidingTrackZoneMm,
  slidingDepthBudget,
  ovenShelfCenters,
  ovenShelfDepth,
  plumbingShelfDepth,
  sinkDoorCount,
  sinkRailHeight,
  pulloutCount,
  ovenOpeningHeight,
  SINK_RAIL_MM,
  SINK_PLUMBING_SETBACK_MM,
  SINK_SHELF_CENTER_MM,
  OVEN_OPENING_MM,
  PULLOUT_MIN_FRONT_MM,
} from './assembly/bayContent.js';

export { computeLayoutRequirements, type LayoutRequirementBoard, type LayoutRequirements } from './assembly/layoutRequirements.js';

export type {
  Assembly,
  AssemblyJoint,
  AssemblyMachiningPanel,
  AssemblyPart,
  AssemblyRow,
  ModuleDefinition,
  ParametricInput,
  Vec3,
} from './assembly/types.js';

export { sawLayoutError } from './guillotineCutPlan.js';
export { knownEdgeTapeGaugeMm, parseEdgeTape, type EdgeTape } from './edgeTape.js';

export {rowToPgmx,rowToGcode,rowToFelderNc,buildMachineCamCsv,type CncFormatOpts} from './panelCamFormats.js';
