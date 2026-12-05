/** Native design fixture for comparing four easily confused catalog silhouettes. */
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { DEFAULT_LAYERS, DesignStateSchema } from '@lamna/types';
import { projectStateToScene } from '../../src/services/blender-renderer.js';

const rect = (x: number, y: number, w: number, d: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + d },
  { x, y: y + d },
];
const ring = rect(0, 0, 5200, 4800);
const prop = (id: string, slug: string, x: number, y: number, z: number) => ({
  id,
  catalogItemId: 'built-in:decor:' + slug,
  position: { x, y },
  z,
  orientation: 0,
  scale: 1,
});
const plinth = (id: string, x: number, w: number, h: number) => ({
  id,
  type: 'massing',
  x,
  y: 580,
  width: w,
  height: h,
  depth: 700,
  thick: 18,
  shelves: 0,
  drawers: 0,
  material: 'Natural Oak',
});
const state = {
  designName: 'Kitchen appliance identification',
  layers: DEFAULT_LAYERS,
  camera: { pos: [2.8, 4.59, 1.44], target: [2.15, 0.9, 1.0], fovDeg: 52, keepVerticals: true },
  lighting: {
    timeOfDay: 'noon',
    hdri: 'courtyard.hdr',
    hdriStrength: 1.6,
    exposure: 1.5,
    physicalWindowLight: true,
    sun: { azimuthDeg: 235, elevationDeg: 32, strength: 1.5 },
    tone: 'balanced',
  },
  rooms: [
    {
      id: 'gallery',
      name: 'Appliance lineup',
      walls: ring.map((start, i) => ({
        id: 'w' + i,
        start,
        end: ring[(i + 1) % 4],
        height: 2900,
        thickness: 120,
      })),
      windows: [
        { id: 'left', wallId: 'w3', position: 600, width: 2900, height: 2400, sillHeight: 250 },
        { id: 'behind-camera', wallId: 'w2', position: 200, width: 4500, height: 2400, sillHeight: 250 },
      ],
      modules: [plinth('stack-base', 740, 650, 520), plinth('coffee-base', 1510, 750, 915)],
      decor: [
        prop('oven', 'app-oven-built', 1065, 953, 520),
        prop('microwave', 'app-mw-built', 1065, 1043, 1120),
        prop('espresso', 'collection-espresso-2-0-0', 1880, 960, 915),
        prop('fridge', 'collection-bottom-2-0-0', 2890, 900, 0),
      ],
    },
  ],
};
DesignStateSchema.parse(state);
const output = path.resolve(import.meta.dirname, '../../uploads/kitchen-appliance-lineup');
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'design-state.json'), JSON.stringify(state, null, 2));
await writeFile(path.join(output, 'scene.json'), JSON.stringify(projectStateToScene(JSON.stringify(state))));
