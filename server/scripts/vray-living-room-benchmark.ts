import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { customBodyMesh } from '@lamna/parametric';
import type { Module } from '@lamna/types';
import { projectStateToScene } from '../src/services/blender-renderer.js';

const output = path.resolve(process.argv[2] ?? 'uploads/vray-benchmark');
const point = (x: number, y: number) => ({ x, y });
const polygon = [point(0, 0), point(4200, 0), point(4200, 5200), point(0, 5200)];
function box(id: string, x: number, y: number, width: number, depth: number, height: number, bottom: number, material: string): Module {
  const body: Module = { id, type: 'massing', x, y, width, depth, height, thick: 18, shelves: 0, drawers: 0, material };
  return bottom === 0 ? body : { ...body, type: 'wall', mountBottomMm: bottom, importMeshGeometry: customBodyMesh(body) };
}
const prop = (id: string, catalogItemId: string, x: number, y: number, z: number, scale: number, orientation = 0) =>
  ({ id, catalogItemId: 'built-in:decor:' + catalogItemId, position: point(x, y), z, scale, orientation });
const stone = 'Grey Marble';
const white = 'White Laminate';
const black = 'Black Marble';
const state = {
  camera: { pos: [1.58, 4.05, 1.28], target: [1.58, 0, 1.28], fovDeg: 54 },
  lighting: { timeOfDay: 'noon', hdriStrength: 1.1, exposure: 1.6, tone: 'soft', sun: { strength: 0 } },
  rooms: [{
    id: 'vray-reference', name: 'V-Ray living room recreation',
    walls: polygon.map((start, i) => ({ id: 'wall-' + i, start, end: polygon[(i + 1) % 4], thickness: 120, height: 2950 })),
    windows: [{ id: 'key-window', wallId: 'wall-3', position: 1750, width: 2450, height: 2150, sillHeight: 300 }],
    doors: [],
    floorFinishId: 'walnut', floorFinishName: 'Natural Oak',
    floorTilings: [{ id: 'parquet', polygon, pattern: 'herringbone', tileWidth: 280, tileHeight: 70, grout: 1, color: '#806a55', surfaceMaterial: 'natural-oak' }],
    modules: [
      box('shelf-back', 300, 85, 980, 35, 2680, 0, white),
      ...[810, 1230, 1650, 2070, 2490].map((z, i) => box('shelf-' + i, 300, 90, 980, 335, 48, z, white)),
      box('shelf-left', 275, 80, 32, 335, 2538, 0, black),
      box('shelf-right', 1280, 80, 32, 335, 2538, 0, black),
      box('shelf-top', 275, 80, 1037, 335, 44, 2538, black),
      box('fireplace-left', 1530, 100, 160, 270, 1160, 0, stone),
      box('fireplace-right', 2770, 100, 160, 270, 1160, 0, stone),
      box('fireplace-top', 1530, 100, 1400, 270, 155, 1160, stone),
      box('fireplace-back', 1690, 90, 1080, 30, 1160, 0, black),
      box('firebox-left', 1690, 120, 140, 210, 1160, 0, black),
      box('firebox-right', 2630, 120, 140, 210, 1160, 0, black),
      box('firebox-top', 1830, 120, 800, 210, 240, 920, black),
      box('hearth', 1690, 100, 1080, 300, 30, 0, stone),
    ],
    decor: [
      prop('chair', 'studio-mid-century-lounge-chair', 1010, 990, 0, .76, -18),
      prop('stool', 'studio-wooden-stool-01', 2190, 690, 0, 1),
      prop('coffee-table', 'studio-gothic-coffee-table', 2830, 2310, 0, .82),
      prop('artwork', 'studio-framed-magnolias', 2220, 75, 1480, .83),
      prop('white-books', 'studio-book-encyclopedia-set-01', 610, 285, 858, .47),
      prop('dark-books', 'studio-book-encyclopedia-set-01', 610, 285, 1698, .47),
      prop('vase', 'studio-ceramic-vase-02', 1050, 255, 1698, .52),
      prop('table-book', 'studio-binder-notebook', 2530, 2120, 460, .60, 12),
    ],
  }],
};

async function main() {
  const scene = projectStateToScene(JSON.stringify(state));
  for (const item of scene.rooms[0]?.furniture ?? []) {
    if (item.supplier) item.supplier.file = path.resolve('../web/public/furniture', path.basename(item.supplier.url));
  }
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, 'design-state.json'), JSON.stringify(state, null, 2));
  await writeFile(path.join(output, 'scene.json'), JSON.stringify(scene));
}

void main();
