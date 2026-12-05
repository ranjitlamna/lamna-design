import type { DecorInstance } from '@lamna/types';
import { bedLinenMesh, type LinenMesh } from './bedLinen.js';
import { catalogFurnitureParts, furnitureModelFit, furnitureModelUrl, placedFurnitureModel, type FurniturePart } from './furniture.js';
import { velvetSofaHeight } from './velvetSofaHeight.js';
import { residentialSupportHeight } from './residentialSupport.js';
import { beddingAccessoryFeet, beddingFootprintSize } from './beddingAccessoryFeet.js';

/** Height in world millimetres on the scanned upholstery at a point on the plan. */
export function sofaSurfaceHeight(sofa: DecorInstance, x: number, z: number): number | undefined {
  if (sofa.catalogItemId.startsWith('built-in:decor:studio-sofa-')) return residentialSupportHeight(sofa,x,z);
  if (furnitureModelUrl(sofa) !== '/furniture/velvet-sofa.glb') return;
  const model = placedFurnitureModel(sofa);
  if (!model) return;
  const angle = sofa.orientation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const dx = x-sofa.position.x, dz = z-sofa.position.y;
  const u = (dx*cos-dz*sin)/(model.defaultWidth*sofa.scale*(sofa.sizeFactors?.width ?? 1))+.5;
  const v = (dx*sin+dz*cos)/(model.defaultDepth*sofa.scale*(sofa.sizeFactors?.depth ?? 1))+.5;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const lastRow = velvetSofaHeight.length - 1, lastCol = velvetSofaHeight[0]!.length - 1;
  const col = u*lastCol, row = v*lastRow;
  const i = Math.min(lastCol-1,Math.floor(col)), j = Math.min(lastRow-1,Math.floor(row));
  const heights = [velvetSofaHeight[j]![i]!, velvetSofaHeight[j]![i+1]!, velvetSofaHeight[j+1]![i]!, velvetSofaHeight[j+1]![i+1]!];
  const weights = [(1-col+i)*(1-row+j), (col-i)*(1-row+j), (1-col+i)*(row-j), (col-i)*(row-j)];
  let height=0, weight=0;
  heights.forEach((value,index) => { if (value >= 0) { height += value*weights[index]!; weight += weights[index]!; } });
  if (weight < .1) return;
  return sofa.z + height/weight/255*model.defaultHeight*sofa.scale*(sofa.sizeFactors?.height ?? 1);
}

type SurfaceHeight = (x: number, z: number) => number | undefined;

function highestSurface(surfaces: readonly SurfaceHeight[]): SurfaceHeight {
  return (x, z) => {
    let height: number | undefined;
    for (const surface of surfaces) {
      const top = surface(x, z);
      if (top !== undefined) height = height === undefined ? top : Math.max(height, top);
    }
    return height;
  };
}

function paddedBoxSurface(part: FurniturePart): SurfaceHeight {
  const [w, h, d] = part.size;
  const [cx, cy, cz] = part.center;
  const cos = Math.cos(part.yaw), sin = Math.sin(part.yaw);
  return (x, z) => {
    const dx = x - cx, dz = z - cz;
    if (Math.abs(cos * dx - sin * dz) <= w / 2 && Math.abs(cos * dz + sin * dx) <= d / 2) return cy + h / 2;
  };
}

