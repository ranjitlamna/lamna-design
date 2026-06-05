import type { ReactElement } from 'react';
import type { CatalogItem } from '@lamna/types';

/**
 * Pure-SVG isometric thumbnail for catalog browsing. Reads `category`,
 * `decorKind`, `defaultDrawers`, `defaultShelves` to draw a recognisable
 * picture of the item — drawer banks get stacked fascia bands, doored
 * cabinets show 1 or 2 leaves with handles, sofas / beds / fridges /
 * TVs / lamps each get their own glyph. Cheap (no GPU, no canvas) so
 * we can render hundreds of cards in the browser without jank.
 */

interface CatalogThumbProps {
  item: CatalogItem;
  size?: number;
  /** Hide the dimension label (used on tiny chips). */
  compact?: boolean;
}

const ISO_X = 0.866; // cos(30°)
const ISO_Y = 0.5;   // sin(30°)

function project(x: number, y: number, z: number): [number, number] {
  return [x * ISO_X - z * ISO_X, -y + x * ISO_Y + z * ISO_Y];
}

interface BoxColors {
  top: string;
  left: string;
  right: string;
  outline: string;
}

const WOOD: BoxColors = {
  top: '#f5e9d4',
  left: '#d8c3a0',
  right: '#b89968',
  outline: '#3f2d18',
};

const APPLIANCE: BoxColors = {
  top: '#e2e8f0',
  left: '#cbd5e1',
  right: '#94a3b8',
  outline: '#1e293b',
};

const DECOR: BoxColors = {
  top: '#fef9c3',
  left: '#facc15',
  right: '#a16207',
  outline: '#3f2d18',
};

function colorsFor(item: CatalogItem): BoxColors {
  if (item.decorKind === 'appliance') return APPLIANCE;
  if (item.category?.startsWith('appliance-')) return APPLIANCE;
  if (item.category?.startsWith('decor-')) return DECOR;
  return WOOD;
}

interface IsoBoxProps {
  /** Box dimensions in scene units (already scaled to fit the SVG). */
  w: number;
  h: number;
  d: number;
  /** Origin (front-bottom-left corner of the box). */
  ox?: number;
  oy?: number;
  oz?: number;
  colors?: BoxColors;
  outlineWidth?: number;
}

/** Draw three visible faces of an isometric box. */
function IsoBox({
  w, h, d, ox = 0, oy = 0, oz = 0, colors = WOOD, outlineWidth = 1.2,
}: IsoBoxProps) {
  const p = (x: number, y: number, z: number) =>
    project(ox + x, oy + y, oz + z).join(',');
  return (
    <g>
      <polygon
        points={`${p(0,h,0)} ${p(w,h,0)} ${p(w,h,d)} ${p(0,h,d)}`}
        fill={colors.top} stroke={colors.outline} strokeWidth={outlineWidth} strokeLinejoin="round"
      />
      <polygon
        points={`${p(0,0,0)} ${p(w,0,0)} ${p(w,h,0)} ${p(0,h,0)}`}
        fill={colors.left} stroke={colors.outline} strokeWidth={outlineWidth} strokeLinejoin="round"
      />
      <polygon
        points={`${p(w,0,0)} ${p(w,0,d)} ${p(w,h,d)} ${p(w,h,0)}`}
        fill={colors.right} stroke={colors.outline} strokeWidth={outlineWidth} strokeLinejoin="round"
      />
    </g>
  );
}

function fitScale(w: number, h: number, d: number, target: number): number {
  const isoW = (w + d) * ISO_X;
  const isoH = h + (w + d) * ISO_Y;
  return target / Math.max(isoW, isoH);
}

