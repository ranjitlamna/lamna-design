import type { DecorInstance } from '@lamna/types';

/** Original residential furnishings. Dimensions are the overall envelopes in millimetres. */
type Model = [style: string, name: string, width: number, depth: number, height: number];

export const residentialFiberSheenWhiteShare = .45;

export function roundedSofaAssetSlug(slug: string): string | undefined {
  if (slug === 'studio-sofa-chester' || slug === 'studio-sofa-camel') return `${slug}-rounded`;
}

export function relaxedBedAssetSlug(slug: string, style: NonNullable<DecorInstance['duvetStyle']> = 'relaxed'): string | undefined {
  if (style === 'folded' || style === 'folded-with-throw' || style === 'folded-with-floor-throw' || style === 'gathered-with-floor-throw' || style === 'gathered-with-fuller-pillows' || style === 'long-drape-with-fuller-pillows' || style === 'long-drape-wide-throw') {
    return slug === 'studio-bed-channel-floor-length' ? slug + '-' + style : undefined;
  }
  if (slug === 'studio-bed-channel' || (slug === 'studio-bed-channel-floor-length' && style === 'long-drape-throw')) {
    return `${slug}-${style}`;
  }
}

export function deeperThrowAssetSlug(slug: string, style?: DecorInstance['duvetStyle'],
  finish?: DecorInstance['duvetThrowFinish']): string | undefined {
  if (slug !== 'studio-bed-channel-floor-length') return;
  if (style === 'gathered-with-floor-throw' && finish === 'wool-boucle') {
    return `${slug}-gathered-with-floor-throw-boucle-sewn-folds`;
  }
  if (style === 'long-drape-with-fuller-pillows') return `${slug}-long-drape-with-fuller-pillows-sewn-folds`;
}

export function hasAsymmetricThrowVariant(item: Pick<DecorInstance, 'duvetStyle' | 'duvetThrowFinish'>) {
  return item.duvetStyle === 'long-drape-throw' ||
    (item.duvetStyle === 'long-drape-wide-throw' && item.duvetThrowFinish === 'wool-boucle');
}

/** The available folded layers retain the same fitted bed bounds. */
export function turnedDuvetAssetSlug(slug: string,
  item: Pick<DecorInstance, 'duvetStyle' | 'duvetThrowDeepFolds' | 'duvetThrowFinish' | 'duvetThrowAsymmetric'
    | 'duvetThrowGathered' | 'duvetLowerFolds' | 'catalogModel'>,
): string | undefined {
  const style = item.duvetStyle;
  if (slug !== 'studio-bed-channel-floor-length' || item.catalogModel?.modelUrl ||
    (style !== 'long-drape-throw' && style !== 'long-drape-wide-throw' && style !== 'long-drape-with-fuller-pillows')) return;
  const sewn = item.duvetThrowDeepFolds && deeperThrowAssetSlug(slug, style, item.duvetThrowFinish);
  const base = sewn || relaxedBedAssetSlug(slug, style);
  if (!base) return;
  const boucle = style === 'long-drape-wide-throw' && item.duvetThrowFinish === 'wool-boucle';
  let arrangement = '';
  if (hasAsymmetricThrowVariant(item)) {
    if (item.duvetThrowGathered) arrangement = item.duvetLowerFolds ? '-gathered-lower-folds' : '-gathered';
    else if (item.duvetThrowAsymmetric) arrangement = '-asymmetric';
  }
  return `${base}${boucle ? '-boucle' : ''}-turned-down${arrangement}`;
}

export function floorDrapeThrowAssetSlug(slug: string, style?: DecorInstance['duvetStyle'],
  finish?: DecorInstance['duvetThrowFinish'], width?: DecorInstance['duvetThrowDrapeWidth']): string | undefined {
  if (slug !== 'studio-bed-channel-floor-length') return;
  const variant = width === 'narrow' ? 'narrow-draped' : 'draped';
  if (style === 'gathered-with-floor-throw' && finish === 'wool-boucle') {
    return `${slug}-gathered-with-floor-throw-boucle-${variant}`;
  }
  if (style === 'folded-with-floor-throw') return `${slug}-folded-with-floor-throw-${variant}`;
}