function linenSurfaceHeight(part: FurniturePart, { positions, indices }: LinenMesh): SurfaceHeight {
  const [w, h, d] = part.size;
  const [cx, cy, cz] = part.center;
  const cos = Math.cos(part.yaw), sin = Math.sin(part.yaw);
  const bins = new Map<string, Array<readonly [number, number, number]>>();
  const bin = (value: number) => Math.floor(value / 64);
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3] as const;
    if (triangle.some(vertex => vertex >= positions.length / 2)) continue;
    const xs = triangle.map(vertex => positions[vertex]! * w);
    const zs = triangle.map(vertex => positions[vertex + 2]! * d);
    for (let x = bin(Math.min(...xs)); x <= bin(Math.max(...xs)); x++) {
      for (let z = bin(Math.min(...zs)); z <= bin(Math.max(...zs)); z++) {
        const key = `${x}:${z}`;
        const list = bins.get(key);
        if (list) list.push(triangle);
        else bins.set(key, [triangle]);
      }
    }
  }
  return (x: number, z: number) => {
    const dx = x - cx, dz = z - cz;
    const localX = cos * dx - sin * dz, localZ = sin * dx + cos * dz;
    let height: number | undefined;
    for (const [a, b, c] of bins.get(`${bin(localX)}:${bin(localZ)}`) ?? []) {
      const ax = positions[a]! * w, az = positions[a + 2]! * d;
      const bx = positions[b]! * w - ax, bz = positions[b + 2]! * d - az;
      const cx = positions[c]! * w - ax, cz = positions[c + 2]! * d - az;
      const determinant = bx * cz - bz * cx;
      if (Math.abs(determinant) < 1e-6) continue;
      const px = localX - ax, pz = localZ - az;
      const u = (px * cz - pz * cx) / determinant;
      const v = (bx * pz - bz * px) / determinant;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const candidate = cy + h * ((1 - u - v) * positions[a + 1]! + u * positions[b + 1]! + v * positions[c + 1]!);
      height = height === undefined ? candidate : Math.max(height, candidate);
    }
    return height;
  };
}

function layeredBedSurface(duvet: SurfaceHeight, decor: readonly DecorInstance[], includeThrows = false): SurfaceHeight {
  const layers = decor.flatMap(item => {
    if (placedFurnitureModel(item)?.decorKind !== 'art' || furnitureModelUrl(item)) return [];
    const cloth = catalogFurnitureParts(item).find(candidate =>
      candidate.linen === 'quilt' || (includeThrows && candidate.linen === 'throw'));
    if (!cloth?.linen) return [];
    const [x, y, z] = cloth.center;
    const support = duvet(x, z);
    if (support === undefined || Math.abs(support - (y + cloth.size[1] * .32)) >= 160) return [];
    // Sample the upper skin after the shared fitter has shaped this layer.
    const mesh = drapedLinenMesh(cloth, decor) ?? bedLinenMesh(cloth.linen);
    return [linenSurfaceHeight(cloth, mesh)];
  });
  return highestSurface([duvet, ...layers]);
}

function accessoryFootprint(item: DecorInstance): string | undefined {
  const slug = item.catalogItemId.replace(/^built-in:decor:/, '');
  const footprint = beddingAccessoryFeet.get(slug);
  if (footprint && furnitureModelUrl(item) === `/furniture/${slug}.glb`) return footprint;
}

export function canRestOnBedding(item: DecorInstance): boolean {
  return accessoryFootprint(item) !== undefined;
}

