import { useMemo } from 'react';
import { Arc, Arrow, Circle, Group, Line, Rect, Wedge } from 'react-konva';
import { PlanText as Text } from './PlanText';
import { architecturalHeadOutput, architecturalLightGeometry, architecturalLightTarget, leaderNoteLayout, angularDimensionGeometry, arcGeometry, computeStair, isArcWall } from '@lamna/parametric';
import type {
  AngularDimension,
  AreaTag,
  LeaderNote,
  LightFixture,
  SectionPlane,
  Stair,
  Wall,
} from '@lamna/types';
import { qaPlanNodeName } from '../../qa/planNodeName';

/**
 * Plan-canvas shapes for the design-capability primitives that landed in the
 * 2026-04-24 pass. Each component is presentation-only (no input handling
 * beyond `onSelect`) and is mounted on its own listening layer in
 * `FloorPlan` so the existing tool overlays continue to work unchanged.
 */

// ---------------------------------------------------------------------------
// Arc walls
// ---------------------------------------------------------------------------

/**
 * Renders an arc wall as a Konva.Arc whose centre/radius/sweep come from the
 * parametric helper. Falls back to a straight `Line` when the wall has no
 * arc data (so callers can swap this in unconditionally).
 */
export function ArcWallShape({
  wall,
  selectable,
  isSelected,
  onSelect,
}: {
  wall: Wall;
  selectable: boolean;
  isSelected: boolean;
  onSelect: (shiftKey: boolean) => void;
}) {
  const baseWidth = Math.max(50, wall.thickness);
  const stroke = isSelected ? '#2563eb' : '#1f2937';
  if (!isArcWall(wall)) return null;
  const g = arcGeometry(wall);
  if (!g) return null;
  let sweepDeg = ((g.endAngle - g.startAngle) * 180) / Math.PI;
  // Konva.Arc sweeps from `rotation` by `angle` clockwise in screen space;
  // normalise to a positive sweep <= 360 so the shape always renders.
  if (g.ccw && sweepDeg < 0) sweepDeg += 360;
  if (!g.ccw && sweepDeg > 0) sweepDeg -= 360;
  return (
    <Arc
      name={qaPlanNodeName('wall', wall.id)}
      x={g.centre.x}
      y={g.centre.y}
      innerRadius={g.radius - baseWidth / 2}
      outerRadius={g.radius + baseWidth / 2}
      angle={Math.abs(sweepDeg)}
      rotation={(g.startAngle * 180) / Math.PI + (sweepDeg < 0 ? sweepDeg : 0)}
      fill={stroke}
      listening={selectable}
      onClick={(e) => {
        if (!selectable) return;
        e.cancelBubble = true;
        onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        if (!selectable) return;
        e.cancelBubble = true;
        onSelect(false);
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Stairs
// ---------------------------------------------------------------------------

export function StairShape({
  stair,
  onSelect,
  onDrag,
  isSelected,
}: {
  stair: Stair;
  onSelect?: (shiftKey?: boolean) => void;
  onDrag?: (patch: Partial<Stair>) => void;
  isSelected?: boolean;
}) {
  const g = useMemo(() => computeStair(stair), [stair]);
  return (
    <Group
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect?.(e.evt.shiftKey);
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect?.(false);
      }}
      draggable={!!onDrag}
      onDragEnd={(e) => {
        if (!onDrag) return;
        const dx = e.target.x();
        const dy = e.target.y();
        e.target.position({ x: 0, y: 0 });
        onDrag({ position: { x: stair.position.x + dx, y: stair.position.y + dy } });
      }}
    >
      {/* Stair envelope */}
      <Line
        points={polyPoints(g.envelope)}
        closed
        fill="rgba(245, 158, 11, 0.12)"
        stroke={isSelected ? '#2563eb' : '#a16207'}
        strokeWidth={isSelected ? 36 : 20}
      />
      {/* Treads — alternating fill so the steps read at any zoom */}
      {g.treads.map((t, i) => (
        <Line
          key={`${stair.id}-${i}`}
          points={polyPoints(t.polygon)}
          closed
          fill={i % 2 === 0 ? 'rgba(217, 119, 6, 0.18)' : 'rgba(217, 119, 6, 0.08)'}
          stroke="#a16207"
          strokeWidth={8}
        />
      ))}
      {/* "UP" arrow + step count label */}
      {g.envelope[0] && (
        <Text
          x={g.envelope[0].x + 80}
          y={g.envelope[0].y + 80}
          text={`UP · ${stair.steps} steps`}
          fontSize={120}
          fill="#92400e"
          listening={false}
        />
      )}
    </Group>
  );
}

// ---------------------------------------------------------------------------
// Section planes
// ---------------------------------------------------------------------------

export function SectionPlaneShape({
  plane,
  onSelect,
  onDrag,
}: {
  plane: SectionPlane;
  onSelect?: () => void;
  onDrag?: (patch: Partial<SectionPlane>) => void;
}) {
  const dx = plane.end.x - plane.start.x;
  const dy = plane.end.y - plane.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const sign = plane.viewDirection === 'left' ? -1 : 1;
  // Outward normal arrow (200mm long) marking the camera side
  const nx = (dy / len) * sign;
  const ny = (-dx / len) * sign;
  const midX = (plane.start.x + plane.end.x) / 2;
  const midY = (plane.start.y + plane.end.y) / 2;
  const arrowEnd = { x: midX + nx * 600, y: midY + ny * 600 };
  return (
    <Group onClick={onSelect} onTap={onSelect}>
      {/* Cut line — bold dashed cyan; drags translate both endpoints */}
      <Line
        points={[plane.start.x, plane.start.y, plane.end.x, plane.end.y]}
        stroke="#0891b2"
        strokeWidth={18}
        dash={[120, 60, 30, 60]}
        lineCap="round"
        draggable={!!onDrag}
        onDragEnd={(e) => {
          if (!onDrag) return;
          const dx = e.target.x();
          const dy = e.target.y();
          e.target.position({ x: 0, y: 0 });
          onDrag({
            start: { x: plane.start.x + dx, y: plane.start.y + dy },
            end: { x: plane.end.x + dx, y: plane.end.y + dy },
          });
        }}
      />
      {/* Endpoint handles — drag a single end of the cut */}
      <Circle
        x={plane.start.x}
        y={plane.start.y}
        radius={70}
        fill="#0891b2"
        stroke="#ffffff"
        strokeWidth={10}
        draggable={!!onDrag}
        onDragMove={(e) => {
          if (!onDrag) return;
          onDrag({ start: { x: e.target.x(), y: e.target.y() } });
        }}
      />
      <Circle
        x={plane.end.x}
        y={plane.end.y}
        radius={70}
        fill="#0891b2"
        stroke="#ffffff"
        strokeWidth={10}
        draggable={!!onDrag}
        onDragMove={(e) => {
          if (!onDrag) return;
          onDrag({ end: { x: e.target.x(), y: e.target.y() } });
        }}
      />
      {/* View-direction arrow */}
      <Line
        points={[midX, midY, arrowEnd.x, arrowEnd.y]}
        stroke="#0891b2"
        strokeWidth={12}
      />
      <Circle x={arrowEnd.x} y={arrowEnd.y} radius={40} fill="#0891b2" />
      {plane.label && (
        <Text
          x={midX + nx * 700}
          y={midY + ny * 700}
          text={plane.label}
          fontSize={120}
          fill="#0e7490"
          listening={false}
        />
      )}
    </Group>
  );
}

// ---------------------------------------------------------------------------
// Angular dimensions
// ---------------------------------------------------------------------------

export function AngularDimShape({
  dim,
  onSelect,
  onDrag,
}: {
  dim: AngularDimension;
  onSelect?: () => void;
  onDrag?: (patch: Partial<AngularDimension>) => void;
}) {
  const { arc, sweep, labelPoint, text, defined } = angularDimensionGeometry(dim);
  return (
    <Group onClick={onSelect} onTap={onSelect}>
      <Line points={[dim.vertex.x, dim.vertex.y, dim.from.x, dim.from.y]} stroke="#475569" strokeWidth={6} />
      <Line points={[dim.vertex.x, dim.vertex.y, dim.to.x, dim.to.y]} stroke="#475569" strokeWidth={6} />
      <Wedge
        x={dim.vertex.x}
        y={dim.vertex.y}
        visible={defined}
        radius={arc.radius}
        angle={sweep}
        rotation={arc.startAngle}
        fill="rgba(71, 85, 105, 0.14)"
        stroke="#475569"
        strokeWidth={6}
      />
      <Text visible={defined} x={labelPoint.x} y={labelPoint.y} text={text} fontSize={120} fill="#1e293b" listening={false} />
      {/* Three handles: vertex / from / to. The vertex drag translates the
          entire dimension (preserving the leg vectors) so users get the
          intuitive "move the angle" behaviour. */}
      <Circle
        x={dim.vertex.x}
        y={dim.vertex.y}
        radius={70}
        fill="#475569"
        stroke="#ffffff"
        strokeWidth={10}
        draggable={!!onDrag}
        onDragMove={(e) => {
          if (!onDrag) return;
          const dx = e.target.x() - dim.vertex.x;
          const dy = e.target.y() - dim.vertex.y;
          onDrag({
            vertex: { x: e.target.x(), y: e.target.y() },
            from: { x: dim.from.x + dx, y: dim.from.y + dy },
            to: { x: dim.to.x + dx, y: dim.to.y + dy },
          });
        }}
      />
      <Circle
        x={dim.from.x}
        y={dim.from.y}
        radius={60}
        fill="#94a3b8"
        stroke="#ffffff"
        strokeWidth={8}
        draggable={!!onDrag}
        onDragMove={(e) => {
          if (!onDrag) return;
          onDrag({ from: { x: e.target.x(), y: e.target.y() } });
        }}
      />
      <Circle
        x={dim.to.x}
        y={dim.to.y}
        radius={60}
        fill="#94a3b8"
        stroke="#ffffff"
        strokeWidth={8}
        draggable={!!onDrag}
        onDragMove={(e) => {
          if (!onDrag) return;
          onDrag({ to: { x: e.target.x(), y: e.target.y() } });
        }}
      />
    </Group>
  );
}

// ---------------------------------------------------------------------------
// Area tags
// ---------------------------------------------------------------------------

export function AreaTagShape({
  tag,
  fallbackPolygon,
  onSelect,
  onDrag,
}: {
  tag: AreaTag;
  fallbackPolygon: { x: number; y: number }[];
  onSelect?: () => void;
  onDrag?: (patch: Partial<AreaTag>) => void;
}) {
  // TODO: render true hatch / pattern fill (concrete, sand, cross-hatch) once
  // the hatch primitive lands — current outline is a translucent solid only.
  const polygon = tag.polygon ?? fallbackPolygon;
  const area = polygonAreaSqm(polygon);
  const label = `${tag.name ? `${tag.name}\n` : ''}${area.toFixed(2)} m²`;
  /** Outline in local coordinates (group origin = label anchor). */
  const outlinePts: number[] = [];
  if (polygon.length >= 3) {
    for (const p of polygon) {
      outlinePts.push(p.x - tag.position.x, p.y - tag.position.y);
    }
  }
  return (
    <Group
      x={tag.position.x}
      y={tag.position.y}
      onClick={onSelect}
      onTap={onSelect}
      draggable={!!onDrag}
      onDragEnd={(e) => {
        if (!onDrag) return;
        onDrag({ position: { x: e.target.x(), y: e.target.y() } });
      }}
    >
      {outlinePts.length >= 6 && (
        <Line
          points={outlinePts}
          closed
          fill="rgba(14, 165, 233, 0.12)"
          stroke="#38bdf8"
          strokeWidth={12}
          listening={false}
        />
      )}
      <Rect
        x={-280}
        y={-100}
        width={560}
        height={200}
        cornerRadius={40}
        fill="rgba(15, 23, 42, 0.78)"
        stroke="#94a3b8"
        strokeWidth={6}
      />
      <Text
        x={-260}
        y={-70}
        width={520}
        align="center"
        text={label}
        fontSize={110}
        lineHeight={1.15}
        fill="#f8fafc"
        listening={false}
      />
    </Group>
  );
}

// ---------------------------------------------------------------------------
// Leader notes
// ---------------------------------------------------------------------------

export function LeaderNoteShape({
  note,
  onSelect,
  onDrag,
}: {
  note: LeaderNote;
  onSelect?: () => void;
  onDrag?: (patch: Partial<LeaderNote>) => void;
}) {
  const { left, right, box, lines } = leaderNoteLayout(note);
  return (
    <Group onClick={onSelect} onTap={onSelect}>
      <Line
        points={[note.anchor.x, note.anchor.y, note.textPos.x, note.textPos.y]}
        stroke="#1e293b"
        strokeWidth={8}
      />
      <Line
        points={[
          note.anchor.x,
          note.anchor.y,
          left.x, left.y, right.x, right.y,
        ]}
        closed
        fill="#1e293b"
      />
      <Rect
        {...box}
        cornerRadius={20}
        fill="rgba(254, 252, 232, 0.95)"
        stroke="#1e293b"
        strokeWidth={6}
      />
      <Text
        x={note.textPos.x}
        y={note.textPos.y - 60}
        text={lines.join('\n')}
        lineHeight={1.2}
        fontSize={110}
        fill="#1e293b"
        listening={false}
      />
      {/* Drag handles: anchor (arrow tip) and text-position (callout box) */}
      <Circle
        x={note.anchor.x}
        y={note.anchor.y}
        radius={70}
        fill="#1e293b"
        opacity={0.001}
        draggable={!!onDrag}
        onDragMove={(e) => {
          if (!onDrag) return;
          onDrag({ anchor: { x: e.target.x(), y: e.target.y() } });
        }}
      />
      <Circle
        x={note.textPos.x}
        y={note.textPos.y}
        radius={90}
        fill="#1e293b"
        opacity={0.001}
        draggable={!!onDrag}
        onDragMove={(e) => {
          if (!onDrag) return;
          onDrag({ textPos: { x: e.target.x(), y: e.target.y() } });
        }}
      />
    </Group>
  );
}

// ---------------------------------------------------------------------------
// Light fixtures (plan view — symbol per kind)
// ---------------------------------------------------------------------------

export function LightFixtureShape({
  fixture,
  onSelect,
  onDrag,
}: {
  fixture: LightFixture;
  onSelect?: () => void;
  onDrag?: (patch: Partial<LightFixture>) => void;
}) {
  const off = fixture.on === false;
  const fill = off ? 'rgba(148, 163, 184, 0.4)' : 'rgba(251, 191, 36, 0.85)';
  const stroke = off ? '#64748b' : '#b45309';
  const r = 120;
  const housing = architecturalLightGeometry(fixture);
  return (
    <Group
      x={fixture.x}
      y={fixture.y}
      onClick={onSelect}
      onTap={onSelect}
      draggable={!!onDrag}
      onDragEnd={(e) => {
        if (!onDrag) return;
        onDrag({ x: e.target.x(), y: e.target.y() });
      }}
    >
      {/* Beam cone for spot/wall-wash */}
      {(fixture.kind === 'spot' || fixture.kind === 'wall-wash' || fixture.kind === 'track') &&
        (housing?.points ?? [{ x: 0, y: 0 }]).map((point, head) => {
          const target = architecturalLightTarget(fixture, head);
          return target && <Line
            key={head}
            points={[point.x, point.y, target.x - fixture.x, target.y - fixture.y]}
            stroke="#fbbf24"
            strokeWidth={6}
            dash={[40, 24]}
            opacity={off ? 0.25 : 0.25 + 0.35 * architecturalHeadOutput(fixture, head)}
          />;
        })}
      {/* Strip / cove rendered as a thick line of length `length` */}
      {housing && (housing.area || housing.heads > 1) ? (
        <>
          <Group rotation={fixture.rotationDeg ?? 0}>
            <Rect x={-housing.width / 2} y={-Math.max(30, housing.depth / 2)}
              width={housing.width} height={Math.max(60, housing.depth)}
              fill={fill} stroke={stroke} strokeWidth={6} />
          </Group>
          {housing.profileFace && (fixture.profileDirection === 'side' || fixture.profileDirection === 'diagonal-down') && (
            <Arrow points={[0, 0, housing.profileFace.normal.x * 260, housing.profileFace.normal.y * 260]}
              stroke={stroke} fill={stroke} strokeWidth={8} pointerLength={44} pointerWidth={38} listening={false} />
          )}
          {housing.heads > 1 && housing.points.map(({ x, y }, index) => (
            <Circle key={index} x={x} y={y} radius={30}
              fill={architecturalHeadOutput(fixture, index) > 0 ? fill : '#94a3b8'} stroke={stroke} strokeWidth={8} />
          ))}
        </>
      ) : (fixture.kind === 'strip' || fixture.kind === 'cove') && fixture.length ? (
        <Rect
          x={-fixture.length / 2}
          y={-30}
          width={fixture.length}
          height={60}
          cornerRadius={20}
          fill={fill}
          stroke={stroke}
          strokeWidth={6}
        />
      ) : (
        <>
          <Circle radius={r} fill={fill} stroke={stroke} strokeWidth={10} />
          {/* Glyph hints per kind */}
          {fixture.kind === 'recessed' && <Circle radius={r * 0.55} fill="none" stroke={stroke} strokeWidth={8} />}
          {fixture.kind === 'pendant' && (
            <Line points={[0, -r * 1.5, 0, -r]} stroke={stroke} strokeWidth={8} />
          )}
          {fixture.kind === 'spot' && (
            <Line
              points={[-r * 0.6, -r * 0.6, r * 0.6, r * 0.6]}
              stroke={stroke}
              strokeWidth={10}
              lineCap="round"
            />
          )}
          {fixture.kind === 'wall-wash' && (
            <Line points={[-r, 0, r, 0]} stroke={stroke} strokeWidth={10} />
          )}
        </>
      )}
    </Group>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function polyPoints(poly: { x: number; y: number }[]): number[] {
  const out: number[] = [];
  for (const p of poly) {
    out.push(p.x, p.y);
  }
  return out;
}

function polygonAreaSqm(poly: { x: number; y: number }[]): number {
  if (poly.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2 / 1_000_000; // mm² → m²
}
