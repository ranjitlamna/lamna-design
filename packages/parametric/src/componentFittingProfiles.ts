import type { CatalogAccessoryRef, Module } from '@lamna/types';

// Silver standard-front sets from Hettich OEM Price List May 2026.
const indiaAvanTech = [
  [350, 101, '9308736'], [400, 101, '9308044'], [450, 101, '9307350'],
  [500, 101, '9298403'], [550, 101, '9307389'], [600, 101, '9308280'],
  [350, 187, '9308737'], [400, 187, '9308045'], [450, 187, '9307361'],
  [500, 187, '9298409'], [550, 187, '9307390'], [600, 187, '9308291'],
  [350, 251, '9308738'], [400, 251, '9308046'], [450, 251, '9307362'],
  [500, 251, '9298394'], [550, 251, '9307391'], [600, 251, '9308292'],
] as const;
const indiaArciTechHigh = [[450, '9243154'], [500, '9243155'], [550, '9243156']] as const;
const indiaAtiraHigh = [[420, '9348937'], [470, '9348933'], [520, '9348934']] as const;

export const wireBottleSource = 'https://dashboard.ebco.in/product/bottle-pullout-soft-close-2-tier/';
export const narrowTandem = { sku: 'OK-BPO-SL50 GREY', id: 'built-in:ozone-ok-bpo-sl50-grey',
  label: 'Ozone Slim Bottle Pull-Out · 500 mm', source: 'https://www.ozone.in/product/pullouts/slim-bottle-pullout' };
export const tandemBox = { sku: '578.4501M', depth: 453, bottomDeduction: 75, backDeduction: 87,
  bottomLength: 426, backHeight: 84, thickness: 16, source: 'https://publications.blum.com/2024/catalogue/en/297/' };
export const cornerProfiles = [
  { sku: 'MCM90G-L-AT', label: 'Ebco Magic Corner Max 90 Glass · left', width: [864, 900], depth: [530, 540], height: 560, source: 'https://dashboard.ebco.in/product/magic-corner-max-90-glass/' },
  { sku: 'MCM90G-R-AT', label: 'Ebco Magic Corner Max 90 Glass · right', width: [864, 900], depth: [530, 540], height: 560, source: 'https://dashboard.ebco.in/product/magic-corner-max-90-glass/' },
  { sku: '9221244', label: 'Hettich Moving Corner · left', width: [864, 964], depth: [505, Infinity], height: 0, opening: [450, 500], source: 'https://web.hettich.com/fileadmin/Company_website/HIN/Media/Furniture_Fittings_and_Applications_Oct_19.pdf' },
  { sku: '9221243', label: 'Hettich Moving Corner · right', width: [864, 964], depth: [505, Infinity], height: 0, opening: [450, 500], source: 'https://web.hettich.com/fileadmin/Company_website/HIN/Media/Furniture_Fittings_and_Applications_Oct_19.pdf' },
] as const;
export function bottleTemplate(id?: string) {
  const slug = id?.split(':').at(-1);
  if (slug?.startsWith('kpull-bottle-tandem-')) return 'tandem';
  if (/^kpull-bottle-(wire-|\d)/.test(slug ?? '')) return 'wire';
}
export function wireBottleSku(width: number) {
  return [150, 200, 250].includes(width) ? 'BPOSC2-' + (width - 50) : undefined;
}
export function fittingRef(sku: string, role: string, qty = 1, catalogItemId = 'built-in:' + sku.toLowerCase()): CatalogAccessoryRef {
  return { catalogItemId, hardwareSku: sku, role, qty };
}
export function withWidthMatchedBottle<T extends Pick<Module, 'catalogItemId' | 'width' | 'catalogAccessoryRefs'>>(mod: T): T {
  if (bottleTemplate(mod.catalogItemId) !== 'wire') return mod;
  const refs = mod.catalogAccessoryRefs ?? [];
  const sku = wireBottleSku(mod.width);
  const existing = refs.filter(ref => ref.role === 'bottle_pullout');
  if (existing.length === 1 && existing[0]!.hardwareSku === sku) return mod;
  const other = refs.filter(ref => ref.role !== 'bottle_pullout');
  return { ...mod, catalogAccessoryRefs: sku ? [...other, fittingRef(sku, 'bottle_pullout')] : other };
}

