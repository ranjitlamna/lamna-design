import { SUPPLIER_SUPPORT_COLUMNS, SUPPLIER_SUPPORT_ROWS, type DecorInstance } from '@lamna/types';
import { bedLinenMesh, type LinenMesh } from './bedLinen.js';
import { catalogFurnitureParts, furnitureModelFit, furnitureModelUrl, placedFurnitureModel, type FurniturePart } from './furniture.js';
import { velvetSofaHeight } from './velvetSofaHeight.js';
import { residentialSupportHeight } from './residentialSupport.js';
import { beddingAccessoryFeet, beddingFootprintSize } from './beddingAccessoryFeet.js';

const supplierSurfaces = new WeakMap<NonNullable<DecorInstance['catalogModel']>, string>();
function decodedSupplierSurface(model: NonNullable<DecorInstance['catalogModel']>, grid: string) {
  const cached = supplierSurfaces.get(model);
  if (cached !== undefined) return cached;
  const decoded = atob(grid);
  supplierSurfaces.set(model, decoded);
  return decoded;
}

/** Height in world millimetres on the scanned upholstery at a point on the plan. */
export function sofaSurfaceHeight(sofa: DecorInstance, x: number, z: number): number | undefined {
  if (sofa.catalogItemId.startsWith('built-in:decor:studio-sofa-')) return residentialSupportHeight(sofa,x,z);
  const imported = sofa.catalogModel?.decorKind === 'sofa' ? sofa.catalogModel.supplierSupportGrid : undefined;
  if (!imported && furnitureModelUrl(sofa) !== '/furniture/velvet-sofa.glb') return;
  const model = placedFurnitureModel(sofa);
  if (!model) return;
  const angle = sofa.orientation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const dx = x-sofa.position.x, dz = z-sofa.position.y;
  const u = (dx*cos-dz*sin)/(model.defaultWidth*sofa.scale*(sofa.sizeFactors?.width ?? 1))+.5;
  const v = (dx*sin+dz*cos)/(model.defaultDepth*sofa.scale*(sofa.sizeFactors?.depth ?? 1))+.5;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const lastRow = (imported ? SUPPLIER_SUPPORT_ROWS : velvetSofaHeight.length) - 1;
  const lastCol = (imported ? SUPPLIER_SUPPORT_COLUMNS : velvetSofaHeight[0]!.length) - 1;
  const col = u*lastCol, row = v*lastRow;
  const i = Math.min(lastCol-1,Math.floor(col)), j = Math.min(lastRow-1,Math.floor(row));
  const values = imported ? decodedSupplierSurface(sofa.catalogModel!, imported) : undefined;
  const sample = (x: number, z: number) => {
    if (!values) return velvetSofaHeight[z]![x]!;
    const index = 2 * (z * SUPPLIER_SUPPORT_COLUMNS + x);
    return (values.charCodeAt(index) + 256 * values.charCodeAt(index + 1)) || -1;
  };
  const heights = [sample(i, j), sample(i + 1, j), sample(i, j + 1), sample(i + 1, j + 1)];
  const weights = [(1-col+i)*(1-row+j), (col-i)*(1-row+j), (1-col+i)*(row-j), (col-i)*(row-j)];
  let height=0, weight=0;
  heights.forEach((value,index) => { if (value >= 0) { height += value*weights[index]!; weight += weights[index]!; } });
  if (weight < .1) return;
  return sofa.z + height/weight/(imported ? 65535 : 255)*model.defaultHeight*sofa.scale*(sofa.sizeFactors?.height ?? 1);
}

const ottomanDrapeProfile = [[0, 453], [.65, 452.5], [.8, 450], [.9, 447], [.96, 444], [1, 438], [1.032, 433]] as const;

/** Cushion profile measured on the bundled ottoman, with a bridge over the rolled edge. */
function ottomanDrapeSurfaceHeight(item: DecorInstance, x: number, z: number): number | undefined {
  if (item.catalogItemId !== 'built-in:decor:studio-pleated-linen-ottoman' || item.catalogModel?.modelUrl) return;
  const fit = furnitureModelFit(item);
  if (!fit) return;
  const angle = item.orientation * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const dx = x - item.position.x, dz = z - item.position.y;
  const radius = Math.hypot(2 * (c * dx - s * dz) / fit.width, 2 * (s * dx + c * dz) / fit.depth);
  if (radius > 1.032) return;
  // The outer allowance lets a woven edge bridge the rolled cushion seam.
  const rings = ottomanDrapeProfile;
  const upperIndex = Math.max(1, rings.findIndex(([position]) => radius <= position));
  const [innerRadius, innerHeight] = rings[upperIndex - 1]!;
  const [outerRadius, outerHeight] = rings[upperIndex]!;
  const fraction = (radius - innerRadius) / (outerRadius - innerRadius);
  return fit.bottom + (innerHeight + fraction * (outerHeight - innerHeight)) * fit.height / 453;
}

