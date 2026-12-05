import type { ModuleStyle } from '@lamna/types';
import type { PanelSolid } from './panelsOf.js';

export const GLASS_FRAME_FINISH = { color: '#323335', roughness: .36, metalness: .55, radiusMm: .6 };

type GlassStyle = Partial<Pick<ModuleStyle, 'doorStyle' | 'glassFrameWidthMm'>>;
type FrontBox = { offset: [number, number, number]; size: PanelSolid['boxSize'] };

/** Fit presentation details inside the existing leaf datum, in local millimetres. */
export function cabinetGlassParts(front: PanelSolid, style?: GlassStyle): { glass: FrontBox; frame: FrontBox[] } | undefined {
  if (style?.doorStyle !== 'glass' || front.role !== 'shutter' || front.shutterFace) return;
  const [width, height, depth] = front.boxSize;
  const member = style.glassFrameWidthMm;
  if (!member || Math.min(width, height) < 2 * member + 30 || !front.thicknessAxis[2] || front.shape) {
    return { glass: { offset: [0, 0, 0], size: front.boxSize }, frame: [] };
  }
  const opening = height - member * 2;
  const frame: FrontBox[] = [
    { offset: [-width / 2 + member / 2, 0, 0], size: [member, height, depth] },
    { offset: [width / 2 - member / 2, 0, 0], size: [member, height, depth] },
    { offset: [0, -height / 2 + member / 2, 0], size: [width - 2 * member, member, depth] },
    { offset: [0, height / 2 - member / 2, 0], size: [width - 2 * member, member, depth] },
  ];
  return { glass: { offset: [0, 0, 0], size: [width - 2 * member + .4, opening + .4, Math.min(5, depth)] }, frame };
}
