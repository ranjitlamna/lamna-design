import type { LaminateSample, PanelSheen, Space, WallPaintSheen, WallTreatment } from '@lamna/types';

/** Fraction of the spare photo width/height before a panel cut. Numbered
 * siblings step through different cuts; editing room order cannot move them. */
export function panelPhotoAnchor(panelId: string): [number, number] {
  const suffix = /\d+$/.exec(panelId);
  const family = suffix ? panelId.slice(0, suffix.index) : panelId;
  const ordinal = suffix ? Number(suffix[0].slice(-8)) : 0;
  let hash = 2166136261;
  for (let i = 0; i < family.length; i++) hash = Math.imul(hash ^ family.charCodeAt(i), 16777619);
  return [((hash >>> 16) / 65536 + ordinal * .61803398875) % 1,
    ((hash & 65535) / 65536 + ordinal * .41421356237) % 1];
}

/** Map physical distances from a panel face centre onto the designer's sample. */
export function laminateSampleUv(xMm: number, yMm: number, sample: LaminateSample): [number, number] {
  const angle = sample.rotationDeg * Math.PI / 180;
  const u = xMm - sample.offsetXmm, v = yMm - sample.offsetYmm;
  return [.5 + (u * Math.cos(angle) + v * Math.sin(angle)) / sample.widthMm,
    .5 + (v * Math.cos(angle) - u * Math.sin(angle)) / sample.heightMm];
}

/** Nominal paint appearance in the absence of a supplier's measured material. */
export function wallPaintRoughness(sheen?: WallPaintSheen): number {
  if (sheen === 'limewash') return .96;
  return sheen === 'satin' ? .38 : sheen === 'eggshell' ? .58 : .85;
}

export function wallPlasterVariationPercent(
  treatment?: Pick<WallTreatment, 'paintSheen' | 'plasterVariationPercent' | 'clayTextureStrengthPercent' | 'limewashVariationPercent'>,
): number | undefined {
  if (treatment?.paintSheen === 'trowelled-clay') return treatment.clayTextureStrengthPercent;
  if (treatment?.paintSheen === 'fine-plaster') return treatment.plasterVariationPercent;
  if (treatment?.paintSheen === 'limewash') return treatment.limewashVariationPercent;
}

export function worktopRenderRoughness(material: string, override?: number): number {
  return override ?? (/\bquartz\b/i.test(material.replaceAll('_', ' ')) ? .25 : .35);
}

export function worktopMarbleTexture(material: string) {
  const name = material.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (name === 'beige travertine') return 'travertine-beige';
  if (name === 'white marble') return 'marble-white';
  if (name === 'black marble') return 'marble-black';
  if (name === 'grey marble' || name === 'gray marble') return 'marble-grey';
}

export function worktopDefaultRepeatMm(texture?: ReturnType<typeof worktopMarbleTexture>): number {
  return texture === 'travertine-beige' ? 1200 : 1000;
}

/** Remap the scan so mid-grey reaches the chosen sheen without clipping its detail. */
export function cabinetRoughnessMapRange(roughness: number): [number, number] {
  return [Math.max(0, 2 * roughness - 1), Math.min(1, 2 * roughness)];
}

/** Nominal sheen for a continuous floor when the designer overrides the finish. */
export function floorFinishRoughness(sheen: NonNullable<Space['floorFinishSheen']>): number {
  return { matte: .64, satin: .36, polished: .14 }[sheen];
}
/** Lower bound and span of the stock floor-tile roughness texture. */
export function floorTileRoughnessBand(preset: number, center?: number): [number, number] {
  const range: [number, number] = preset < .2 ? [.09, .10] : preset > .5 ? [.52, .24] : [.24, .24];
  if (center === undefined) return range;
  const halfSpan = Math.min(range[1] / 2, center, 1 - center);
  return [center - halfSpan, 2 * halfSpan];
}

/** Display fallback for catalogue finishes without a measured albedo texture. */
const swatches: Record<string, string> = {
  white: '#f5f5f4', ivory: '#e6deca', walnut: '#6b3f25', grey: '#9ca3af', gray: '#9ca3af',
  oak: '#c69c6d', ash: '#cbbb9e', mdf: '#d4a373', plywood: '#deb887', hdhmr: '#b89e73',
  bwr: '#d2af86', bwp: '#d2af86', ply: '#deb887',
  glass: '#bae6fd', marble: '#e5e4e2', granite: '#3a3a3c', quartz: '#d9d7d3',
  black: '#28282a', skirting: '#303338', countertop: '#d6d3d1', steel: '#a1a4a6',
};
/** Supplier finish class, not measured optical properties. Only resolve catalogue stock. */
export function cataloguePanelSheen(name: string, laminateMasterId?: number): 'gloss' | 'suede-hpl' | undefined {
  if (!laminateMasterId) return;
  // The press suffix distinguishes finishes sold under the same decor number.
  if (/^\s*(?:levin|merino)\s+\d+\s+sf(?:\s|$)/i.test(name)) return 'suede-hpl';
  if (!/\bfine[\s-]*touch\b/i.test(name)) return;
  if (/\b(?:\d+[\s-]*hgl|hgl[\s-]*\d+)\b/i.test(name)) return 'gloss';
  if (/\b(?:\d+[\s-]*sf|sf[\s-]*\d+)\b/i.test(name)) return 'suede-hpl';
}