export const hettichMetalDrawer = {
  brand: 'Hettich', sku: '9297230', name: 'AvanTech YOU H101 · Quadro YOU M · 450 mm',
  clearWidth: 264, depth: 453, clearHeight: 102,
  bottomDeduction: 24, backDeduction: 24, bottomLength: 429, backHeight: 54, thickness: 16,
  source: 'https://www.hettich.com/fileadmin/Media_Center/Catalogue/HNZ_AvanTech_YOU_Catalogue.pdf#page=8',
  mounting: 'Use the H101 standard front layout and Quadro YOU runner drawing. Cabinet front edge datum 37 mm; b1 for 450 mm runner: 256 mm. This kit uses wooden back stabilisers. The separate rear connector option uses a different back width. Confirm the front connector and inner-face drilling datums before machining.',
  modelSource: 'https://hettich.partcommunity.com/3d-cad-models/avantech-you-drawer-height-101-mm-hettich',
} satisfies import('@lamna/types').MetalDrawerProfile;

export const hafeleMetalDrawer = {
  brand: 'Häfele', sku: '554.00.804', name: 'MatrixBox Slim H1 · 40 kg · 450 mm',
  clearWidth: 264, depth: 453, clearHeight: 106,
  bottomDeduction: 19, backDeduction: 40, bottomLength: 421, backHeight: 63, thickness: 16,
  source: 'https://fliphtml5.com/kgcuq/mthl/',
  mounting: 'See Häfele India MatrixBox Slim pages 1.7 and 1.9, cabinet drill pattern and H1 installation drawings. The front drawing shows two 2 mm holes with 32 mm vertical spacing. Verify reference edges and depth against the selected fixing hardware. 264 mm is the conservative clear-width floor for this Lamna template.',
} satisfies import('@lamna/types').MetalDrawerProfile;

export const manufacturerMetalDrawers = [
  { id: 'built-in:hettich-9297230', profile: hettichMetalDrawer },
  ...indiaAvanTech.map(([length, height, sku]) => ({
    id: 'built-in:hettich-' + sku,
    profile: {
      ...hettichMetalDrawer, sku, name: `AvanTech YOU H${height} · Actro YOU L · ${length} mm`,
      depth: length + 3, bottomLength: length - 21, clearHeight: height + 5,
      backHeight: height === 251 ? 204.5 : height === 187 ? 140.5 : 54,
      source: 'https://web.hettich.com/fileadmin/Company_website/HIN/Media/HIN_Hettich_AvanTech_YOU_Catalogue.pdf',
      mounting: `Use the H${height} standard-front planning layout with Actro YOU 40 kg and wooden rear panel stabilisers. Confirm the actual rear fixing and runner datum before drilling.`,
    },
  })),
  ...([[350, '9297229'], [500, '9297261']] as const).map(([length, sku]) => ({
    id: 'built-in:hettich-' + sku,
    profile: {
      ...hettichMetalDrawer,
      sku, name: 'AvanTech YOU H101 · Quadro YOU M · ' + length + ' mm',
      depth: length + 3, bottomLength: length - 21,
      source: 'https://www.hettich.com/fileadmin/Media_Center/Catalogue/HIN_Hettich_AvanTech_YOU_Catalogue.pdf',
      mounting: 'Use the H101 standard-front layout and wooden back stabilisers. Confirm the mounting and drilling datums for the selected length before machining.',
    },
  })),
  ...([[400, '9353083'], [500, '9353089'], [550, '9353097']] as const).map(([length, sku]) => ({
    id: 'built-in:hettich-' + sku,
    profile: {
      ...hettichMetalDrawer,
      sku, name: 'AvanTech YOU H187 · Actro YOU L · ' + length + ' mm',
      depth: length + 3, bottomLength: length - 21, clearHeight: 192, backHeight: 140.5,
      source: 'https://www.hettich.com/fileadmin/Media_Center/Catalogue/HUK_AvanTech_YOU_2020.pdf',
      mounting: 'Use the H187 standard-front layout with Actro YOU and wooden rear panel stabilisers. Allow 192 mm clear height for design. Check mounting and drilling datums before issue.',
    },
  })),
  { id: 'built-in:hafele-554.00.804', profile: hafeleMetalDrawer },
];