/** Seat bundled soft furnishings on the visible layers of a procedural bed. */
export function beddingAccessoryElevation(item: DecorInstance, decor: readonly DecorInstance[]): number | undefined {
  const footprint = accessoryFootprint(item);
  if (!footprint) return;
  const fit = furnitureModelFit(item);
  if (!fit) return;
  const angle = item.orientation * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const points = atob(footprint);
  const last = beddingFootprintSize - 1;
  for (const bed of decor) {
    if (placedFurnitureModel(bed)?.decorKind !== 'bed' || furnitureModelUrl(bed)) continue;
    const parts = catalogFurnitureParts(bed);
    const duvet = parts.find(part => part.linen === 'duvet');
    const layers = parts.flatMap(part => part.linen === 'pillow'
      ? [linenSurfaceHeight(part, bedLinenMesh('pillow'))]
      : part.beddingSupport || part.finish === 'mattress-ticking' ? [paddedBoxSurface(part)] : []);
    const fixedBed = highestSurface(layers);
    const duvetSurface = duvet ? linenSurfaceHeight(duvet, bedLinenMesh('duvet')) : undefined;
    const surface = duvetSurface ? highestSurface([fixedBed, duvetSurface]) : fixedBed;
    if (surface(item.position.x, item.position.y) === undefined) continue;
    const upper = duvetSurface ? highestSurface([fixedBed, layeredBedSurface(duvetSurface, decor, true)]) : fixedBed;
    let highest = -Infinity, supported = 0, footprintSamples = 0;
    for (let i = 0; i < points.length; i++) {
      const value = points.charCodeAt(i);
      if (!value) continue;
      footprintSamples++;
      const x = ((i % beddingFootprintSize) / last - .5) * fit.width;
      const z = (Math.floor(i / beddingFootprintSize) / last - .5) * fit.depth;
      const top = upper(item.position.x + x * cos + z * sin, item.position.y + z * cos - x * sin);
      if (top === undefined) continue;
      supported++;
      highest = Math.max(highest, top - (value - 1) / 254 * fit.height);
    }
    if (supported / footprintSamples >= .55) return Math.max(0, Math.ceil(highest + 1));
  }
}

