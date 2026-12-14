import type { CatalogItem } from '@lamna/types';
import { floralModels } from './floralModels.js';
import { scannedCalendula } from './scannedCalendula.js';
import { botanicalModels } from './botanicalModels.js';
import { residentialCollections } from './residentialFurniture.js';

type Mount = 'floor' | 'surface' | 'ceiling' | 'wall';
type Model = [slug: string, name: string, width: number, depth: number, height: number];
interface Collection { category: string; mount: Mount; kind: NonNullable<CatalogItem['decorKind']>; models: Model[] }

// Millimetres measured from the transformed mesh bounds. IDs are independent of display names.
const collections: Collection[] = [
  { category: 'decor-outdoor', mount: 'floor', kind: 'art', models: [
    ['studio-courtyard-balustrade', 'Glass terrace balustrade', 2385, 85, 1072],
  ] },
  { category: 'appliance-sanitary', mount: 'surface', kind: 'art', models: [
    ['studio-arched-mixer', 'Arched kitchen mixer · satin chrome', 84, 251, 409],
  ] },
  { category: 'decor-art', mount: 'wall', kind: 'art', models: [
    ['studio-framed-orchid', 'Framed Cattleya Orchid and Three Hummingbirds', 960, 32, 743],
    ['studio-framed-magnolias', 'Framed Giant Magnolias', 960, 32, 613],
    ['studio-framed-marshes', 'Framed Sunlight and Shadow', 1180, 32, 567],
  ] },
  { category: 'decor-flowers', mount: 'surface', kind: 'plant', models: [
    ['studio-flowers-ivory-rose', 'Ivory garden rose in a celadon vase', 150, 104, 295],
    ['studio-flowers-two-garden-roses', 'Coral and ivory roses in a charcoal bud vase', 114, 111, 271],
  ] },
  { category: 'decor-flowers', mount: 'surface', kind: 'plant', models: [scannedCalendula, ...botanicalModels, ...floralModels] },
  ...residentialCollections,
  { category: 'decor-objects', mount: 'surface', kind: 'art', models: [
    ['studio-hanging-linen-shirt', 'Hanging linen shirt · stone', 665, 152, 729],
    ['studio-hanging-cardigan', 'Hanging merino cardigan', 632, 157, 759],
    ['studio-hanging-wool-coat', 'Hanging wool coat', 631, 148, 989],
    ['studio-hanging-pleated-skirt', 'Hanging pleated wool skirt', 541, 109, 850],
    ["studio-brass-candleholders", "Brass candleholders", 1053, 365, 835],
    ["studio-wooden-candlestick", "Wooden candlestick", 97, 99, 220],
    ["studio-bronze-ray-statue", "Bronze ray statue", 707, 536, 590],
    ["studio-bronze-shark-statue", "Bronze shark statue", 352, 760, 432],
    ["studio-bronze-whale-statue", "Bronze whale statue", 932, 1366, 1073],
    ["studio-carved-wooden-elephant", "Carved wooden elephant", 109, 58, 96],
    ["studio-horse-statue-01", "Horse statue", 164, 108, 220],
    ["studio-marble-bust-01", "Marble bust", 272, 300, 515],
    ["studio-lambis-shell", "Lambis shell", 139, 75, 47],
    ["studio-concrete-cat-statue", "Concrete cat statue", 153, 250, 283],
  ] },
  { category: 'decor-vessels', mount: 'surface', kind: 'art', models: [
    ["studio-antique-ceramic-vase-01", "Antique ceramic vase", 255, 255, 440],
    ["studio-ceramic-vase-01", "White ceramic bud vase", 204, 204, 400],
    ["studio-ceramic-vase-02", "White ceramic jar vase", 218, 218, 309],
    ["studio-ceramic-vase-03", "Porcelain square column vase", 112, 112, 414],
    ["studio-ceramic-vase-04", "White handled pitcher vase", 181, 181, 342],
    ["studio-brass-vase-01", "Brass trumpet vase", 227, 227, 692],
    ["studio-brass-vase-02", "Slender long-neck brass vase", 210, 210, 529],
    ["studio-brass-vase-03", "Brass urn vase", 83, 83, 200],
    ["studio-brass-vase-04", "Hammered brass pitcher vase", 82, 61, 170],
    ["studio-ceramic-pot", "Ceramic pot", 656, 502, 372],
    ["studio-fluted-glass-vase", "Fluted glass vase", 148, 146, 235],
  ] },
  { category: 'decor-tableware', mount: 'surface', kind: 'art', models: [
    ["studio-carved-wooden-plate", "Carved wooden plate", 272, 269, 38],
    ["studio-wooden-bowl-01", "Live-edge wooden bowl", 313, 309, 94],
    ["studio-wooden-bowl-02", "Deep carved serving bowl", 131, 125, 73],
    ["studio-brass-goblets", "Brass goblets", 453, 298, 273],
    ["studio-table-stemware", "Clear stemware and tumbler", 187, 170, 180],
    ["studio-brass-pan-01", "Brass pan", 191, 450, 53],
    ["studio-brass-pot-01", "Lidded brass cooking pot", 302, 302, 291],
    ["studio-brass-pot-02", "Open brass serving pot", 367, 302, 109],
    ["studio-jug-01", "Floral ceramic jug", 275, 168, 211],
    ["studio-metal-jug", "Metal milk churn", 197, 195, 288],
    ["studio-pot-enamel-01", "Pot enamel", 263, 180, 178],
    ["studio-tea-set-01", "Tea set", 918, 484, 165],
    ["studio-vintage-electric-kettle", "Vintage electric kettle", 321, 249, 305],
    ["studio-wine-bottles-01", "Wine bottles", 676, 81, 331],
  ] },
  { category: 'decor-produce', mount: 'surface', kind: 'art', models: [
    ["studio-food-apple-01", "Apple", 98, 96, 85],
    ["studio-food-avocado-01", "Avocado", 95, 95, 143],
    ["studio-food-ginger-01", "Ginger", 240, 147, 575],
    ["studio-food-kiwi-01", "Kiwi", 70, 69, 90],
    ["studio-food-lime-01", "Lime", 60, 61, 75],
    ["studio-food-lychee-01", "Lychee", 41, 42, 51],
    ["studio-food-pears-asian-01", "Pears asian", 126, 167, 71],
    ["studio-food-pomegranate-01", "Pomegranate", 114, 115, 115],
    ["studio-lemon", "Lemon", 69, 68, 95],
    ["studio-yellow-onion", "Yellow onion", 72, 69, 86],
  ] },
  { category: 'decor-study', mount: 'surface', kind: 'art', models: [
    ["studio-binder-notebook", "Binder notebook", 584, 200, 25],
    ["studio-book-encyclopedia-set-01", "Book encyclopedia set", 551, 163, 237],
    ["studio-chess-set", "Chess set", 553, 553, 112],
    ["studio-sungka-board", "Sungka board", 140, 601, 35],
    ["studio-sungka-board-02", "Carved sungka game board", 932, 176, 26],
    ["studio-magnifying-glass-01", "Magnifying glass", 132, 27, 272],
    ["studio-alarm-clock-01", "Alarm clock", 132, 67, 174],
    ["studio-mantel-clock-01", "Mantel clock", 342, 126, 160],
    ["studio-standing-picture-frame-01", "Black tabletop photo frame", 100, 201, 250],
    ["studio-standing-picture-frame-02", "White tabletop photo frame", 102, 217, 266],
  ] },
  { category: 'decor-bath', mount: 'surface', kind: 'art', models: [
    ["studio-rubber-duck-toy", "Rubber duck toy", 214, 300, 286],
  ] },
  { category: 'decor-storage', mount: 'surface', kind: 'art', models: [
    ["studio-wicker-basket-01", "Rectangular wicker basket", 383, 295, 117],
    ["studio-wicker-basket-02", "Wicker hamper with lid", 347, 254, 200],
    ["studio-upright-vintage-suitcase", "Upright vintage suitcase", 694, 239, 568],
  ] },
  { category: 'decor-storage', mount: 'floor', kind: 'art', models: [
    ["studio-vintage-suitcase", "Vintage suitcase", 1608, 239, 568],
    ["studio-industrial-storage-cart", "Industrial storage cart", 1603, 1103, 1377],
    ["studio-coffeecart-01", "Coffee cart", 2168, 1073, 1718],
    ["studio-standing-chalkboard-01", "A-frame chalkboard", 920, 759, 1509],
  ] },
  { category: 'decor-storage', mount: 'surface', kind: 'art', models: [
    ["studio-multi-cleaner-bottle", "Multi cleaner bottle", 88, 90, 229],
    ["studio-plastic-bottle-gallon", "Plastic bottle gallon", 166, 126, 274],
    ["studio-bleach-bottle", "Bleach bottle", 88, 61, 294],
  ] },
  { category: 'decor-plants', mount: 'floor', kind: 'plant', models: [
    ["studio-potted-plant-01", "Leafy plant in pedestal pot", 587, 634, 1350],
    ['studio-potted-olive-tree', 'Olive tree in an ivory planter', 1140, 1168, 2086],
    ['studio-ground-planted-olive', 'Ground-planted olive', 1140, 1168, 1702],
    ["studio-potted-plant-02", "Arrowhead plant in round pot", 701, 657, 841],
    ["studio-planter-box-01", "Short timber trough planter", 913, 414, 425],
    ["studio-planter-box-02", "Long timber trough planter", 1252, 467, 453],
    ["studio-planter-box-03", "Raised timber planter", 914, 656, 855],
  ] },
  { category: 'decor-plants', mount: 'surface', kind: 'plant', models: [
    ["studio-planter-pot-clay", "Planter pot clay", 266, 263, 222],
  ] },
  { category: 'decor-outdoor', mount: 'floor', kind: 'art', models: [
    ["studio-garden-gnome", "Garden gnome", 258, 210, 599],
    ["studio-outdoor-table-chair-set-01", "Outdoor table chair set", 742, 1717, 859],
    ["studio-wooden-picnic-table", "Wooden picnic table", 2241, 3022, 746],
    ["studio-painted-wooden-bench", "Painted wooden bench", 1165, 497, 889],
  ] },
  { category: 'decor-lighting', mount: 'ceiling', kind: 'art', models: [
    ['studio-frosted-dome-pendant', 'Frosted dome pendant', 432, 432, 952],
    ['studio-woven-rattan-pendant', 'Woven rattan pendant', 453, 453, 863],
    ["studio-chandelier-03", "Ornate multi-arm chandelier", 780, 785, 1041],
    ["studio-chinese-chandelier", "Painted lantern chandelier", 878, 879, 748],
    ["studio-brass-diya-lantern", "Brass diya lantern", 123, 123, 381],
  ] },
  { category: 'decor-lighting', mount: 'surface', kind: 'art', models: [
    ["studio-vintage-oil-lamp", "Vintage oil lamp", 220, 220, 802],
  ] },
  { category: 'decor-seating', mount: 'floor', kind: 'chair', models: [
    ['studio-bentwood-dining-chair', 'Bentwood oak dining chair', 494, 442, 830],
    ['studio-oak-linen-dining-chair', 'Oak dining chair with linen seat', 500, 580, 890],
    ['studio-wire-shell-chair', 'Molded shell chair with wire base', 458, 436, 810],
    ['studio-saddle-counter-stool', 'Oak counter stool · saddle seat', 428, 418, 786],
    ["studio-gallinera-chair", "Gallinera chair", 581, 604, 1034],
    ["studio-mid-century-lounge-chair", "Mid century lounge chair", 1009, 1190, 1169],
    ["studio-modern-arm-chair-01", "Modern arm chair", 820, 987, 1023],
    ["studio-folding-wooden-stool", "Folding wooden stool", 528, 547, 442],
    ["studio-bar-chair-round-01", "Bar chair round", 483, 486, 751],
    ["studio-wooden-stool-01", "Round turned-leg stool", 425, 442, 437],
    ["studio-wooden-stool-02", "Rustic wooden footstool", 265, 183, 182],
    ["studio-metal-stool-01", "Metal bar stool with footrest", 352, 355, 883],
    ["studio-metal-stool-02", "Tubular steel low stool", 448, 473, 458],
    ["studio-metal-stool-03", "Green steel stool with back", 461, 471, 1023],
    ["studio-chinese-stool", "Chinese stool", 599, 506, 631],
    ["studio-ottoman-01", "Ottoman", 885, 621, 624],
    ['studio-pleated-linen-ottoman', 'Pleated linen ottoman', 640, 640, 453],
    ["studio-rockingchair-01", "Timber rocking chair", 708, 833, 995],
  ] },
  { category: 'decor-tables', mount: 'floor', kind: 'dining', models: [
    ['studio-ivory-oak-dining-table', 'Ivory dining table · splayed oak legs', 1800, 880, 750],
    ["studio-gothic-coffee-table", "Gothic coffee table", 1443, 1443, 559],
    ["studio-industrial-coffee-table", "Industrial coffee table", 778, 758, 638],
    ["studio-coffee-table-round-01", "Coffee table round", 1301, 1301, 491],
    ["studio-clear-glass-coffee-table", "Clear glass coffee table", 1180, 640, 445],
    ['studio-oak-plinth-coffee-table', 'Oak plinth coffee table', 1180, 650, 330],
    ["studio-round-wooden-table-01", "Round pedestal table", 1399, 1399, 1005],
    ["studio-round-wooden-table-02", "Round cabinet-base table", 796, 796, 746],
    ["studio-side-table-01", "Side table", 550, 450, 551],
    ["studio-side-table-tall-01", "Side table tall", 384, 384, 761],
    ["studio-small-wooden-table-01", "Small wooden table", 916, 440, 533],
    ["studio-chinese-tea-table", "Chinese tea table", 841, 836, 499],
  ] },
  { category: 'decor-textiles', mount: 'surface', kind: 'art', models: [
    ["studio-channel-lumbar", "Channel-stitched lumbar pillow", 620, 300, 145],
    ["studio-quilted-euro", "Sage quilted euro pillow", 530, 530, 159],
    ["studio-leaning-linen-pillow", "Leaning linen pillow", 640, 291, 315],
    ["studio-linen-bolster", "Piped linen bolster", 184, 542, 184],
    ["studio-round-tufted-cushion", "Round button-tufted cushion", 530, 530, 140],
    ["studio-layered-bed-pillows", "Layered guest bed pillows", 640, 390, 222],
    ["studio-linen-napkins", "Folded dinner napkins", 430, 280, 128],
    ["studio-quilt-stack", "Folded quilt stack", 536, 340, 177],
  ] },
  { category: 'decor-bath', mount: 'surface', kind: 'art', models: [
    ["studio-guest-towels", "Folded guest towels", 320, 220, 112],
    ["studio-towel-rolls", "Rolled spa towel pyramid", 230, 273, 199],
    ["studio-soap-dish", "Bar soap on slatted dish", 160, 100, 60],
    ["studio-pump-bottle", "Ceramic pump dispenser", 92, 92, 188],
    ["studio-brush-cup", "Toothbrushes in stoneware cup", 80, 80, 200],
    ["studio-tissue-box", "Oak tissue box", 210, 115, 147],
    ["studio-vanity-jars", "Lidded vanity canisters", 170, 84, 122],
    ["studio-reed-diffuser", "Glass reed diffuser", 61, 61, 196],
  ] },
  { category: 'decor-objects', mount: 'surface', kind: 'art', models: [
    ["studio-tealight-trio", "Brass tealights on a tray", 265, 150, 54],
    ["studio-puja-thali", "Puja thali with diya bowls and incense", 212, 212, 101],
    ["studio-puja-bell", "Brass puja handbell", 90, 90, 124],
  ] },
];

export const studioProps = collections.flatMap(({ category, mount, kind, models }) =>
  models.map(([slug, name, width, depth, height]) => ({
    id: 'built-in:decor:' + slug, slug, name, width, depth, height, category, mount, kind,
  })));

export const studioPropById = new Map(studioProps.map(model => [model.id, model]));