/** Draw drawer fascia bands on the +Z face of a box. */
function DrawerFronts({
  w, h, d, drawers, ox = 0, oy = 0, oz = 0, frontColor = '#fde68a',
}: {
  w: number; h: number; d: number; drawers: number;
  ox?: number; oy?: number; oz?: number; frontColor?: string;
}) {
  const bandH = h / drawers;
  const reveal = Math.max(bandH * 0.04, 0.4);
  const out: ReactElement[] = [];
  for (let i = 0; i < drawers; i++) {
    const y0 = i * bandH + reveal;
    const yh = bandH - reveal * 2;
    const p = (x: number, y: number, z: number) =>
      project(ox + x, oy + y, oz + z).join(',');
    out.push(
      <polygon
        key={`d-${i}`}
        points={`${p(reveal,y0,d)} ${p(w-reveal,y0,d)} ${p(w-reveal,y0+yh,d)} ${p(reveal,y0+yh,d)}`}
        fill={frontColor}
        stroke="#3f2d18"
        strokeWidth={0.7}
        strokeLinejoin="round"
      />
    );
    // Drawer pull (centred bar).
    const px1 = w * 0.30;
    const px2 = w * 0.70;
    const py = y0 + yh - bandH * 0.18;
    out.push(
      <line
        key={`p-${i}`}
        x1={project(ox + px1, oy + py, oz + d).join(',').split(',')[0]}
        y1={project(ox + px1, oy + py, oz + d).join(',').split(',')[1]}
        x2={project(ox + px2, oy + py, oz + d).join(',').split(',')[0]}
        y2={project(ox + px2, oy + py, oz + d).join(',').split(',')[1]}
        stroke="#1f2937"
        strokeWidth={1.4}
        strokeLinecap="round"
      />
    );
  }
  return <>{out}</>;
}

/** Draw 1 or 2 door leaves on the +Z face. */
function DoorFronts({
  w, h, d, leaves, ox = 0, oy = 0, oz = 0, frontColor = '#fde68a',
}: {
  w: number; h: number; d: number; leaves: 1 | 2;
  ox?: number; oy?: number; oz?: number; frontColor?: string;
}) {
  const reveal = 0.5;
  const leafW = (w - reveal * (leaves + 1)) / leaves;
  const out: ReactElement[] = [];
  const p = (x: number, y: number, z: number) =>
    project(ox + x, oy + y, oz + z).join(',');
  for (let i = 0; i < leaves; i++) {
    const x0 = reveal + i * (leafW + reveal);
    out.push(
      <polygon
        key={`l-${i}`}
        points={`${p(x0,reveal,d)} ${p(x0+leafW,reveal,d)} ${p(x0+leafW,h-reveal,d)} ${p(x0,h-reveal,d)}`}
        fill={frontColor}
        stroke="#3f2d18"
        strokeWidth={0.7}
        strokeLinejoin="round"
      />
    );
    // Pull on the swing edge (opposite hinge).
    const handleX = leaves === 1
      ? x0 + leafW - 0.4
      : i === 0 ? x0 + leafW - 0.3 : x0 + 0.3;
    const handleYa = h * 0.45;
    const handleYb = h * 0.55;
    const a = project(ox + handleX, oy + handleYa, oz + d);
    const b = project(ox + handleX, oy + handleYb, oz + d);
    out.push(
      <line
        key={`h-${i}`}
        x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}
        stroke="#1f2937" strokeWidth={1.4} strokeLinecap="round"
      />
    );
  }
  return <>{out}</>;
}

/** Open shelf lines on the +Z face. */
function OpenShelves({
  w, h, d, shelves, ox = 0, oy = 0, oz = 0,
}: {
  w: number; h: number; d: number; shelves: number;
  ox?: number; oy?: number; oz?: number;
}) {
  const out: ReactElement[] = [];
  const p = (x: number, y: number, z: number) =>
    project(ox + x, oy + y, oz + z);
  // Background recess.
  out.push(
    <polygon
      key="bg"
      points={`${p(0.4, 0.4, d).join(',')} ${p(w-0.4, 0.4, d).join(',')} ${p(w-0.4, h-0.4, d).join(',')} ${p(0.4, h-0.4, d).join(',')}`}
      fill="#1e293b"
    />
  );
  for (let i = 1; i <= shelves; i++) {
    const y = (h * i) / (shelves + 1);
    const a = p(0.4, y, d);
    const b = p(w - 0.4, y, d);
    out.push(
      <line
        key={`s-${i}`}
        x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}
        stroke="#94a3b8" strokeWidth={1.0}
      />
    );
  }
  return <>{out}</>;
}