function ozoneErgotec(id: string, label: string, prefix: string, source: string, heights: readonly (readonly [string, number])[], depths: number[]) {
  return { id, label, source, variants: depths.flatMap(length => heights.flatMap(([size, height]) =>
    size === 'XL' && length < 400 ? [] : [{ length, height, sku: `${prefix}-${size} ${length}MM ANTHGREY` }])) };
}

const ergotecHeights = [['L', 167], ['M', 116], ['S', 84]] as const;
const ebcoGlass = 'https://dashboard.ebco.in/product/pro-motion-drawer-system-s3-series-with-glass/';
const ebcoMetal = 'https://www.ebco.in/livsmart?selectedItem=Drawer_Systems_%26_Accessories';
export const catalogueDrawerFamilies = [
  ozoneErgotec('ozone-ergotec-metal', 'Ozone Slim Pro Ergotec Metal', 'OE-DWDS-PRO',
    'https://www.ozone.in/product/drawer-systems/slim-pro-ergotec-drawer-system',
    [['XL', 199], ...ergotecHeights], [600, 550, 500, 450, 400, 350, 300]),
  ozoneErgotec('ozone-ergotec-glass', 'Ozone Slim Pro Ergotec Glass', 'OE-DWDS-GL',
    'https://www.ozone.in/product/drawer-fittings/slim-pro-ergotec-glass/OE-DWDS-GL-S-500MM-ANTHGREY',
    ergotecHeights, [550, 500]),
  ozoneErgotec('ozone-ergotec-glass-led', 'Ozone Slim Pro Ergotec Glass with LED', 'OE-DWDS-GL-LED',
    'https://www.ozone.in/product/drawer-systems/slim-pro-ergotec-glass-with-led-drawer-system/OE-DWDS-GL-LED-M-500MM-ANTHGREY',
    ergotecHeights, [550, 500]),
  { id: 'ebco-pro-motion-s3', label: 'Ebco Pro-motion S3 Metal', source: ebcoMetal,
    variants: [600, 550, 500, 450, 400, 350, 300].flatMap(length =>
      [[4, 203], [3, 172], [2, 122], [1, 90]].flatMap(([series, height]) =>
        series === 4 && (length < 450 || length > 550) ? []
          : [{ length, height: length === 600 && series === 3 ? 175 : height!, sku: `PMDS${series}-${length / 10}-S3` }])) },
  { id: 'ebco-pro-motion-s3-glass', label: 'Ebco Pro-motion S3 Glass', source: ebcoGlass,
    variants: [550, 500, 450].flatMap(length =>
      [[3, 172], [2, 122], [1, 90]].map(([series, height]) => ({ length, height: height!, sku: `PMDS${series}G-${length / 10}-S3` }))) },
];

export function catalogueDrawerVariant(sku: string) {
  for (const family of catalogueDrawerFamilies) {
    const variant = family.variants.find(item => item.sku === sku);
    if (variant) return { ...variant, id: 'built-in:' + family.id + '-' + sku.toLowerCase().replaceAll(' ', '-'),
      label: family.label, source: family.source };
  }
}

export const drawerSystemFamilies = [
  { id: 'hettich-innotech-atira', label: 'Hettich InnoTech Atira', market: 'nz_EN', variants: [
    ...indiaAtiraHigh, [520, '9348932'], [470, '9348931'], [420, '9348938'],
    [520, '9360259'], [470, '9209461'], [470, '9183070'], [420, '9209460'], [420, '9360256'],
    [350, '9209459'], [260, '9209458'], [260, '9364717'],
  ] },
  { id: 'hettich-arcitech', label: 'Hettich ArciTech', market: 'cn_EN', variants: [
    ...indiaArciTechHigh, [550, '9243116'], [500, '9243115'], [450, '9243114'],
    [500, '9259754'], [500, '9259742'], [400, '9259740'], [350, '9259739'],
  ] },
  { id: 'hettich-avantech-you', label: 'Hettich AvanTech YOU', market: 'cn_EN', variants: [
    ...[...indiaAvanTech].sort(([l1, h1], [l2, h2]) => l2 - l1 || h2 - h1).map(([length, , sku]) => [length, sku] as const),
    [550, '9353097'], [500, '9353089'], [500, '9297261'], [450, '9297230'],
    [400, '9353083'], [350, '9297229'],
  ] },
  { id: 'blum-tandembox-antaro', label: 'Blum TANDEMBOX antaro', market: null, variants: [[450, '578.4501M']] },
  { id: 'hafele-matrixbox-slim', label: 'Häfele MatrixBox Slim', market: null, variants: [[450, '554.00.804']] },
  ...catalogueDrawerFamilies.map(family => ({
    id: family.id, label: family.label, market: null,
    variants: family.variants.map(item => [item.length, item.sku] as const),
  })),
] as const;