const beds: Model[] = [
  ['arch', 'Arched linen bed', 1700, 2140, 1220],
  ['double-arch', 'Twin-arch upholstered bed', 1930, 2160, 1280],
  ['scallop', 'Scalloped velvet bed', 1750, 2150, 1250],
  ['wing', 'Wingback reading bed', 1850, 2170, 1320],
  ['horizontal', 'Horizontal bolster bed', 1760, 2130, 1140],
  ['channel', 'Vertical channel bed', 1960, 2160, 1290],
  ['channel-floor-length', 'Channel bed with floor-length duvet', 2186, 2257, 1290],
  ['tufted', 'Diamond button-tufted bed', 1900, 2180, 1370],
  ['spindle', 'Oak spindle bed', 1670, 2110, 1120],
  ['poster', 'Turned four-poster bed', 1800, 2170, 1960],
  ['canopy', 'Open canopy bed', 1950, 2200, 2130],
  ['house', 'House-frame children’s bed', 1090, 1990, 1560],
  ['daybed', 'Spindle daybed', 2070, 1030, 920],
  ['drawer', 'Drawer plinth bed', 1710, 2150, 1090],
  ['bookcase', 'Bookcase headboard bed', 1710, 2320, 1250],
  ['cane', 'Woven cane bed', 1690, 2100, 1170],
  ['tatami', 'Low tatami platform bed', 1950, 2290, 690],
  ['floating', 'Cantilever platform bed', 1810, 2190, 960],
  ['sleigh', 'Curved sleigh bed', 1810, 2370, 1270],
  ['iron', 'Iron hoop bed', 1600, 2090, 1230],
  ['chevron', 'Chevron timber bed', 1810, 2130, 1180],
  ['wrap', 'Wraparound bouclé bed', 1950, 2230, 1150],
  ['quilted', 'Grid-quilted bed', 1880, 2170, 1380],
  ['trundle', 'Pull-out trundle bed', 1100, 2080, 930],
  ['shelf', 'Bed with floating nightstands', 2690, 2130, 1140],
];

const sofas: Model[] = [
  ['crescent', 'Crescent curved sofa', 2480, 1160, 810],
  ['cloud', 'Cloud lounge sofa', 2390, 1070, 770],
  ['chester', 'Rolled-arm button sofa', 2320, 980, 810],
  ['camel', 'Camelback sofa', 2110, 920, 1000],
  ['lawson', 'Lawson loose-back sofa', 2280, 990, 910],
  ['tuxedo', 'Tuxedo channel sofa', 2210, 930, 810],
  ['openframe', 'Exposed oak-frame sofa', 2010, 905, 840],
  ['slipper', 'Armless slipper sofa', 1760, 920, 790],
  ['rail', 'Spindle-back settee sofa', 1810, 870, 920],
  ['recamier', 'Récamier chaise sofa', 1930, 800, 955],
  ['loveseat', 'Shell-back loveseat sofa', 1470, 905, 930],
  ['track', 'Track-arm bench sofa', 2460, 990, 830],
  ['bolster', 'Bolster day sofa', 2020, 875, 750],
  ['chaise', 'Terminal chaise sofa', 2790, 1610, 855],
  ['corner', 'Corner conversation sofa', 3060, 1740, 850],
  ['pit', 'Sunken pit sofa', 3300, 1780, 725],
];

export const residentialCollections = ([
  ['bed', beds, 'decor-bedding'],
  ['sofa', sofas, 'decor-seating'],
] as const).map(([kind, entries, category]) => ({
  kind, category, mount: 'floor' as const,
  models: entries.map(([style, name, w, d, h]): Model => [`studio-${kind}-${style}`, name, w, d, h]),
}));
