import type { ReactNode } from 'react';
import type { CameraState } from '../hooks';

/** World-space position in mm. */
export interface WorldPoint {
  x: number;
  y: number;
}

export interface ToolContext {
  /** Current room id (always defined when a tool fires). */
  roomId: string;
  camera: CameraState;
  screenToWorld: (p: { x: number; y: number }) => WorldPoint;
  worldToScreen: (p: WorldPoint) => { x: number; y: number };
  /** Snap helper from useFloorPlanCamera (rounds to SNAP_MM grid). */
  snap: (p: WorldPoint) => WorldPoint;
  /** Notify the workspace HUD with a transient measurement. */
  setHud: (h: { length?: number | null; angle?: number | null; snap?: string | null }) => void;
}

export interface ToolHandler {
  /** Optional pointer handlers - omit any you don't need. */
  onPointerDown?: (world: WorldPoint, ctx: ToolContext) => void;
  onPointerMove?: (world: WorldPoint, ctx: ToolContext) => void;
  onPointerUp?: (world: WorldPoint, ctx: ToolContext) => void;
  /** Optional Konva overlay to render on top of the design (within a Layer). */
  renderOverlay?: (ctx: ToolContext) => ReactNode;
  /** Cursor CSS to apply when this tool is active. */
  cursor?: string;
}
