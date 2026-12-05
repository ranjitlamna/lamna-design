import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { projectStateToScene } from '../src/services/blender-renderer.js';
import { DEFAULT_LAYERS, DesignStateSchema, type Module } from '@lamna/types';
import { resolveCabinetStack } from '@lamna/parametric';

const output = path.resolve(process.argv[2] ?? 'uploads/vray-kitchen-benchmark');
const pt = (x: number, y: number) => ({ x, y });
const outline = (x: number, y: number, w: number, d: number) =>
  [pt(x, y), pt(x + w, y), pt(x + w, y + d), pt(x, y + d)];
const oak = 'Natural Oak';
const white = 'White Laminate';
const baseModule = (id: string, x: number, y: number, overrides: Partial<Module>): Module =>
  ({ id, type: 'base', x, y, width: 600, height: 720, depth: 580, thick: 18,
    shelves: 1, drawers: 0, material: oak, ...overrides });
const prop = (id: string, slug: string, x: number, y: number, z = 0, orientation = 0, scale = 1) =>
  ({ id, catalogItemId: 'built-in:decor:' + slug, position: pt(x, y), z, orientation, scale });
const counterHeight = 930;
const stoneThickness = 55;
const baseDatum = resolveCabinetStack(baseModule('datum', 0, 0, {})).carcassBottomMm;
const baseHeight = counterHeight - stoneThickness - baseDatum;
const top = (id: string, x: number, y: number, w: number, d: number) =>
  ({ id, polygon: outline(x, y, w, d), topZ: counterHeight, thickness: stoneThickness, overhang: 20,
    edgeProfile: 'eased' as const, material: 'White Marble' });
