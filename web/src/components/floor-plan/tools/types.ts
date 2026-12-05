import type { ReactNode } from 'react';
import type { DecorInstance, LightFixture } from '@lamna/types';
import type { SnapResult } from '@lamna/parametric';
import type { CameraState } from '../hooks';

/** World-space position in mm. */
export interface WorldPoint {
  x: number;
  y: number;
}

export interface ToolContext {
  /** Current room id (always defined when a tool fires). */
  roomId: string;
  placeDecor: (roomId: string, decor: DecorInstance) => void;
  placeLight: (roomId: string, light: LightFixture) => void;
  camera: CameraState;
  screenToWorld: (p: { x: number; y: number }) => WorldPoint;
  worldToScreen: (p: WorldPoint) => { x: number; y: number };
  /** Snap helper from useFloorPlanCamera (rounds to SNAP_MM grid). */
  snap: (p: WorldPoint) => WorldPoint;
  /** BI-D4 — full snap engine result (parametric) for HUD + on-canvas chip. */
  snapDetail: (p: WorldPoint, extra?: { from?: WorldPoint; gridMm?: number; angleLockDeg?: number }) => SnapResult;
  /** BI-D4 — index into {@link snapEnabledForMode} (workspace store). */
  planSnapModeIndex: number;
  /** Notify the workspace HUD with a transient measurement. */
  setHud: (h: {
    length?: number | null;
    angle?: number | null;
    snap?: string | null;
    snapBadge?: { x: number; y: number; kind: string } | null;
  }) => void;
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
