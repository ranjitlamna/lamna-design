import { Group, Rect } from 'react-konva';
import { PlanText as Text } from './PlanText';
import type { SnapKind } from '@lamna/parametric';
import { snapKindDisplay } from '../../lib/planSnaps';

/** Vertical offset from snap point — smaller = nearer cursor (rev 10 P1). */
export const PLAN_SNAP_CHIP_OFFSET_MM = 140;

/** BI-D4 — small chip at a world-space point (stage uses mm + camera scale). */
export function PlanSnapChip({
  x,
  y,
  kind,
  invScale,
}: {
  x: number;
  y: number;
  kind: SnapKind;
  /** `1 / camera.scale` so text stays ~constant px on screen. */
  invScale: number;
}) {
  if (kind === 'free') return null;
  const { glyph, label } = snapKindDisplay(kind);
  return (
    <Group x={x} y={y - PLAN_SNAP_CHIP_OFFSET_MM} scaleX={invScale} scaleY={invScale} listening={false}>
      <Rect
        x={-76}
        y={-15}
        width={152}
        height={30}
        cornerRadius={6}
        fill="rgba(15,23,42,0.9)"
        stroke="#38bdf8"
        strokeWidth={1.5}
      />
      <Text
        x={-68}
        y={-9}
        text={`${glyph} ${label}`}
        fontSize={11}
        fontStyle="bold"
        fill="#f8fafc"
        listening={false}
      />
    </Group>
  );
}