/** Cabinet thumbnail — picks drawer / door / open / mixed face per item. */
function CabinetThumb({ item, scale }: { item: CatalogItem; scale: number }) {
  const w = item.defaultWidth / 1000 * scale;
  const h = item.defaultHeight / 1000 * scale;
  const d = item.defaultDepth / 1000 * scale;
  const colors = colorsFor(item);
  const drawers = item.defaultDrawers ?? 0;
  const shelves = item.defaultShelves ?? 0;
  const isOpen = item.type === 'open';
  return (
    <g>
      <IsoBox w={w} h={h} d={d} colors={colors} />
      {isOpen ? (
        <OpenShelves w={w} h={h} d={d} shelves={Math.max(shelves, 1)} />
      ) : drawers > 0 && shelves > 0 ? (
        <>
          <DrawerFronts w={w} h={h * 0.25} d={d} drawers={drawers} oy={h * 0.75} />
          <DoorFronts w={w} h={h * 0.75} d={d} leaves={w > 0.8 * scale ? 2 : 1} />
        </>
      ) : drawers > 0 ? (
        <DrawerFronts w={w} h={h} d={d} drawers={drawers} />
      ) : (
        <DoorFronts w={w} h={h} d={d} leaves={w > 0.8 * scale ? 2 : 1} />
      )}
    </g>
  );
}

