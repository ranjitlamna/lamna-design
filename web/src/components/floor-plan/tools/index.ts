import type { Tool } from '../../../stores/workspace.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import type { ToolHandler } from './types';
import { wallTool, resetWallTool } from './WallTool';
import { doorTool } from './DoorTool';
import { windowTool } from './WindowTool';
import { measureTool, resetMeasureTool } from './MeasureTool';
import { tileTool, resetTileTool } from './TileTool';
import { sketcherTool, resetSketcherTool } from './SketcherTool';
import { columnTool } from './ColumnTool';
import { beamTool, resetBeamTool } from './BeamTool';
import { furnishTool, resetFurnishTool } from './FurnishTool';
import { sectionTool, resetSectionTool } from './SectionTool';
import { angularTool, resetAngularTool } from './AngularTool';
import { fillerTool } from './FillerTool';
import { worktopTool } from './WorktopTool';
import { commentTool } from './CommentTool';
import {
  draftLineTool,
  draftPolylineTool,
  filletTool,
  hatchTool,
  offsetTool,
  resetDraftLineTool,
  resetDraftPolylineTool,
  resetFilletTool,
  resetHatchTool,
  resetOffsetTool,
  resetTrimTool,
  trimTool,
} from './DraftTools';

export const TOOL_HANDLERS: Partial<Record<Tool, ToolHandler>> = {
  wall: wallTool,
  door: doorTool,
  window: windowTool,
  measure: measureTool,
  tile: tileTool,
  sketcher: sketcherTool,
  column: columnTool,
  beam: beamTool,
  furnish: furnishTool,
  section: sectionTool,
  angular: angularTool,
  filler: fillerTool,
  worktop: worktopTool,
  comment: commentTool,
  'draft-line': draftLineTool,
  'draft-polyline': draftPolylineTool,
  hatch: hatchTool,
  offset: offsetTool,
  fillet: filletTool,
  trim: trimTool,
};

/** Reset whichever in-flight state any tool is keeping. Call on Esc / tool switch. */
export function resetAllTools() {
  useWorkspaceStore.getState().clearSketch3d();
  useWorkspaceStore.getState().setHud({ snap: null, length: null, angle: null, snapBadge: null });
  resetWallTool();
  resetMeasureTool();
  resetTileTool();
  resetSketcherTool();
  resetBeamTool();
  resetFurnishTool();
  resetSectionTool();
  resetAngularTool();
  resetDraftLineTool();
  resetDraftPolylineTool();
  resetHatchTool();
  resetOffsetTool();
  resetFilletTool();
  resetTrimTool();
}

export type { ToolHandler } from './types';