/** Preserve the folds while allowing the cloth to rest on furniture. */
export function drapedLinenMesh(part: FurniturePart, decor: readonly DecorInstance[]): LinenMesh | undefined {
  if (part.linen !== 'throw' && part.linen !== 'quilt' && part.linen !== 'cushion') return;
  const [cx,cy,cz] = part.center, [w,h,d] = part.size;
  const cushion = part.linen === 'cushion';
  const intendedHeight = cushion ? cy - h / 2 : cy + h * .32;
  let surface: SurfaceHeight | undefined;
  let layeredThrow = false;
  for (const item of decor) {
    const seat = sofaSurfaceHeight(item, cx, cz);
    if (seat !== undefined && Math.abs(seat - intendedHeight) < 160) {
      surface = (x, z) => sofaSurfaceHeight(item, x, z);
      break;
    }
    if (cushion || placedFurnitureModel(item)?.decorKind !== 'bed' || furnitureModelUrl(item)) continue;
    const duvet = catalogFurnitureParts(item).find(candidate => candidate.linen === 'duvet');
    if (!duvet || Math.abs(duvet.center[1] + duvet.size[1] * .32 - intendedHeight) >= 160) continue;
    const heightAt = linenSurfaceHeight(duvet, bedLinenMesh('duvet'));
    if (heightAt(cx, cz) !== undefined) {
      layeredThrow = part.linen === 'throw';
      surface = layeredThrow ? layeredBedSurface(heightAt, decor) : heightAt;
      break;
    }
  }
  if (!surface) return;
  const mesh = bedLinenMesh(part.linen), positions = mesh.positions.slice();
  const cos = Math.cos(part.yaw), sin = Math.sin(part.yaw);
  if (cushion) {
    // Compress the underside against the seat, blending back into the padded body.
    for (let i=0; i<positions.length; i+=3) {
      const height = positions[i+1]! + .5;
      const weight = Math.max(0, 1 - height / .28) ** 2;
      if (!weight) continue;
      const x = positions[i]!*w, z = positions[i+2]!*d;
      const seat = surface(cx+cos*x+sin*z, cz+cos*z-sin*x);
      if (seat !== undefined) positions[i+1] = positions[i+1]! + weight * Math.max(-.18, Math.min(.22, (seat-cy+h/2)/h));
    }
    return { ...mesh, positions };
  }
  const bottomSkinStart = positions.length/2;
  const radius = Math.min(18, Math.max(w/(mesh.columns-1),d/(mesh.rows-1))*.6);
  for (let i=0;i<bottomSkinStart;i+=3) {
    const x = positions[i]!*w, z = positions[i+2]!*d;
    const wx = cx+cos*x+sin*z, wz = cz+cos*z-sin*x;
    let top = surface(wx,wz);
    if (top === undefined) continue;
    // A cloth triangle spans several millimetres. Check its footprint too, so a
    // narrow welt between vertices cannot appear through an otherwise fitted throw.
    for (const [ox,oz] of [[-radius,0],[radius,0],[0,-radius],[0,radius]] as const) {
      top = Math.max(top, surface(wx+ox, wz+oz) ?? top);
    }
    const original = positions[i+1]!;
    const skinThickness = original - positions[i+1+bottomSkinStart]!;
    const foldClearance = Math.max(0, original - .26) * h * (layeredThrow ? .12 : .52);
    const clearance = skinThickness*h + 2 + foldClearance;
    const delta = (top+clearance-cy)/h-original;
    const lift = part.linen === 'throw' ? delta : Math.max(0,delta);
    positions[i+1] = original+lift;
    positions[i+1+bottomSkinStart] = positions[i+1+bottomSkinStart]!+lift;
  }
  if (layeredThrow) {
    // Sparse fabric vertices can straddle a narrow ridge in the quilt. Check
    // the projected triangle footprint before tensioning the mesh.
    const lowerY = (index: number) => positions[index + bottomSkinStart + 1]!;
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const a = mesh.indices[i]! * 3, b = mesh.indices[i + 1]! * 3, c = mesh.indices[i + 2]! * 3;
      if (Math.max(a, b, c) >= bottomSkinStart) continue;
      let lift = 0;
      const steps = 8;
      for (let j = 0; j <= steps; j++) for (let k = 0; k <= steps - j; k++) {
        const u = j / steps, v = k / steps, t = 1 - u - v;
        const x = (positions[a]! * t + positions[b]! * u + positions[c]! * v) * w;
        const z = (positions[a + 2]! * t + positions[b + 2]! * u + positions[c + 2]! * v) * d;
        const support = surface(cx + cos * x + sin * z, cz + cos * z - sin * x);
        if (support === undefined) continue;
        const actual = lowerY(a) * t + lowerY(b) * u + lowerY(c) * v;
        lift = Math.max(lift, (support + 2 - cy) / h - actual);
      }
      if (lift <= 0) continue;
      for (const vertex of [a, b, c]) {
        positions[vertex + 1] = positions[vertex + 1]! + lift;
        positions[vertex + bottomSkinStart + 1] = lowerY(vertex) + lift;
      }
    }
  }
  // Carry the tension over an armrest or the edge of a cushion. Without this pass
  // adjacent vertices can fall straight to their original height and cut through the sofa.
  const relax = (a: number, b: number) => {
    const dx = (positions[a]!-positions[b]!)*w, dz = (positions[a+2]!-positions[b+2]!)*d;
    const slope = part.linen === 'throw' ? 2.4 : 1.55;
    const lift = positions[b+1]! - slope*Math.hypot(dx,dz)/h - positions[a+1]!;
    if (lift > 0) {
      positions[a+1] = positions[a+1]!+lift;
      positions[a+1+bottomSkinStart] = positions[a+1+bottomSkinStart]!+lift;
    }
  };
  for (let sweep=0; sweep<2; sweep++) {
    for (let i=0;i<mesh.indices.length;i+=3) {
      const a=mesh.indices[i]!*3, b=mesh.indices[i+1]!*3, c=mesh.indices[i+2]!*3;
      if (Math.max(a,b,c) >= bottomSkinStart) continue;
      relax(b,a); relax(c,b); relax(a,c);
    }
    for (let i=mesh.indices.length-3;i>=0;i-=3) {
      const a=mesh.indices[i]!*3, b=mesh.indices[i+1]!*3, c=mesh.indices[i+2]!*3;
      if (Math.max(a,b,c) >= bottomSkinStart) continue;
      relax(c,a); relax(b,c); relax(a,b);
    }
  }
  return { ...mesh, positions };
}