type SurfaceHeight = (x: number, z: number) => number | undefined;

function freeHemFlute(along: number, phase: number): number {
  return 9 * Math.sin(along / 24 + phase + .48 * Math.sin(along / 117))
    + 4 * Math.sin(along / 46 - phase);
}

function sampledBedSurface(bed: DecorInstance): SurfaceHeight | undefined {
  if (!bed.catalogItemId.startsWith('built-in:decor:studio-bed-') || bed.catalogModel?.modelUrl) return;
  return (x, z) => residentialSupportHeight(bed, x, z, true);
}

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
  if (item.catalogModel?.modelUrl) return;
  const match = furnitureModelUrl(item)?.match(/^\/furniture\/([\w-]+)\.glb$/);
  if (match?.[1]) return beddingAccessoryFeet.get(match[1]);
}

export function canRestOnBedding(item: DecorInstance): boolean {
  return accessoryFootprint(item) !== undefined;
}

/** Seat bundled soft furnishings on either authored or sampled bedding. */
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
    if (placedFurnitureModel(bed)?.decorKind !== 'bed') continue;
    const sampled = sampledBedSurface(bed);
    if (!sampled && furnitureModelUrl(bed)) continue;
    const parts = sampled ? [] : catalogFurnitureParts(bed);
    const duvet = parts.find(part => part.linen === 'duvet' || part.linen === 'relaxed-duvet');
    const layers = parts.flatMap(part => part.linen === 'pillow'
      ? [linenSurfaceHeight(part, bedLinenMesh('pillow'))]
      : part.beddingSupport || part.finish === 'mattress-ticking' ? [paddedBoxSurface(part)] : []);
    const fixedBed = highestSurface(layers);
    const duvetSurface = sampled ?? (duvet ? linenSurfaceHeight(duvet, bedLinenMesh(duvet.linen!)) : undefined);
    const surface = duvetSurface ? highestSurface([fixedBed, duvetSurface]) : fixedBed;
    if (surface(item.position.x, item.position.y) === undefined) continue;
    const upper = duvetSurface ? highestSurface([fixedBed, layeredBedSurface(duvetSurface, decor, true)]) : fixedBed;
    let highest = -Infinity, supported = 0, footprintSamples = 0;
    for (let i = 0; i < points.length / 2; i++) {
      const value = points.charCodeAt(2 * i) + 256 * points.charCodeAt(2 * i + 1);
      if (!value) continue;
      footprintSamples++;
      const x = ((i % beddingFootprintSize) / last - .5) * fit.width;
      const z = (Math.floor(i / beddingFootprintSize) / last - .5) * fit.depth;
      const top = upper(item.position.x + x * cos + z * sin, item.position.y + z * cos - x * sin);
      if (top === undefined) continue;
      supported++;
      highest = Math.max(highest, top - (value - 1) / 65534 * fit.height);
    }
    // Round upwards to tenths of a millimetre after allowing for mesh sampling.
    if (supported / footprintSamples >= .55) return Math.max(0, Math.ceil((highest + .5) * 10) / 10);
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
  let roundSeat = false;
  let bedSurface: SurfaceHeight | undefined;
  let hangingFootprint: { halfWidth: number; halfDepth: number; x: number; y: number; yaw: number } | undefined;
  for (const item of decor) {
    const ottoman = part.linen === 'throw' && part.beddingDrape === 'hanging'
      ? ottomanDrapeSurfaceHeight(item, cx, cz) : undefined;
    const seat = ottoman ?? sofaSurfaceHeight(item, cx, cz);
    if (seat !== undefined && Math.abs(seat - intendedHeight) < 160) {
      roundSeat = ottoman !== undefined;
      surface = roundSeat ? (x, z) => ottomanDrapeSurfaceHeight(item, x, z)
        : (x, z) => sofaSurfaceHeight(item, x, z);
      if (part.linen === 'throw' && part.beddingDrape === 'hanging') {
        const fit = furnitureModelFit(item);
        if (fit) hangingFootprint = {
          halfWidth: fit.width / 2,
          halfDepth: fit.depth / 2,
          x: item.position.x,
          y: item.position.y,
          yaw: item.orientation * Math.PI / 180,
        };
      }
      break;
    }
    const model = placedFurnitureModel(item);
    if (cushion || model?.decorKind !== 'bed') continue;
    const sampled = sampledBedSurface(item);
    if (!sampled && furnitureModelUrl(item)) continue;
    const duvet = sampled ? undefined : catalogFurnitureParts(item)
      .find(candidate => candidate.linen === 'duvet' || candidate.linen === 'relaxed-duvet');
    const heightAt = sampled ?? (duvet ? linenSurfaceHeight(duvet, bedLinenMesh(duvet.linen!)) : undefined);
    if (!heightAt) continue;
    const supportHeight = duvet ? duvet.center[1] + duvet.size[1] * .32 : heightAt(cx, cz);
    if (supportHeight !== undefined && Math.abs(supportHeight - intendedHeight) < 160 && heightAt(cx, cz) !== undefined) {
      bedSurface = heightAt;
      layeredThrow = part.linen === 'throw';
      surface = layeredThrow ? layeredBedSurface(heightAt, decor) : heightAt;
      if (part.beddingDrape === 'hanging') {
        hangingFootprint = {
          halfWidth: model.defaultWidth * item.scale * (item.sizeFactors?.width ?? 1) / 2,
          halfDepth: model.defaultDepth * item.scale * (item.sizeFactors?.depth ?? 1) / 2,
          x: item.position.x,
          y: item.position.y,
          yaw: item.orientation * Math.PI / 180,
        };
      }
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
  const hanging = new Map<number, number>();
  const radius = Math.min(18, Math.max(w/(mesh.columns-1),d/(mesh.rows-1))*.6);
  for (let i=0;i<bottomSkinStart;i+=3) {
    const x = positions[i]!*w, z = positions[i+2]!*d;
    const wx = cx+cos*x+sin*z, wz = cz+cos*z-sin*x;
    let top = surface(wx,wz);
    if (top === undefined) {
      // The built-in hem is shallow. Unsupported fabric falls
      // from the edge of its last support, with room for the furniture frame.
      if (bedSurface || hangingFootprint) {
        const supportAt = bedSurface ?? surface;
        let inside = 0;
        let outside = 1;
        let edge = supportAt(cx, cz)!;
        for (let step = 0; step < 8; step++) {
          const t = (inside + outside) / 2;
          const height = supportAt(cx + t * (wx - cx), cz + t * (wz - cz));
          if (height === undefined) outside = t;
          else {
            inside = t;
            edge = height;
          }
        }
        const distance = Math.hypot(x, z);
        const overhang = (1 - inside) * distance;
        const thickness = (positions[i+1]! - positions[i+1+bottomSkinStart]!) * h;
        // Bend the unsupported length around the furniture before it hangs.
        // Keeping its full horizontal span as well as its drop stretches the
        // mesh into a rigid-looking ramp.
        const bending = Math.max(0, overhang - radius);
        let fall = bending * .95;
        if (hangingFootprint) {
          const c = Math.cos(hangingFootprint.yaw), s = Math.sin(hangingFootprint.yaw);
          const deltaX = cx - hangingFootprint.x, deltaY = cz - hangingFootprint.y;
          const fromX = c * deltaX - s * deltaY, fromZ = s * deltaX + c * deltaY;
          const stepX = c * (wx - cx) - s * (wz - cz), stepZ = s * (wx - cx) + c * (wz - cz);
          const exitX = stepX === 0 ? Infinity : (Math.sign(stepX) * hangingFootprint.halfWidth - fromX) / stepX;
          const exitZ = stepZ === 0 ? Infinity : (Math.sign(stepZ) * hangingFootprint.halfDepth - fromZ) / stepZ;
          // The duvet's sampled top can end before the frame. Keep the
          // vertical skirt outside the frame, even over a rounded corner.
          const furnitureExit = roundSeat ? inside : Math.max(inside, Math.min(exitX, exitZ));
          const bendRadius = roundSeat ? 27 : bedSurface ? 34 : 52;
          const freeLength = Math.max(0, (1 - furnitureExit) * distance - radius);
          const angle = Math.min(Math.PI / 2, freeLength / bendRadius);
          fall = bendRadius * (1 - Math.cos(angle)) + Math.max(0, freeLength - bendRadius * angle);
          const floorRun = Math.max(0, fall - edge + 2);
          const horizontal = furnitureExit * distance + radius + bendRadius * Math.sin(angle) + floorRun;
          if (distance > 0 && horizontal < distance) {
            hanging.set(i, Math.max(0, angle - floorRun / bendRadius));
            const scale = horizontal / distance;
            for (const skin of [i, i + bottomSkinStart]) {
              positions[skin] = positions[skin]! * scale;
              positions[skin+2] = positions[skin+2]! * scale;
            }
          }
        }
        const clearance = Math.max(thickness + 2, edge - fall + thickness + 2);
        const drop = Math.min(0, (clearance - cy) / h - positions[i+1]!);
        positions[i+1] = positions[i+1]! + drop;
        positions[i+1+bottomSkinStart] = positions[i+1+bottomSkinStart]! + drop;
      }
      continue;
    }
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
  // A bed throw spans a broader, continuous surface. Spread the lift over more
  // vertices so the transition to an unsupported edge does not form a sharp kink.
  const slope = layeredThrow ? 1.35 : part.linen === 'throw' ? 2.4 : 1.55;
  const sweeps = layeredThrow || (hangingFootprint && !bedSurface) ? 5 : 2;
  const relax = (a: number, b: number) => {
    // The free hem may hang vertically. Tension across the supporting surface
    // must not flatten successive rows of that hanging section.
    const hangingEdge = hanging.has(a) && hanging.has(b);
    if (hangingEdge && bedSurface) return;
    const dx = (positions[a]!-positions[b]!)*w, dz = (positions[a+2]!-positions[b+2]!)*d;
    let allowedRise = slope * Math.hypot(dx, dz);
    if (hangingEdge) {
      // A curved sofa arm can stop supporting one row before its neighbour.
      // Bound the drop across those rows using the fabric's original length.
      const flatX = (mesh.positions[a]! - mesh.positions[b]!) * w;
      const flatZ = (mesh.positions[a+2]! - mesh.positions[b+2]!) * d;
      allowedRise = 1.15 * Math.hypot(flatX, flatZ);
    }
    const lift = positions[b+1]! - allowedRise/h - positions[a+1]!;
    if (lift > 0) {
      positions[a+1] = positions[a+1]!+lift;
      positions[a+1+bottomSkinStart] = positions[a+1+bottomSkinStart]!+lift;
    }
  };
  for (let sweep=0; sweep<sweeps; sweep++) {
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
  // Separate the two skins along the hanging fabric. A vertical separation
  // is tangent to the skirt and lets the two surfaces cut through each other.
  for (const [i, angle] of hanging) {
    if (angle === 0) continue;
    const x = positions[i]! * w;
    const z = positions[i+2]! * d;
    const distance = Math.hypot(x, z);
    if (distance === 0) continue;
    // Open shallow flutes toward the free hem. Use the original cloth
    // coordinates so folds continue through the bend and around the corner.
    const u = mesh.positions[i]! * w;
    const v = mesh.positions[i+2]! * d;
    const taper = Math.sin(angle) ** 2;
    const sideWeight = x * x / (distance * distance);
    const hem = taper * (sideWeight * freeHemFlute(v, .65) + (1 - sideWeight) * freeHemFlute(u, -.85));
    // Offset the small corrugations outward to clear the bed frame.
    const drape = (hem + 13 * taper) / distance;
    for (const skin of [i, i + bottomSkinStart]) {
      positions[skin] = x * (1 + drape) / w;
      positions[skin + 2] = z * (1 + drape) / d;
    }
    const bottom = positions[i+1+bottomSkinStart]!;
    const thickness = (positions[i+1]! - bottom) * h;
    const radial = thickness * Math.sin(angle) / distance;
    positions[i] = positions[i]! + x * radial / w;
    positions[i+1] = bottom + thickness * Math.cos(angle) / h;
    positions[i+2] = positions[i+2]! + z * radial / d;
  }
  return { ...mesh, positions };
}
