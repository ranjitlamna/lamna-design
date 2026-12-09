import type { DecorInstance } from '@lamna/types';
import { residentialCollections, roundedSofaAssetSlug } from './residentialFurniture.js';
import { gridDepth, gridWidth, residentialSurfaces } from './residentialSurfaces.js';
import { sofaGridDepth, sofaGridWidth, sofaSurfaces } from './sofaSurfaces.js';

const bounds = new Map(residentialCollections.flatMap(collection => collection.models)
  .map(([slug, , width, depth, height]) => [slug, { width, depth, height }] as const));
const decoded = new Map<string, string>();

/** Interpolate elevations sampled from the actual bundled furniture meshes. */
export function residentialSupportHeight(instance: DecorInstance, x: number, z: number) {
  const slug = instance.catalogItemId.replace(/^built-in:decor:/, '');
  const size = bounds.get(slug);
  if (!size || instance.catalogModel?.modelUrl) return;
  const angle = instance.orientation * Math.PI / 180;
  const dx = x - instance.position.x, dz = z - instance.position.y;
  const width = size.width * instance.scale * (instance.sizeFactors?.width ?? 1);
  const depth = size.depth * instance.scale * (instance.sizeFactors?.depth ?? 1);
  const u = (dx * Math.cos(angle) - dz * Math.sin(angle)) / width + .5;
  const v = (dx * Math.sin(angle) + dz * Math.cos(angle)) / depth + .5;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const surface = instance.sofaArmShape === 'rounded' ? roundedSofaAssetSlug(slug) ?? slug : slug;
  const denseData = sofaSurfaces.get(surface);
  const columns = denseData ? sofaGridWidth : gridWidth;
  const rows = denseData ? sofaGridDepth : gridDepth;
  const key = denseData ? 'dense:' + surface : surface;
  let heights = decoded.get(key);
  if (!heights) {
    const data = denseData ?? residentialSurfaces.get(surface);
    if (!data) return;
    heights = atob(data);
    decoded.set(key, heights);
  }
  const col = u * (columns - 1), row = v * (rows - 1);
  const left = Math.min(columns - 2, Math.floor(col));
  const back = Math.min(rows - 2, Math.floor(row));
  let sum = 0, total = 0;
  for (const dy of [0, 1]) for (const dx of [0, 1]) {
    const index = (back + dy) * columns + left + dx;
    const value = denseData
      ? heights.charCodeAt(2 * index) + 256 * heights.charCodeAt(2 * index + 1)
      : heights.charCodeAt(index);
    if (!value) continue;
    const weight = (dx ? col - left : 1 - col + left) * (dy ? row - back : 1 - row + back);
    sum += value * weight;
    total += weight;
  }
  if (total < .5) return;
  const fraction = sum / total / (denseData ? 65535 : 255);
  return instance.z + fraction * size.height * instance.scale * (instance.sizeFactors?.height ?? 1);
}
