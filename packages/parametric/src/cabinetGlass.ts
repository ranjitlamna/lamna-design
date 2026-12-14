import type { CabinetGlassCoating, ModuleStyle } from '@lamna/types';
import type { PanelSolid } from './panelsOf.js';
import type { RenderBodyMesh } from './customBodyMesh.js';

export const GLASS_FRAME_FINISH = { color: '#323335', roughness: .36, metalness: .55, radiusMm: .6 };
export const DEFAULT_CABINET_GLASS_ROUGHNESS = .055;
export const DEFAULT_CABINET_GLASS_REED_DEPTH_MM = 1.5;
export const CABINET_GLASS_AR_FILM_IOR = Math.sqrt(1.5);
export const CABINET_GLASS_AR_FILM_NM = 550 / (4 * CABINET_GLASS_AR_FILM_IOR);
export const CABINET_GLASS_FILM_IOR: Record<CabinetGlassCoating, number> = {
  'anti-reflective': CABINET_GLASS_AR_FILM_IOR,
  'low-reflection': 1.38,
  reflective: 1.68,
};
const cabinetGlassFrameFinishes = {
  'powder-coated-black': { color: '#303234', roughness: .48, metalness: 0, radiusMm: .6 },
  'satin-brass': { color: '#d9b77a', roughness: .32, metalness: 1, radiusMm: .6 },
  'satin-bronze': { color: '#a17a55', roughness: .36, metalness: 1, radiusMm: .6 },
  'commercial-bronze': { color: '#fbdcb5', roughness: .36, metalness: 1, radiusMm: .6 },
} as const;

export const CABINET_GLASS_TINTS = {
  smoke: { transmissionColor: '#dbdee2', previewColor: '#727780', opacity: .34 },
  bronze: { transmissionColor: '#ecdec7', previewColor: '#996f49', opacity: .30 },
} as const;

type GlassStyle = Partial<Pick<ModuleStyle,
  'doorStyle' | 'glassFrameWidthMm' | 'glassFrameFinish' | 'glassThicknessMm' | 'glassTint' | 'glassTexture' | 'glassRoughness' | 'glassReedDepthMm' | 'glassCoating'>>;
type FrontBox = { offset: [number, number, number]; size: PanelSolid['boxSize'] };
type Vector3 = [number, number, number];

/** Closed glass with an even vertical reed pitch and a planar inner face, in metres. */
export function reededGlassMesh([width, height, depth]: PanelSolid['boxSize'], reedDepthMm = DEFAULT_CABINET_GLASS_REED_DEPTH_MM): RenderBodyMesh {
  const w = width / 1000, h = height / 2000, d = depth / 2000;
  const reeds = Math.max(1, Math.round(width / 12));
  const steps = reeds * 12;
  const relief = Math.min(reedDepthMm / 1000, d * .6);
  const phaseSlope = Math.PI * 2 * reeds / w;
  const positions: number[] = [], cornerNormals: number[] = [];
  const quad = (points: Vector3[], normals: Vector3[]) => {
    for (const index of [0, 1, 2, 0, 2, 3]) {
      positions.push(...points[index]!);
      cornerNormals.push(...normals[index]!);
    }
  };
  const face = (points: Vector3[], n: Vector3) => quad(points, [n, n, n, n]);
  const at = (i: number) => {
    const x = (i / steps - .5) * w;
    const theta = Math.PI * 2 * (i % 12) / 12;
    const front = d - relief * (1 - Math.cos(theta)) / 2;
    const slope = relief * phaseSlope * Math.sin(theta) / 2;
    const norm = Math.hypot(slope, 1);
    return {
      bottom: [x, -h, front] as Vector3, top: [x, h, front] as Vector3,
      innerBottom: [x, -h, -d] as Vector3, innerTop: [x, h, -d] as Vector3,
      normal: [slope / norm, 0, 1 / norm] as Vector3,
    };
  };
  const left = at(0), right = at(steps);
  for (let i = 0; i < steps; i++) {
    const a = at(i), b = at(i + 1);
    quad([a.bottom, b.bottom, b.top, a.top], [a.normal, b.normal, b.normal, a.normal]);
    face([b.innerBottom, a.innerBottom, a.innerTop, b.innerTop], [0, 0, -1]);
    face([a.top, b.top, b.innerTop, a.innerTop], [0, 1, 0]);
    face([a.innerBottom, b.innerBottom, b.bottom, a.bottom], [0, -1, 0]);
  }
  face([left.innerBottom, left.bottom, left.top, left.innerTop], [-1, 0, 0]);
  face([right.bottom, right.innerBottom, right.innerTop, right.top], [1, 0, 0]);
  return { positions, index: Array.from({ length: positions.length / 3 }, (_, i) => i), cornerNormals };
}

/** Fit presentation details inside the existing leaf datum, in local millimetres. */
export function cabinetGlassParts(front: PanelSolid, style?: GlassStyle): {
  glass: FrontBox; frame: FrontBox[]; frameFinish: typeof GLASS_FRAME_FINISH; reeded?: boolean;
  roughness?: number;
  coating?: CabinetGlassCoating;
  reedDepthMm?: number;
  tint?: typeof CABINET_GLASS_TINTS[keyof typeof CABINET_GLASS_TINTS];
} | undefined {
  if (style?.doorStyle !== 'glass' || front.role !== 'shutter' || front.shutterFace) return;
  const [width, height, depth] = front.boxSize;
  const member = style.glassFrameWidthMm;
  const tint = style.glassTint && CABINET_GLASS_TINTS[style.glassTint];
  const reeded = style.glassTexture === 'reeded' && front.thicknessAxis[2] && !front.shape;
  const frameFinish = style.glassFrameFinish ? cabinetGlassFrameFinishes[style.glassFrameFinish] : GLASS_FRAME_FINISH;
  const appearance = { frameFinish, ...(tint && { tint }), ...(reeded && { reeded: true, reedDepthMm: style.glassReedDepthMm }),
    ...(!reeded && !front.shape && front.thicknessAxis[2] && style.glassCoating && { coating: style.glassCoating }),
    ...(style.glassRoughness !== undefined && { roughness: style.glassRoughness }) };
  if (!member || Math.min(width, height) < 2 * member + 30 || !front.thicknessAxis[2] || front.shape) {
    const paneDepth = front.thicknessAxis[2] && !front.shape
      ? Math.min(style.glassThicknessMm ?? (reeded ? 5 : depth), depth)
      : depth;
    const glass: FrontBox = { offset: [0, 0, 0], size: [width, height, paneDepth] };
    return { glass, frame: [], ...appearance };
  }
  const opening = height - member * 2;
  const frame: FrontBox[] = [
    { offset: [-width / 2 + member / 2, 0, 0], size: [member, height, depth] },
    { offset: [width / 2 - member / 2, 0, 0], size: [member, height, depth] },
    { offset: [0, -height / 2 + member / 2, 0], size: [width - 2 * member, member, depth] },
    { offset: [0, height / 2 - member / 2, 0], size: [width - 2 * member, member, depth] },
  ];
  const glass: FrontBox = {
    offset: [0, 0, 0],
    size: [width - 2 * member + .4, opening + .4, Math.min(style.glassThicknessMm ?? 5, depth)],
  };
  return { glass, frame, ...appearance };
}
