import { useCallback, useMemo, useRef, useState } from 'react';
import type { Point2D } from '@lamna/types';

export interface CameraState {
  scale: number;
  offsetX: number;
  offsetY: number;
}

const SNAP_MM = 50;
const MIN_SCALE = 0.05;
const MAX_SCALE = 5;

/**
 * Camera state for the floor-plan canvas. The returned API object is **stable**
 * across renders unless camera state actually changes - so memoised consumers
 * (the grid, snapping helpers) do not regenerate every frame.
 */
export function useFloorPlanCamera(initial?: Partial<CameraState>) {
  const [camera, setCamera] = useState<CameraState>({
    scale: initial?.scale ?? 0.2,
    offsetX: initial?.offsetX ?? 100,
    offsetY: initial?.offsetY ?? 100,
  });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const screenToWorld = useCallback((p: Point2D): Point2D => {
    const c = cameraRef.current;
    return { x: (p.x - c.offsetX) / c.scale, y: (p.y - c.offsetY) / c.scale };
  }, []);
  const worldToScreen = useCallback((p: Point2D): Point2D => {
    const c = cameraRef.current;
    return { x: p.x * c.scale + c.offsetX, y: p.y * c.scale + c.offsetY };
  }, []);
  const snap = useCallback((p: Point2D, snapMm = SNAP_MM): Point2D => {
    return {
      x: Math.round(p.x / snapMm) * snapMm,
      y: Math.round(p.y / snapMm) * snapMm,
    };
  }, []);
  const zoomAt = useCallback((screen: Point2D, factor: number) => {
    setCamera((c) => {
      const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, c.scale * factor));
      const k = newScale / c.scale;
      return {
        scale: newScale,
        offsetX: screen.x - (screen.x - c.offsetX) * k,
        offsetY: screen.y - (screen.y - c.offsetY) * k,
      };
    });
  }, []);
  const pan = useCallback((dx: number, dy: number) => {
    setCamera((c) => ({ ...c, offsetX: c.offsetX + dx, offsetY: c.offsetY + dy }));
  }, []);
  const reset = useCallback(() => {
    setCamera({ scale: 0.2, offsetX: 100, offsetY: 100 });
  }, []);

  const setCameraState = useCallback((next: CameraState) => {
    setCamera(next);
  }, []);

  return useMemo(
    () => ({ camera, screenToWorld, worldToScreen, snap, zoomAt, pan, reset, setCameraState }),
    [camera, screenToWorld, worldToScreen, snap, zoomAt, pan, reset, setCameraState]
  );
}