export const OAK_FRONT_FINISHES = {
  standard: 'Natural Oak',
  longGrain: 'Long Grain Oak Veneer',
} as const;

export function oakFrontFinish(name: string): keyof typeof OAK_FRONT_FINISHES | undefined {
  const finish = name.trim().toLowerCase();
  if (finish === 'natural oak') return 'standard';
  if (finish === 'long grain oak veneer') return 'longGrain';
}

export const WALNUT_VENEER_FINISHES = {
  natural: 'Walnut Veneer',
  smoked: 'Smoked Walnut Veneer',
} as const;

export function walnutVeneerFinish(name: string): keyof typeof WALNUT_VENEER_FINISHES | undefined {
  const finish = name.trim().toLowerCase();
  if (finish === 'walnut veneer') return 'natural';
  if (finish === 'smoked walnut veneer') return 'smoked';
}

/** Median roughness of the bundled walnut veneer scan. */
export const walnutVeneerRoughness = 147 / 255;

/** Nominal display properties when a catalogue entry has no measured PBR maps. */
export function stockSurface(name: string, sheen?: PanelSheen, laminateMasterId?: number): { roughness: number; metalness: number; clearcoat?: number; coatRoughness?: number; coatFollowsBaseNormal?: true; surfaceRelief?: 'hpl-suede' } | undefined {
  const finish = name.trim().toLowerCase();
  const stainless = !laminateMasterId && /^(?:ss-finish|stainless[- ]steel)(?:$|[- ])/.test(finish)
    && !/\b(?:laminate|hpl|print|printed|effect|look)\b/.test(finish);
  sheen ??= cataloguePanelSheen(finish, laminateMasterId);
  if (sheen === 'matte') return { roughness: .76, metalness: stainless ? .8 : 0 };
  if (sheen === 'low-sheen') return { roughness: .56, metalness: stainless ? .8 : 0 };
  if (sheen === 'satin') return { roughness: .36, metalness: stainless ? .8 : 0 };
  if (sheen === 'gloss') return stainless ? { roughness: .14, metalness: .8 } : { roughness: .14, metalness: 0, clearcoat: 1 };
  if (sheen === 'filled-pore-gloss') return stainless ? { roughness: .14, metalness: .8 }
    : { roughness: .36, metalness: 0, clearcoat: 1, coatRoughness: .16 };
  if (sheen === 'open-pore-gloss') return stainless ? { roughness: .14, metalness: .8 }
    : { roughness: .36, metalness: 0, clearcoat: 1, coatRoughness: .16, coatFollowsBaseNormal: true };
  if (sheen === 'suede-hpl') return { roughness: .57, metalness: 0, surfaceRelief: 'hpl-suede' };
  if (stainless) return { roughness: .32, metalness: .8 };
  if (laminateMasterId) return { roughness: .45, metalness: 0 };
  if (walnutVeneerFinish(name)) return { roughness: walnutVeneerRoughness, metalness: 0 };
  return undefined;
}

/** Use an identified supplier finish for matching tape; unclassified tape keeps its neutral default. */
export function edgeBandStockSurface(name: string, laminateMasterId: number, sheen?: PanelSheen) {
  const finish = sheen ?? cataloguePanelSheen(name, laminateMasterId);
  return finish ? stockSurface('', finish) : undefined;
}

/** A colour-only stock front has the same dielectric finish in both renderers. */
export function cabinetPanelSurface(name: string, sheen?: PanelSheen, laminateMasterId?: number,
  useColourOnlyDefault = false) {
  return stockSurface(name, sheen, laminateMasterId) ??
    (useColourOnlyDefault && /^#[0-9a-f]{6}$/i.test(name.trim()) ? { roughness: .58, metalness: 0 } : undefined);
}
function namedMaterialColor(lower: string): string | undefined {
  if (/^#[0-9a-f]{6}$/.test(lower)) return lower;
  if (lower === 'smoked walnut veneer') return '#483322';
  if (lower === 'ss-finish') return swatches.steel!;
  if (lower.replace(/[\s_-]+/g, ' ') === 'beige travertine') return '#a59982';
  const words = lower.split(/[^a-z0-9]+/);
  const match = words.find(word => ['white', 'black', 'ivory', 'grey', 'gray'].includes(word))
    ?? words.find(word => Object.hasOwn(swatches, word));
  return match ? swatches[match] : undefined;
}

/** An unidentified floor finish must not colour the room's indirect light. */
export function floorFinishFallbackColor(name: string, linked = false): string {
  const finish = linked ? name.split('/', 1)[0]! : name;
  return namedMaterialColor(finish.trim().toLowerCase()) ?? '#a3a3a3';
}

export function colorForMaterialName(name: string, laminateMasterId?: number): string {
  const lower = name.trim().toLowerCase();
  const color = namedMaterialColor(lower);
  if (color) return color;
  // A supplier code identifies a product, not a colour. A hue derived from
  // the code would also tint indirect light when the photograph is missing.
  if (laminateMasterId) return '#767676';
  let hash = 0;
  for (const char of lower) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const channels = [16, 8, 0].map(shift => 105 + ((hash >>> shift) & 0x5f));
  return '#' + channels.map(value => value.toString(16).padStart(2, '0')).join('');
}
