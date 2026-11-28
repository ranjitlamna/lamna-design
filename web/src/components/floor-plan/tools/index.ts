import type { Tool } from '../../../stores/workspace.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import type { ToolHandler } from './types';
import { wallTool, resetWallTool } from './WallTool';
import { arcWallTool, resetArcWallTool } from './ArcWallTool';
import { doorTool } from './DoorTool';
import { windowTool } from './WindowTool';
import { measureTool, resetMeasureTool } from './MeasureTool';
import { tileTool, resetTileTool } from './TileTool';
import { sketcherTool, resetSketcherTool } from './SketcherTool';
import { columnTool } from './ColumnTool';
import { beamTool, resetBeamTool } from './BeamTool';
import { sweepTool, resetSweepTool } from './SweepTool';
import { furnishTool, resetFurnishTool } from './FurnishTool';
import { sectionTool, resetSectionTool } from './SectionTool';
import { angularTool, resetAngularTool } from './AngularTool';
import { fillerTool } from './FillerTool';
import { worktopTool } from './WorktopTool';
import { commentTool } from './CommentTool';
import { moveTool, resetMoveTool } from './MoveTool';
import { rotateTool, resetRotateTool } from './RotateTool';
import { scaleTool, resetScaleTool } from './ScaleTool';
import {
  draftLineTool,
  draftPolylineTool,
  draftSplineTool,
  filletTool,
  hatchTool,
  offsetTool,
  resetDraftLineTool,
  resetDraftPolylineTool,
  resetDraftSplineTool,
  resetFilletTool,
  resetHatchTool,
  resetOffsetTool,
  resetTrimTool,
  resetExtendTool,
  resetDraftArcTool,
  resetLeaderTool,
  resetAreaTagTool,
  trimTool,
  extendTool,
  draftArcTool,
  leaderTool,
  areaTagTool,
} from './DraftTools';

export const TOOL_HANDLERS: Partial<Record<Tool, ToolHandler>> = {
  move: moveTool,
  rotate: rotateTool,
  scale: scaleTool,
  wall: wallTool,
  'arc-wall': arcWallTool,
  door: doorTool,
  window: windowTool,
  measure: measureTool,
  // Toolbar "Dimension" shares the two-click linear dimension handler.
  dimension: measureTool,
  tile: tileTool,
  sketcher: sketcherTool,
  column: columnTool,
  beam: beamTool,
  sweep: sweepTool,
  furnish: furnishTool,
  section: sectionTool,
  angular: angularTool,
  filler: fillerTool,
  worktop: worktopTool,
  comment: commentTool,
  'draft-line': draftLineTool,
  'draft-polyline': draftPolylineTool,
  'draft-spline': draftSplineTool,
  hatch: hatchTool,
  offset: offsetTool,
  fillet: filletTool,
  trim: trimTool,
  extend: extendTool,
  'draft-arc': draftArcTool,
  leader: leaderTool,
  'area-tag': areaTagTool,
};

/** Reset whichever in-flight state any tool is keeping. Call on Esc / tool switch. */
export function resetAllTools(options: { keepPendingFurnish?: boolean } = {}) {
  useWorkspaceStore.getState().clearSketch3d();
  useWorkspaceStore.getState().setHud({ snap: null, length: null, angle: null, snapBadge: null });
  resetWallTool();
  resetArcWallTool();
  resetMeasureTool();
  resetTileTool();
  resetSketcherTool();
  resetBeamTool();
  resetSweepTool();
  if (!options.keepPendingFurnish) resetFurnishTool();
  resetSectionTool();
  resetAngularTool();
  resetDraftLineTool();
  resetDraftPolylineTool();
  resetDraftSplineTool();
  resetHatchTool();
  resetOffsetTool();
  resetFilletTool();
  resetTrimTool();
  resetExtendTool();
  resetDraftArcTool();
  resetLeaderTool();
  resetAreaTagTool();
  resetMoveTool();
  resetRotateTool();
  resetScaleTool();
}

export type { ToolHandler } from './types';
