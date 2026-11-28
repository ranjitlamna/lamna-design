import { catalogueKitchenFittings } from './catalogueKitchenFittings.js';
import { catalogueDrawerFamilies, catalogueDrawerVariant, cornerProfiles, drawerSystemFamilies, manufacturerMetalDrawers, narrowTandem } from './componentFittingProfiles.js';
import type { CatalogItem } from '@lamna/types';

function slugifySub(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

/** Seed hardware / finish / core SKUs for catalog browser tabs (BOM attach + K&W picker). */
function supply(
  slug: string,
  name: string,
  subCategory: string,
  domain: CatalogItem['domain'],
  extra?: Partial<CatalogItem>
): CatalogItem {
  return {
    id: `built-in:${slug}`,
    name,
    type: 'custom',
    domain,
    category: domain ?? 'module',
    subCategory,
    catalogGroupSlug: slugifySub(subCategory),
    defaultWidth: 1,
    defaultHeight: 1,
    defaultDepth: 1,
    defaultThick: 1,
    defaultShelves: 0,
    defaultDrawers: 0,
    scope: 'default',
    ...extra,
  };
}

const laminateSources: Record<string, string> = {
  'Fine Touch': 'https://finetouch.co.in/',
  Finoble: 'https://www.finoble.co.in/finoble-18.pdf',
  Levin: 'https://5.imimg.com/data5/SELLER/Doc/2023/1/WF/ON/TV/36906994/sunmica.pdf',
  Oliviya: 'https://radheshyamlaminates.com/wp-content/themes/besa/new-pdf/laminate/oliviya/Oliviya%200.8mm.pdf',
  Stylam: 'https://stylam.com/',
};

const stylamProductPages: Record<string, string> = {
  '2437': 'fine-oak', '7416': 'ash-oak', '2278': 'walnut',
  '7404': 'brown-oak', '2803': 'meribo-oak',
};

export const MANUFACTURER_LAMINATES = ([
    ['Fine Touch', 'HW 712', 'Athena Walnut'], ['Fine Touch', 'SF 716', 'American Walnut'],
    ['Fine Touch', 'SF 701', 'Celtic Oak'], ['Fine Touch', 'SF 702', 'Butterscotch Oak'],
    ['Finoble', 'WK1004', 'White Altamira'], ['Finoble', 'WK2013', 'Altamira Walnut'],
    ['Finoble', 'CW1092', 'Reclaim Walnut'], ['Finoble', 'CW2069', 'Premium Walnut'],
    ['Levin', '1663', 'Mystic Concrete Grey'], ['Levin', '1662', 'Mystic Concrete Fresh'],
    ['Levin', '1533', 'Naina Teak'], ['Levin', '1538', 'Original Walnut'],
    ['Oliviya', '1001 SF', 'Super White'], ['Oliviya', '1002 SF', 'Off White'],
    ['Oliviya', '1002 MT', 'Off White'], ['Oliviya', '1013 SF', 'Black'],
    ['Stylam', '2437', 'Fine Oak'], ['Stylam', '7416', 'Ash Oak'],
    ['Stylam', '2437 NT', 'Fine Oak'], ['Stylam', '2437 SD', 'Fine Oak'],
    ['Stylam', '7404', 'Brown Oak'], ['Stylam', '2803', 'Meribo Oak'],
    ['Stylam', '7404 LM', 'Brown Oak'], ['Stylam', '7404 SD', 'Brown Oak'],
    ['Stylam', 'H 2803', 'Meribo Oak Woodgrains'],
    ['Stylam', '2278', 'Walnut Crust'], ['Stylam', '2031', 'British Walnut'],
] as const).map(([brand, code, decor]) => ({
  id: slugifySub(`finish-${brand}-${code}`), brand, code, name: `${brand} ${code} ${decor}`,
  swatchUrl: brand === 'Fine Touch' ? `/laminates/fine-touch/${code.replace(' ', '-')}.jpg`
    : brand === 'Oliviya' ? `/laminates/oliviya/${code.replace(' ', '-')}.jpg`
    : brand === 'Stylam' ? `/laminates/stylam/${code.match(/\d+/)?.[0] ?? code}.jpg`
    : brand === 'Finoble' || brand === 'Levin' ? `/laminates/${brand.toLowerCase()}/${code}.jpg` : undefined,
  source: brand === 'Stylam' && code.startsWith('2437 ')
    ? 'https://stylam.com/assets/front/pdf/catalogue/stylam-inspiro-catalogue.pdf'
    : brand === 'Stylam' && code.startsWith('7404 ')
    ? 'https://stylam.com/assets/front/pdf/catalogue/Stylam-1mm-Catalogue-2024.pdf'
    : brand === 'Stylam' && code === 'H 2803'
    ? 'https://www.stylam.com/assets/front/pdf/catalogue/Woodgrains.pdf'
    : brand === 'Stylam' && stylamProductPages[code]
    ? 'https://stylam.com/product/' + stylamProductPages[code]
    : code === 'HW 712' ? 'https://finetouch.co.in/decorative-laminate/horizontal-wooden/hw-712/'
    : brand === 'Fine Touch' && code.startsWith('SF ')
    ? 'https://finetouch.co.in/decorative-laminate/woodgrains-sf/' + slugifySub(code) + '/'
    : laminateSources[brand],
}));

export const SENSYS_HINGES = [
  { sku: '9071205', application: 'full overlay' },
  { sku: '9071206', application: 'half overlay' },
  { sku: '9071207', application: 'inset' },
] as const;

// TH52 set codes from the supplied Hettich price-list extract.
const HETTICH_ONSYS_AND_SLIDE_ON = [
  { name: 'Onsys 4447i Clip On', skus: ['9345366', '9345367', '9345369'],
    previousSkus: ['9353473', '9353474', '9353475'], kit: 'mounting plate and cover caps',
    drawing: 'https://web.hettich.com/fileadmin/Company_website/HIN/Media/HIN_Onsys.pdf' },
  { name: 'Slide On Silent 3447i', skus: ['9383409', '9383410', '9383411'],
    previousSkus: ['9383405', '9383406', '9383407'], kit: 'four-hole mounting plate',
    drawing: null },
] as const;
const hettichHingeApplications = ['full overlay', 'half overlay', 'inset'] as const;
const hettichHingeCranks = ['0', '9.5', '16'] as const;
export const hingeFamilies = [
  { id: 'hettich-onsys-clip-on', label: 'Hettich Onsys Clip On', skus: HETTICH_ONSYS_AND_SLIDE_ON[0].skus },
  { id: 'hettich-slide-on-silent', label: 'Hettich Slide On Silent', skus: HETTICH_ONSYS_AND_SLIDE_ON[1].skus },
  { id: 'hettich-sensys', label: 'Hettich Sensys 8645i', skus: SENSYS_HINGES.map(hinge => hinge.sku) },
  { id: 'hettich-sensys-wide', label: 'Hettich Sensys 8657i', skus: ['9099540', '9099550'] },
  { id: 'ebco-click-on', label: 'Ebco Click On', skus: ['HC1-I-M1', 'HC2-I-M1', 'HC3-I-M1'] },
  { id: 'ozone-screw-on', label: 'Ozone Soft Close Screw On', skus: ['O-A4S-SC-C0-NP', 'O-B4S-SC-C8-NP'] },
  { id: 'BLUM-110', label: 'Blum Clip-top 110°', skus: ['BLUM-110'] },
  { id: 'BLUM-170', label: 'Blum Clip-top 170°', skus: ['BLUM-170'] },
] as const;

export function resolveHingeSku(family: string, mounting: 'full-overlay' | 'half-overlay' | 'inset' = 'full-overlay') {
  const model = hingeFamilies.find(item => item.id === family);
  return model ? model.skus[['full-overlay', 'half-overlay', 'inset'].indexOf(mounting)] : family;
}
const hettichIndiaCatalogue = 'https://www.hettich.com/fileadmin/Media_Center/Catalogue/HIN_Furniture%20Fittings%20and%20Applications%20Catalogue.pdf';

const RUNNERS = [
  ...[
    ['433.03.750',270,288], ['433.03.751',300,318], ['433.03.752',350,368],
    ['433.03.753',400,418], ['433.03.755',500,518], ['433.03.756',550,568],
    ['433.03.770',270,288], ['433.03.771',300,318], ['433.03.772',350,368],
    ['433.03.773',400,418], ['433.03.774',450,468], ['433.03.775',500,518], ['433.03.776',550,568],
  ] as const,
];
export const SENSYS_CROSS_PLATES = [
  { sku: '9071575', height: 0 },
  { sku: '9071576', height: 1.5 },
  { sku: '9071577', height: 3 },
  { sku: '9071578', height: 5 },
  { sku: '9071579', height: 8 },
] as const;

export function sensysCrossPlate(ref: { catalogItemId?: string; sku?: string | null; brand?: string | null }) {
  return SENSYS_CROSS_PLATES.find(plate => ref.catalogItemId === 'built-in:hettich-' + plate.sku ||
    (ref.sku === plate.sku && ref.brand?.trim().toLowerCase() === 'hettich'));
}
function ozoneRunnerSeries(name: string, prefix: string, lengths: number[], slug: string, finish?: string) {
  return lengths.map(nominalLength => {
    const sku = `${prefix} ${nominalLength}MM-${nominalLength / 25}${finish ? ' ' + finish : ''}`;
    return {
      id: 'ozone-' + sku.toLowerCase().replaceAll(' ', '-'), brand: 'Ozone', sku, name,
      source: 'https://www.ozone.in/product/drawer-slides/' + slug + '/' + sku.replaceAll(' ', '-'),
      nominalLength, drawerLength: nominalLength, depth: nominalLength, deduction: 25.4,
      sideLimit: 18, telescopic: true as const, loadKg: 35, sheet: '', cad: '',
      depthIsPlanningMinimum: true as const,
    };
  });
}

export const RUNNER_ARTICLES = [
  ...([[250, '73276'], [300, '73277'], [350, '73278'], [400, '73279'], [450, '73280'],
    [500, '73281'], [550, '73282'], [600, '73283'], [650, '73284']] as const).map(([nominalLength, sku]) => ({
    id: 'hettich-' + sku, brand: 'Hettich', sku, name: 'KA 5632 Galvanised',
    source: 'https://shop.hettich.com/in_EN/p/' + sku,
    nominalLength, drawerLength: nominalLength, depth: nominalLength + 4, deduction: 25.4,
    sideLimit: 18, telescopic: true as const, loadKg: 45, sheet: '', cad: '',
  })),
  ...([[400, '9269755'], [500, '9269757']] as const).map(([nominalLength, sku]) => ({
    id: 'hettich-' + sku, brand: 'Hettich', sku, name: 'Quadro V6 Silent System EB23',
    source: 'https://shop.hettich.com/si_EN/p/' + sku,
    nominalLength, drawerLength: nominalLength, depth: nominalLength + 13, deduction: 46,
    sideLimit: 19, loadKg: 30, sheet: '', cad: '',
  })),
  ...([['Zinc', ['9347743', '9318185', '9318189', '9318193', '9318195', '9318197', '9318200', '9347744', '9347746', '9347747']],
    ['Black', ['9347748', '9318202', '9318204', '9318205', '9318206', '9318207', '9318210', '9347749', '9347750', '9347761']]] as const)
    .flatMap(([finish, skus]) => skus.map((sku, i) => {
      const nominalLength = 250 + 50 * i;
      return { id: 'hettich-' + sku, brand: 'Hettich', sku, name: 'KA 4732 Silent System ' + finish,
        source: 'https://web.hettich.com/fileadmin/Company_website/HIN/Media/HIN_Hettich_Furniture_Fittings_Catalogue_2023.pdf',
        nominalLength, drawerLength: nominalLength, depth: nominalLength + 4, deduction: 25.4,
        sideLimit: 18, telescopic: true as const, loadKg: 35, sheet: '', cad: '' };
    })),
  ...ozoneRunnerSeries('Stainless Steel Ball Bearing', 'OBBS-4511-SS',
    [250, 300, 350, 400, 450, 500, 550, 600], 'stainless-steel-ball-bearing-slides'),
  ...ozoneRunnerSeries('Stainless Steel Soft Close', 'OBBS-4511-SS-SC',
    [300, 350, 400, 450, 500, 550, 600], 'stainless-steel-soft-close-ball-bearing-slides'),
  ...ozoneRunnerSeries('SS304 Soft Close', 'OBBS-4511-304SC',
    [350, 400, 450, 500], 'ss304-soft-close-ball-bearing-slides', 'SS'),
  ...ozoneRunnerSeries('Contractor 35CT Zinc', 'OBBS-4522-CT35',
    [250, 300, 350, 400, 450, 500, 550], 'contractor-series-35ct', 'ZINC'),
  ...[250, 300, 350, 400, 450, 500, 550, 600].map(nominalLength => {
    const sku = 'STDS' + nominalLength / 10 + '-I-45';
    return { id: 'ebco-' + sku.toLowerCase(), brand: 'Ebco', sku,
      source: 'https://ebco.in/ebco/sleek-telescopic-drawer-slide-i-45-kgs',
      name: 'Sleek telescopic slide', nominalLength, drawerLength: nominalLength, depth: nominalLength,
      deduction: 25.4, sideLimit: 18, telescopic: true as const, loadKg: 45, sheet: '', cad: '',
      depthIsPlanningMinimum: true as const };
  }),
  ...[300, 320, 400, 420, 520, 600].map(nominalLength => {
    const sku = `560H${nominalLength}0B`;
    return {
      id: 'blum-' + sku, brand: 'Blum', sku, name: 'TANDEM BLUMOTION',
      source: 'https://publications.blum.com/2026/catalogue/en/446/',
      nominalLength, drawerLength: nominalLength - 10, depth: nominalLength + 3,
      deduction: 42, sideLimit: 16, sheet: '/hardware/blum-560H4500B/installation.pdf',
      cad: nominalLength === 520 || nominalLength === 600 ? '/hardware/blum-' + sku + '/left.dxf' : '',
    };
  }),
  {id:'blum-560H5500B', brand:'Blum', sku:'560H5500B', source:'https://publications.blum.com/2026/catalogue/en/446/',
    name:'TANDEM BLUMOTION', nominalLength:550, drawerLength:540, depth:553, deduction:42, sideLimit:16,
    sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H5500B/left.dxf'},
  {id:'blum-560H2500B', brand:'Blum', sku:'560H2500B', source:'https://publications.blum.com/2026/catalogue/en/446/',
    name:'TANDEM BLUMOTION', nominalLength:250, drawerLength:240, depth:253, deduction:42, sideLimit:16,
    sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H2500B/left.dxf'},
  {id:'blum-560H2700B', brand:'Blum', sku:'560H2700B', source:'https://publications.blum.com/2026/catalogue/en/446/',
    name:'TANDEM BLUMOTION', nominalLength:270, drawerLength:260, depth:273, deduction:42, sideLimit:16,
    sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H2700B/left.dxf'},
  {id:'blum-560H5000B', brand:'Blum', sku:'560H5000B', source:'https://publications.blum.com/2026/catalogue/en/446/',
    name:'TANDEM BLUMOTION', nominalLength:500, drawerLength:490, depth:503, deduction:42, sideLimit:16,
    sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H5000B/left.dxf'},
  {id:'blum-560H3800B', brand:'Blum', sku:'560H3800B', source:'https://publications.blum.com/2026/catalogue/en/446/',
    name:'TANDEM BLUMOTION', nominalLength:380, drawerLength:370, depth:383, deduction:42, sideLimit:16,
    sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H3800B/left.dxf'},
  {id:'blum-560H3500B', brand:'Blum', sku:'560H3500B', source:'https://publications.blum.com/2026/catalogue/en/446/',
    name:'TANDEM BLUMOTION', nominalLength:350, drawerLength:340, depth:353, deduction:42, sideLimit:16,
    sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H3500B/left.dxf'},
  {id:'blum-560H4800B', brand:'Blum', sku:'560H4800B', source:'https://publications.blum.com/2026/catalogue/en/446/',
    name:'TANDEM BLUMOTION', nominalLength:480, drawerLength:470, depth:483, deduction:42, sideLimit:16,
    sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H4800B/left.dxf'},
  ...RUNNERS.map(([sku, drawerLength, depth]) => ({
    id: 'hafele-'+sku, brand:'Häfele', sku, name:sku.startsWith('433.03.77') ? 'Matrix Runner UM A push-to-open' : 'Matrix Runner UM A soft close',
    source:'https://files.hafele.co.uk/catalogfiles/www/20-1079.pdf',
    nominalLength:drawerLength, drawerLength, depth, deduction:49, sideLimit:19,
    sheet:'/hardware/hafele-433.03.754/installation.pdf', cad:sku.startsWith('433.03.77') ? '' : '/hardware/hafele-'+sku+'/'+sku+'.stp',
  })),
  {id:'blum-560H4500B', brand:'Blum', sku:'560H4500B', source:'https://swshardware.com/products/tandem-full-extension-runner-plus-blumot', name:'TANDEM BLUMOTION', nominalLength:450, drawerLength:440, depth:453, deduction:42, sideLimit:16, sheet:'/hardware/blum-560H4500B/installation.pdf', cad:'/hardware/blum-560H4500B/runner-L.dxf'},
  {id:'hafele-433.03.005', brand:'Häfele', sku:'433.03.005', source:'https://hafeleshop.kz/CAD_docs', name:'Matrix Runner UM A25 partial extension', nominalLength:450, drawerLength:450, depth:468, deduction:42, sideLimit:16, sheet:'/hardware/hafele-433.03.005/installation.pdf', cad:'/hardware/hafele-433.03.005/433_03_005.stp'},
  {id:'hafele-433.03.754', brand:'Häfele', sku:'433.03.754', source:'https://www.hafele.co.uk/en/product/-/43303754/', name:'Matrix Runner UM A soft close', nominalLength:450, drawerLength:450, depth:468, deduction:49, sideLimit:19, sheet:'/hardware/hafele-433.03.754/installation.pdf', cad:'/hardware/hafele-433.03.754/433_03_754.stp'},
];

export function runnerUsesMirroredPreview(sku: string): boolean {
  return sku === '560H4500B' || sku === '560H5200B';
}

export function hafeleBrazilRunnerDepth(sku: string): number | undefined {
  if (sku === '433.03.753' || sku === '433.03.773') return 438;
  if (sku === '433.03.755' || sku === '433.03.775') return 538;
}

export function runnerArticle(ref: {catalogItemId?: string; sku?: string|null; brand?: string|null}) {
  const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  return RUNNER_ARTICLES.find(r => ref.catalogItemId === 'built-in:'+r.id ||
    (ref.sku === r.sku && normalize(ref.brand ?? '') === normalize(r.brand)));
}

const hettichHingeSets = HETTICH_ONSYS_AND_SLIDE_ON.flatMap(({ name, kit, skus, drawing }) =>
  skus.map((sku, index) => ({
    id: 'built-in:hettich-' + sku,
    sku,
    name: 'Hettich ' + name + ' · ' + hettichHingeApplications[index],
    source: hettichIndiaCatalogue,
    drawing,
    drillingReference: 'TH52 family reference: Ø35 mm cup, 52 mm between fixing centres, 5.5 mm offset from the cup centreline, and 11.5 mm nominal cup depth. The exact kit still needs a confirmed cup setback, drilling depth and mounting-plate template.',
    reference: `TH52 · 105° · 14–25 mm shutters · ${hettichHingeCranks[index]} mm crank · supplied with ${kit}. Set code from the supplied Hettich price-list extract.`,
  })));

const previousHettichHingeSets = HETTICH_ONSYS_AND_SLIDE_ON.flatMap(({ name, previousSkus }) =>
  previousSkus.map((sku, index) => ({
    id: 'built-in:hettich-' + sku,
    sku,
    name: 'Hettich ' + name + ' · ' + hettichHingeApplications[index],
    source: hettichIndiaCatalogue,
    reference: 'Previously listed set code. Verify its cup pattern and plate against the purchased hardware.',
  })));

interface SupplierHinge {
  id: string;
  sku: string;
  name: string;
  source: string;
  reference?: string;
  drawing?: string | null;
  drillingReference?: string;
}

const SUPPLIER_HINGES: SupplierHinge[] = [
  ...hettichHingeSets,
  ...[
    ['ebco-hc1-i-m1','HC1-I-M1','Ebco Click-on overlay, 4-hole plate (pair)'],
    ['ebco-hc2-i-m1','HC2-I-M1','Ebco Click-on half overlay, 4-hole plate (pair)'],
    ['ebco-hc3-i-m1','HC3-I-M1','Ebco Click-on inset, 4-hole plate (pair)'],
    ['ozone-a4s-sc-c0-np','O-A4S-SC-C0-NP','Ozone soft-close screw-on full overlay, 4-hole plate'],
    ['ozone-b4s-sc-c8-np','O-B4S-SC-C8-NP','Ozone soft-close screw-on half overlay, 4-hole plate'],
].map(([id, sku, name]) => ({
    id: 'built-in:' + id, sku: sku!, name: name!,
    source: id!.startsWith('ebco-') ? 'https://www.ebco.in/ebco/click-on-hinge-i-4-hole-mounting-plate'
      : 'https://www.ozone.in/product/soft-close-furniture-hinge/soft-close-screwon-hinge-with-4-hole-mounting-plate',
  })),
];

export function supplierHingeArticle(catalogItemId?: string, sku?: string | null): SupplierHinge | undefined {
  return [...SUPPLIER_HINGES, ...previousHettichHingeSets]
    .find(item => item.id === catalogItemId || item.sku.toLowerCase() === sku?.trim().toLowerCase());
}

export const BUILTIN_SUPPLY_CATALOG: CatalogItem[] = [
  ...catalogueKitchenFittings.flatMap(([brand, category, family, articles]) =>
    articles.map(([skuCode, variant]) => supply(
      brand.toLowerCase() + '-' + skuCode.toLowerCase(), brand + ' ' + family + ' · ' + variant, category, 'hardware', {
        skuCode,
        description: (brand === 'Hettich' ? 'Hettich OEM Price List May 2026' : 'EBCO MRP June 2026') +
          ' · Catalogue reference. Confirm installation and drilling from the manufacturer drawings.',
      },
    )),
  ),
  ...[100, 150, 200].map(width => supply('bposc2-' + width, 'Ebco 2-tier wire bottle pull-out · ' + (width + 50) + ' mm cabinet', 'hw-bottle', 'hardware', {skuCode: 'BPOSC2-' + width})),
  supply('ozone-ok-bpo-sl50-grey', narrowTandem.label, 'hw-pullout', 'hardware', {skuCode: narrowTandem.sku, description: narrowTandem.source}),
  ...cornerProfiles.map(each => supply(each.sku.toLowerCase(), each.label, 'hw-corner', 'hardware', {skuCode: each.sku, description: each.source})),
  ...manufacturerMetalDrawers.map(({ id, profile }) => supply(id.slice(9), profile.brand + ' ' + profile.name, 'hw-slide', 'hardware', {skuCode: profile.sku, description: profile.source})),
  ...catalogueDrawerFamilies.flatMap(family => family.variants.map(({ sku, height, length }) =>
    supply(catalogueDrawerVariant(sku)!.id.slice('built-in:'.length), `${family.label} · H${height} × ${length} mm`,
      'hw-slide', 'hardware', { skuCode: sku, description: family.source }))),
  supply('ebco-pmds-s3-led-50', 'Ebco Pro-motion S3 50 LED accessory', 'hw-accessory', 'hardware', {
    skuCode: 'PMDS-S3-LED-50', description: 'https://www.ebco.in/livsmart?selectedItem=Drawer_Systems_%26_Accessories',
  }),
  ...drawerSystemFamilies.flatMap(family => family.market ? family.variants
    .filter(([, sku]) => !manufacturerMetalDrawers.some(item => item.profile.sku === sku))
    .map(([length, sku]) => supply('hettich-' + sku, family.label + ' · ' + length + ' mm', 'hw-slide', 'hardware', {
      skuCode: sku, description: 'https://shop.hettich.com/' + family.market + '/p/' + sku,
    })) : []),
  supply('578.4501m', 'Blum TANDEMBOX antaro M · 450 mm profiles', 'hw-slide', 'hardware', {skuCode: '578.4501M'}),
  ...['right', 'left'].map((side, index) => {
    const skuCode = index === 0 ? '541.32.450' : '541.32.451';
    return supply('lemans-' + skuCode, `Kesseböhmer LeMans II 50 · ${side} swing · champagne/maple · Häfele US`, 'hw-pullout', 'hardware', {
      skuCode, description: 'https://www.kesseboehmer.com/en/downloads/lemans',
    });
  }),
  ...SUPPLIER_HINGES.map(item => supply(item.id.slice('built-in:'.length), item.name, 'hw-hinge', 'hardware', {
    skuCode: item.sku, description: item.reference ? item.reference + ' ' + item.source : item.source,
  })),
  ...RUNNER_ARTICLES.map(r => supply(r.id, r.brand+' '+r.name+' '+r.nominalLength+' mm', 'hw-slide', 'hardware', {skuCode:r.sku})),
  supply('blum-t51-1700-left', 'Blum TANDEM locking device · left', 'hw-slide', 'hardware', { skuCode: 'T51.1700.04 L' }),
  supply('blum-t51-1700-right', 'Blum TANDEM locking device · right', 'hw-slide', 'hardware', { skuCode: 'T51.1700.04 R' }),
  ...SENSYS_CROSS_PLATES.map(({ sku, height }) =>
    supply('hettich-' + sku, 'Hettich Sensys cross mounting plate D' + height, 'hw-hinge', 'hardware', { skuCode: sku })),
  supply('hettich-9099540', 'Hettich Sensys 8657i 165° overlay', 'hw-hinge-special', 'hardware', { skuCode: '9099540' }),
  supply('hettich-9099550', 'Hettich Sensys 8657i 165° half overlay', 'hw-hinge-special', 'hardware', { skuCode: '9099550' }),
  ...SENSYS_HINGES.map(({ sku, application }) =>
    supply('hettich-' + sku, 'Hettich Sensys 8645i ' + application + ', screw-on TH 52', 'hw-hinge', 'hardware', {
      skuCode: sku, thumbnailUrl: '/hardware/hettich-' + sku + '/article.jpg',
    })),
  ...MANUFACTURER_LAMINATES.map(({ id, code, name, source, swatchUrl }) => {
    return supply(id, name, 'fin-laminate', 'finish', {
      skuCode: code, description: source, defaultFaceFinish: { front: name },
      ...(swatchUrl && { thumbnailUrl: swatchUrl }),
    });
  }),
  supply('hw-blum-110', 'Blum Clip-top 110° hinge', 'hw-hinge', 'hardware', { skuCode: 'BLUM-110' }),
  supply('hw-blum-170', 'Blum Clip-top 170° wide-angle', 'hw-hinge-special', 'hardware', {
    skuCode: 'BLUM-170',
  }),
  supply('hw-hett-165', 'Hettich Sensys 165° hinge', 'hw-hinge', 'hardware', { skuCode: 'HETT-165' }),
  supply('hw-tandem-450', 'Blum Tandembox 450 mm runner', 'hw-slide', 'hardware', { skuCode: 'TANDEM-450' }),
  supply('hw-metabox-500', 'Blum Metabox 500 mm drawer', 'hw-drawer-box', 'hardware', {
    skuCode: 'METABOX-500',
  }),
  supply('hw-handle-bar-128', 'Bar handle 128 mm SS', 'hw-handle', 'hardware', { skuCode: 'HDL-BAR-128' }),
  supply('hw-handle-knob-32', 'Knob 32 mm matte black', 'hw-handle', 'hardware', { skuCode: 'HDL-KNB-32' }),
  supply('hw-blum-clip-95', 'Blum Clip 95° hinge (inset)', 'hw-hinge', 'hardware', { skuCode: 'BLUM-95' }),
  supply('hw-hett-8645i', 'Hettich InnoTech 450 mm', 'hw-slide', 'hardware', { skuCode: 'HETT-8645' }),
  supply('hw-grass-nova', 'Grass Nova Pro 500 mm', 'hw-slide', 'hardware', { skuCode: 'GR-NOVA-500' }),
  supply('hw-salice-110', 'Salice Silentia+ 110°', 'hw-hinge', 'hardware', { skuCode: 'SAL-110' }),
  supply('hw-gola-profile', 'Gola C-profile 3 m', 'hw-profile', 'hardware', { skuCode: 'GOLA-C' }),
  supply('fin-lam-walnut', 'Egger H1180 ST37 Walnut', 'fin-laminate', 'finish', {
    skuCode: 'EG-H1180',
    defaultFaceFinish: { front: 'laminate-walnut' },
  }),
  supply('fin-lam-white', 'Egger W1100 ST9 White', 'fin-laminate', 'finish', {
    skuCode: 'EG-W1100',
    defaultFaceFinish: { front: 'laminate-white' },
  }),
  supply('fin-lam-grey', 'Merino 2109 SF Grey', 'fin-laminate', 'finish', { skuCode: 'MR-2109' }),
  supply('fin-acrylic-white', 'Acrylic high-gloss white', 'fin-acrylic', 'finish', { skuCode: 'ACR-WHT' }),
  supply('core-mdf-18', 'MDF 18 mm carcass', 'core-mdf', 'core', { skuCode: 'MDF-18' }),
  supply('core-bwr-16', 'BWR plywood 16 mm', 'core-plywood', 'core', { skuCode: 'BWR-16' }),
  supply('shutter-shaker', 'Shaker shutter profile', 'shutter-profile', 'shutter', {
    defaultDoorStyle: 'shaker',
  }),
  supply('shutter-slab', 'Slab shutter profile', 'shutter-profile', 'shutter', { defaultDoorStyle: 'slab' }),
  supply('shutter-sys-hinged', 'Hinged shutter system (clip-top)', 'shutter-system', 'hardware', {
    skuCode: 'SYS-HINGED',
  }),
  supply('shutter-sys-sliding', 'Sliding shutter system (track + profile)', 'shutter-system', 'hardware', {
    skuCode: 'SYS-SLIDING',
  }),
];

export const SHUTTER_SYSTEM_SKUS = [
  { sku: 'SYS-HINGED', label: 'Hinged (clip-top)' },
  { sku: 'SYS-SLIDING', label: 'Sliding (track + profile)' },
] as const;

export function isBuiltInHinge(catalogItemId?: string, sku?: string | null): boolean {
  if (SENSYS_CROSS_PLATES.some(plate => catalogItemId === 'built-in:hettich-' + plate.sku || sku === plate.sku)) return false;
  if (supplierHingeArticle(catalogItemId, sku)) return true;
  return BUILTIN_SUPPLY_CATALOG.some(item => (item.subCategory === 'hw-hinge' || item.subCategory === 'hw-hinge-special') &&
    /^built-in:(hettich-|ebco-|ozone-)/.test(item.id ?? '') &&
    (item.id === catalogItemId || (!!sku && item.skuCode?.toLowerCase() === sku.trim().toLowerCase())));
}
