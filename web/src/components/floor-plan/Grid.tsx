import { memo } from 'react';
import { Shape } from 'react-konva';
import type Konva from 'konva';
import type { CameraState } from './hooks';

interface GridProps {
  camera: CameraState;
  width: number;
  height: number;
  majorMm?: number;
  minorMm?: number;
}

/**
 * Renders the entire grid as a single Konva.Shape using a sceneFunc, drawn in
 * WORLD coordinates so the Stage's scale/translation positions it correctly.
 * The shape disables auto-rescaling lines so 1px grid lines stay 1px on
 * screen regardless of zoom.
 */
function GridImpl({ camera, width, height, majorMm = 1000, minorMm = 100 }: GridProps) {
  return (
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      strokeScaleEnabled={false}
      sceneFunc={(ctx: Konva.Context) => {
        const c = camera;
        // World-space window currently visible in the viewport
        const startX = -c.offsetX / c.scale;
        const startY = -c.offsetY / c.scale;
        const endX = startX + width / c.scale;
        const endY = startY + height / c.scale;

        const drawLines = (step: number, color: string, lineWidth: number) => {
          ctx.beginPath();
          ctx.strokeStyle = color;
          ctx.lineWidth = lineWidth / c.scale; // keep on-screen pixel width constant
          const fx = Math.floor(startX / step) * step;
          for (let x = fx; x <= endX; x += step) {
            ctx.moveTo(x, startY);
            ctx.lineTo(x, endY);
          }
          const fy = Math.floor(startY / step) * step;
          for (let y = fy; y <= endY; y += step) {
            ctx.moveTo(startX, y);
            ctx.lineTo(endX, y);
          }
          ctx.stroke();
        };

        if (c.scale > 0.15) drawLines(minorMm, '#eef2f7', 1);
        drawLines(majorMm, '#dbe3ee', 1);
      }}
    />
  );
}

export const Grid = memo(GridImpl);