/** Decor / appliance / lighting glyphs — picks per `decorKind` + category. */
function DecorThumb({ item, scale }: { item: CatalogItem; scale: number }) {
  const w = item.defaultWidth / 1000 * scale;
  const h = item.defaultHeight / 1000 * scale;
  const d = item.defaultDepth / 1000 * scale;
  const cat = item.category ?? '';
  const kind = item.decorKind;

  // TVs — flat panel + thin stand.
  if (cat === 'appliance-elec' && /TV/i.test(item.name)) {
    return (
      <g>
        <IsoBox w={w} h={h * 0.05} d={d * 1.4} oy={0} colors={APPLIANCE} />
        <IsoBox w={w * 0.1} h={h * 0.05} d={d * 0.4} ox={w * 0.45} oy={h * 0.05} oz={d * 0.5} colors={APPLIANCE} />
        <IsoBox w={w} h={h - h * 0.1} d={d} oy={h * 0.1} colors={{ ...APPLIANCE, top: '#0f172a', left: '#0f172a', right: '#0b1220' }} />
      </g>
    );
  }
  // Fridges — tall, vertical seam.
  if (cat === 'appliance-cooling') {
    const seamY = h * 0.35;
    const p = (x: number, y: number, z: number) => project(x, y, z).join(',');
    return (
      <g>
        <IsoBox w={w} h={h} d={d} colors={APPLIANCE} />
        <line
          x1={p(0, seamY, d).split(',')[0]} y1={p(0, seamY, d).split(',')[1]}
          x2={p(w, seamY, d).split(',')[0]} y2={p(w, seamY, d).split(',')[1]}
          stroke="#1e293b" strokeWidth={0.8}
        />
        <circle cx={project(w * 0.85, seamY * 0.5, d)[0]} cy={project(w * 0.85, seamY * 0.5, d)[1]} r={1.5} fill="#1e293b" />
        <circle cx={project(w * 0.85, h * 0.7, d)[0]} cy={project(w * 0.85, h * 0.7, d)[1]} r={1.5} fill="#1e293b" />
      </g>
    );
  }
  // Hobs / cooktops — flat with burner circles on top.
  if (cat === 'appliance-cooking' && /hob|induction|cooktop/i.test(item.name)) {
    return (
      <g>
        <IsoBox w={w} h={h} d={d} colors={APPLIANCE} />
        {[0.25, 0.5, 0.75].map((rx) =>
          [0.3, 0.7].map((rz) => {
            const c = project(w * rx, h, d * rz);
            return <circle key={`${rx}-${rz}`} cx={c[0]} cy={c[1]} r={2.5} fill="#0f172a" />;
          })
        )}
      </g>
    );
  }
  // Sofas — long box + back rest.
  if (kind === 'sofa') {
    return (
      <g>
        <IsoBox w={w} h={h * 0.4} d={d} colors={DECOR} />
        <IsoBox w={w} h={h * 0.6} d={d * 0.25} oy={h * 0.4} colors={DECOR} />
      </g>
    );
  }
  // Chairs — small box + tall back.
  if (kind === 'chair') {
    return (
      <g>
        <IsoBox w={w} h={h * 0.5} d={d} colors={DECOR} />
        <IsoBox w={w} h={h * 0.5} d={d * 0.15} oy={h * 0.5} colors={DECOR} />
      </g>
    );
  }
  // Beds — low slab + headboard.
  if (kind === 'bed') {
    return (
      <g>
        <IsoBox w={w} h={h * 0.35} d={d} colors={DECOR} />
        <IsoBox w={w} h={h * 0.65} d={d * 0.1} oy={h * 0.35} colors={DECOR} />
      </g>
    );
  }
  // Dining table / coffee — tabletop on 4 legs.
  if (kind === 'dining') {
    const legW = w * 0.06;
    const topH = h * 0.08;
    return (
      <g>
        <IsoBox w={w} h={topH} d={d} oy={h - topH} colors={DECOR} />
        <IsoBox w={legW} h={h - topH} d={legW} ox={legW * 0.5} oz={legW * 0.5} colors={DECOR} />
        <IsoBox w={legW} h={h - topH} d={legW} ox={w - legW * 1.5} oz={legW * 0.5} colors={DECOR} />
        <IsoBox w={legW} h={h - topH} d={legW} ox={legW * 0.5} oz={d - legW * 1.5} colors={DECOR} />
        <IsoBox w={legW} h={h - topH} d={legW} ox={w - legW * 1.5} oz={d - legW * 1.5} colors={DECOR} />
      </g>
    );
  }
  // Rugs — flat slab.
  if (kind === 'rug') {
    return <IsoBox w={w} h={Math.max(h, 0.05)} d={d} colors={{ top: '#fca5a5', left: '#dc2626', right: '#7f1d1d', outline: '#3f0a0a' }} />;
  }
  // Plants — pot + foliage circle.
  if (kind === 'plant') {
    const potH = h * 0.3;
    return (
      <g>
        <IsoBox w={w} h={potH} d={d} colors={{ top: '#a16207', left: '#92400e', right: '#713f12', outline: '#3f2d18' }} />
        <ellipse
          cx={project(w / 2, potH + (h - potH) / 2, d / 2)[0]}
          cy={project(w / 2, potH + (h - potH) / 2, d / 2)[1]}
          rx={w * 0.6} ry={(h - potH) * 0.5}
          fill="#16a34a" stroke="#14532d" strokeWidth={0.8}
        />
      </g>
    );
  }
  // Lamps — base + shade triangle.
  if (cat === 'decor-lighting') {
    const baseH = h * 0.15;
    return (
      <g>
        <IsoBox w={w * 0.4} h={baseH} d={d * 0.4} ox={w * 0.3} oz={d * 0.3} colors={APPLIANCE} />
        <polygon
          points={[
            project(w * 0.5, baseH + (h - baseH) * 0.2, d * 0.5),
            project(w * 0.1, h, d * 0.5),
            project(w * 0.9, h, d * 0.5),
          ].map((p) => p.join(',')).join(' ')}
          fill="#fef3c7" stroke="#854d0e" strokeWidth={0.8} strokeLinejoin="round"
        />
      </g>
    );
  }
  // Art / mirrors — thin slab.
  if (kind === 'art') {
    return (
      <g>
        <IsoBox w={w} h={h} d={Math.max(d, 0.05)} colors={{ top: '#fde68a', left: '#fbbf24', right: '#b45309', outline: '#3f2d18' }} />
      </g>
    );
  }
  return <IsoBox w={w} h={h} d={d} colors={DECOR} />;
}

export function CatalogThumb({ item, size = 96, compact = false }: CatalogThumbProps) {
  const w = item.defaultWidth / 1000;
  const h = item.defaultHeight / 1000;
  const d = item.defaultDepth / 1000;
  const target = size - (compact ? 8 : 16);
  const scale = fitScale(w, h, d, target) * 1000;
  const Inner = item.decorKind || item.category?.startsWith('decor-') || item.category?.startsWith('appliance-')
    ? DecorThumb
    : CabinetThumb;
  // Compute viewBox with origin centred + a little headroom for the iso projection.
  const isoW = (w * scale / 1000 + d * scale / 1000) * ISO_X;
  const isoH = h * scale / 1000 + (w * scale / 1000 + d * scale / 1000) * ISO_Y;
  const minX = -d * scale / 1000 * ISO_X - 4;
  const minY = -h * scale / 1000 - 4;
  const vw = isoW + 8;
  const vh = isoH + 8;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${minX} ${minY} ${vw} ${vh}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={item.name}
    >
      <Inner item={item} scale={scale / 1000} />
    </svg>
  );
}