/** Standard front drawers with a wooden rear panel. EB depends on cabinet side thickness. */
export function hettichDrawerPlanningProfile(sku: string, sideThickness: number): import('@lamna/types').MetalDrawerProfile | undefined {
  // Both published runner tables cover 16, 18 and 19 mm cabinet sides.
  if (![16, 18, 19].includes(sideThickness)) return;
  const atira = drawerSystemFamilies[0].variants.find(([, code]) => code === sku);
  if (atira) {
    const [length] = atira;
    const eb = 28.5 - sideThickness;
    const high = sku.startsWith('92094') || indiaAtiraHigh.some(([, code]) => code === sku);
    const b1 = length === 350 ? 'per supplied runner drawing' : (length === 260 ? 160 : length === 420 ? 224 : 256) + ' mm';
    return {
      brand: 'Hettich', sku, name: `InnoTech Atira H${high ? 144 : 70} · Quadro V6 · ${length} mm`,
      clearWidth: 200 - 2 * sideThickness, depth: length + 15, clearHeight: high ? 182 : 98,
      bottomDeduction: 2 * eb + 51.5, backDeduction: 2 * eb + 63, bottomLength: length + 10,
      backHeight: high ? 144 : 65.5, thickness: 16, rearPanelOnBottom: true,
      source: 'https://www.hettich.com/fileadmin/Media_Center/Catalogue/InnoTech_Atira_2023_en_UK.pdf',
      mountingSource: 'https://web2.hettich.com/hbh/addon/montage/MTA_921842002_IA_gesamt.pdf',
      mounting: `Use the H${high ? 144 : 70} standard-front layout, wooden rear panel and Quadro V6 with Silent System. Runner installed width EB ${eb} mm for ${sideThickness} mm cabinet sides. Check the 37 mm front-edge datum and b1 (${b1}) against the runner and connectors supplied before drilling.`,
    };
  }
  const arcitech = drawerSystemFamilies[1].variants.find(([, code]) => code === sku);
  if (!arcitech) return;
  const [length] = arcitech;
  const eb = 31 - sideThickness;
  const high = sku === '9259754' || indiaArciTechHigh.some(([, code]) => code === sku);
  return {
    brand: 'Hettich', sku, name: `ArciTech H${high ? 186 : 94} · Actro · ${length} mm`,
    clearWidth: 264, depth: length + 3, clearHeight: high ? 190 : 98,
    bottomDeduction: 2 * eb + 52.5, backDeduction: 2 * eb + 64, bottomLength: length - 24.5,
    backHeight: high ? 176 : 84.5, thickness: 16,
    source: 'https://web.hettich.com/fileadmin/Company_website/HNZ/Media/220125_Hettich_New_Zealand_ArciTech_Drawer_System_-_Stocked_Range_Catalogue_WEB.pdf#page=' + (high ? 16 : 14),
    mountingSource: 'https://catalog.hettich.com/General/TuI/en_DE/catalogs/TuI_en_DE/pdf/save/bk_472.pdf',
    mounting: `Use the H${high ? 186 : 94} standard-front layout, wooden rear panel and Actro 40 kg with Silent System. Runner installed width EB ${eb} mm for ${sideThickness} mm cabinet sides. Check the 37 mm front-edge datum and b1 ${length === 550 ? 256 : length === 500 ? 224 : 192} mm against the runner and connectors supplied before drilling.`,
  };
}