const boundary = outline(0, 0, 6500, 5150);
const room = {
    id: 'kitchen', name: 'Daylight island kitchen', category: 'kitchen',
    walls: boundary.map((start, i) => ({ id: 'kitchen-w-' + ['n', 'e', 's', 'w'][i],
      start, end: boundary[(i + 1) % boundary.length]!, height: 2950, thickness: 120 })),
    windows: [1080, 2740, 4400].map((position, i) => ({
      id: 'garden-glass-' + i, wallId: 'kitchen-w-n', position, width: 1620, height: 2310, sillHeight: 100,
    })),
    falseCeiling: { enabled: true, dropMm: 125, color: '#ede7df', polygon: outline(0, 0, 2520, 5150) },
    lights: [[1120, 1350], [1120, 3100], [3450, 1050], [4900, 1050], [3450, 3200], [4900, 3200]].map(([x,y], i) => ({
      id: 'downlight-' + i, x: x!, y: y!, z: i < 2 ? 2824 : 2949, kind: 'recessed',
      style: 'cob-downlight', kelvin: 3500, lumens: 210, beamDeg: 65,
    })),
    modules: [
      ...[0, 1, 2].map(i => baseModule('back-base-' + i, 80, 4540 - i * 600, { height: baseHeight, orientation: 270 })),
      ...Array.from({ length: 6 }, (_, i) => baseModule('upper-' + i, 80, 4540 - i * 600, {
        type: 'wall', orientation: 270, mountBottomMm: i < 3 ? 1660 : 2150, height: i < 3 ? 1150 : 660, depth: 550,
      })),
      ...[0,1].map(i => baseModule('pantry-' + i, 80, 2135-i*600, {
        catalogItemId: 'built-in:cab:ktall-larder-600x2040x560-inf', height: 2138, orientation: 270 })),
      ...Array.from({ length: 4 }, (_, i) => baseModule('island-' + i, 1610, 4370-i*600, {
        height: baseHeight, depth: 750, material: white, orientation: 270,
        ...(i === 2 && { catalogItemId: 'built-in:cab:ksink-600x720x560', shelves: 0 }),
      })),
    ],
  worktops: [{ ...top('island-stone', 1550, 1910, 1080, 2520),
    cutouts: [Array.from({length: 72}, (_,i) => pt(1975+228*Math.cos(i*Math.PI/36), 2870+228*Math.sin(i*Math.PI/36)))],
  }, top('back-stone', 75, 2740, 635, 1800)],
  floorFinishId: 'oak', floorFinishName: oak,
  floorTilings: [{ id: 'terrace', polygon: outline(60,-1470,6300,1450), pattern: 'grid',
    tileWidth: 600,tileHeight: 600,grout: 4,color: '#a7a097',finish: 'matte' },
    { id: 'planks', polygon: outline(0, 0, 6500, 5150), pattern: 'running-bond',
    tileWidth: 1530, tileHeight: 168, rotation: 90, grout: 1.5, groutColor: '#60483b',
    surfaceMaterial: 'natural-oak', finish: 'satin', color: '#88684f' }],
  decor: [
    { ...prop('fridge', 'app-fridge-2d-l', 400, 2438, 12, 90), sizeFactors: { width: 1, depth: 1, height: 1.24 } },
    ...[2350,3550].map((y,i) => ({ ...prop('pendant-'+i, 'lt-pendant-bell', 2050, y, 1955),
      lamp: { on: true, lumens: 380, kelvin: 3000 } })),
    prop('sink', 'acc-inset-sink', 1975, 2870, counterHeight),
    prop('tap', 'studio-arched-mixer', 1975, 2698, counterHeight),
    ...[2490, 3530].map((y,i) => prop('stool-'+i, 'studio-saddle-counter-stool', 2700, y, 0, 270)),
    prop('dining', 'studio-ivory-oak-dining-table', 4550, 1390),
    ...[4000,5100].flatMap((x,i) => [prop('chair-near-'+i, 'studio-bentwood-dining-chair', x, 1960, 0, 180),
      prop('chair-far-'+i, 'studio-bentwood-dining-chair', x, 820)]),
    prop('planter', 'studio-potted-plant-01', 5570, -510, 0, 30, 1.25),
    prop('garden-pot', 'studio-potted-plant-02', 1770, -440, 0, 15),
    ...[2340,4730].map((x,i) => prop('terrace-rail-'+i, 'studio-courtyard-balustrade', x, -1330)),
    prop('flowers', 'studio-flowers-calendula-scan', 4650, 1350, 750),
    prop('linen', 'studio-linen-napkins', 4050, 1440, 750, 14, .65),
    prop('kettle', 'studio-vintage-electric-kettle', 410, 2940, counterHeight, 80),
    prop('serving', 'studio-carved-wooden-plate', 2110, 2160, counterHeight, 20, 1.3),
    prop('fruit-1', 'studio-food-apple-01', 2070, 2140, counterHeight+22),
    prop('fruit-2', 'studio-lemon', 2150, 2190, counterHeight+22, 60),
    prop('china', 'studio-tea-set-01', 2040, 3580, counterHeight, 84, .85),
  ],
};
const state = {
  designName: 'Island kitchen V-Ray benchmark', layers: DEFAULT_LAYERS, rooms: [room],
  camera: { pos: [4.03, 4.73, 1.45], target: [2.66, 1.05, 1.38], fovDeg: 61, keepVerticals: true },
  lighting: { timeOfDay: 'noon', hdri: 'courtyard.hdr', backdropHdri: 'courtyard.hdr', backdropExposure: 1.5,
    physicalWindowLight: true, hdriStrength: 1.2, exposure: 2.0, tone: 'balanced', cyclesDetail: true,
    whiteBalanceKelvin: 5000, whiteBalanceTint: 0,
    sun: { azimuthDeg: 158, elevationDeg: 28, strength: 1.8 }, sunDiameterDeg: 3 },
};

async function main() {
  DesignStateSchema.parse(state);
  const scene = projectStateToScene(JSON.stringify(state));
  for (const item of scene.rooms[0]?.furniture ?? []) {
    if (item.supplier) item.supplier.file = path.resolve(import.meta.dirname, '../../web/public/furniture', path.basename(item.supplier.url));
  }
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, 'design-state.json'), JSON.stringify(state, null, 2));
  await writeFile(path.join(output, 'scene.json'), JSON.stringify(scene));
}

void main();
