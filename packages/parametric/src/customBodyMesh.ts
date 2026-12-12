import earcut from 'earcut';
import type { Module, Worktop } from '@lamna/types';

export type CustomBodyMesh = NonNullable<Module['importMeshGeometry']>;
export type RenderBodyMesh = CustomBodyMesh & {
  uv?: number[];
  cornerNormals?: number[];
  cornerUvMetres?: number[];
  localFinishSampleMm?: Module['massingFinishRepeat'];
  worktopFinishUv?: number[];
};

export function supportsMassingFinishRepeat(mod: Module): boolean {
  return mod.type === 'massing' && !!mod.localMaterialId && !mod.outerLaminate && !mod.importMeshGeometry;
}

export function massingFinishWorktops(mod: Module, worktops: readonly Worktop[] = []): Worktop[] {
  if (!supportsMassingFinishRepeat(mod)) return [];
  return worktops.filter(worktop => !worktop.hidden && worktop.materialId === mod.localMaterialId);
}

export function linkedMassingWorktop(mod: Module, worktops?: readonly Worktop[]): Worktop | undefined {
  if (!mod.massingFinishWorktopId) return undefined;
  return massingFinishWorktops(mod, worktops).find(worktop => worktop.id === mod.massingFinishWorktopId);
}

/** Unfold the modeled face into the worktop plan using the same finish sample. */
export function projectMassingWorktopFinish(
  { positions, index }: RenderBodyMesh, centerMm: readonly [number, number, number],
  worktop: Pick<Worktop, 'topZ' | 'finishRotationDeg' | 'finishRepeat'>,
): number[] {
  const angle = (worktop.finishRotationDeg ?? 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const width = (worktop.finishRepeat?.widthMm ?? 1000) / 1000;
  const height = (worktop.finishRepeat?.heightMm ?? 1000) / 1000;
  const centerX = centerMm[0] / 1000, centerZ = centerMm[2] / 1000;
  const topRelativeToCenter = (worktop.topZ - centerMm[1]) / 1000;
  const values: number[] = [];
  const cornerCount = index?.length ?? positions.length / 3;
  for (let corner = 0; corner < cornerCount; corner += 3) {
    const a = (index?.[corner] ?? corner) * 3;
    const b = (index?.[corner + 1] ?? corner + 1) * 3;
    const c = (index?.[corner + 2] ?? corner + 2) * 3;
    const abX = positions[b]! - positions[a]!, abY = positions[b + 1]! - positions[a + 1]!, abZ = positions[b + 2]! - positions[a + 2]!;
    const acX = positions[c]! - positions[a]!, acY = positions[c + 1]! - positions[a + 1]!, acZ = positions[c + 2]! - positions[a + 2]!;
    const nx = abY * acZ - abZ * acY;
    const ny = abZ * acX - abX * acZ;
    const nz = abX * acY - abY * acX;
    const normalLength = Math.hypot(nx, ny, nz) || 1;
    for (const vertex of [a, b, c]) {
      const offset = (topRelativeToCenter - positions[vertex + 1]!) / normalLength;
      const x = centerX + positions[vertex]! + offset * nx;
      const z = centerZ + positions[vertex + 2]! + offset * nz;
      values.push((x * cos + z * sin) / width, (z * cos - x * sin) / height);
    }
  }
  return values;
}

export function customBodyStockVeneer(mod: Module): 'oak' | 'walnut' | undefined {
  if (mod.outerLaminate || mod.localMaterialId || (mod.type !== 'massing' && !mod.importMeshGeometry)) return undefined;
  const name = typeof mod.material === 'string' ? mod.material.trim().toLowerCase() : '';
  if (name === 'natural oak') return 'oak';
  if (name === 'walnut veneer') return 'walnut';
}

export function customBodySmoothAngle(mod: Module): number | undefined {
  return mod.importMeshSmoothAngleDeg ?? (mod.type === 'massing' && !mod.importMeshGeometry && customBodyStockVeneer(mod) ? 20 : undefined);
}

/** Keep veneer along the span of long horizontal casework, and upright on surrounds. */
export function customBodyVeneerUvMetres(mod: Module, body: RenderBodyMesh): number[] {
  const metres = body.cornerUvMetres ?? customBodyCornerUvMetres(body);
  const direction = mod.type === 'massing' && customBodyStockVeneer(mod) === 'oak'
    ? mod.massingOakGrainDirection
    : undefined;
  const horizontal = direction === undefined
    ? mod.width >= 2 * Math.max(mod.height, mod.depth)
    : direction === 'horizontal';
  if (!horizontal) return metres;
  const rotated = new Array<number>(metres.length);
  for (let i = 0; i < metres.length; i += 2) {
    rotated[i] = -metres[i + 1]!;
    rotated[i + 1] = metres[i]!;
  }
  return rotated;
}

/** Project each triangle in body-local metres so its finish follows the object when rotated. */
export function customBodyCornerUvMetres({ positions, index }: CustomBodyMesh): number[] {
  const count = index?.length ?? positions.length / 3;
  const coordinates: number[] = [];
  for (let first = 0; first < count; first += 3) {
    const [a, b, c] = [0, 1, 2].map(i => (index?.[first + i] ?? first + i) * 3);
    const [ux, uy, uz] = [0, 1, 2].map(i => positions[b! + i]! - positions[a! + i]!);
    const [vx, vy, vz] = [0, 1, 2].map(i => positions[c! + i]! - positions[a! + i]!);
    const nx = uy! * vz! - uz! * vy!, ny = uz! * vx! - ux! * vz!, nz = ux! * vy! - uy! * vx!;
    const horizontal = Math.abs(ny) >= Math.max(Math.abs(nx), Math.abs(nz));
    const facingZ = Math.abs(nz) >= Math.abs(nx);
    const u = horizontal || facingZ ? 0 : 2;
    const v = horizontal ? 2 : 1;
    const sign = horizontal ? -Math.sign(ny) : facingZ ? Math.sign(nz) : -Math.sign(nx);
    for (const vertex of [a!, b!, c!]) coordinates.push(positions[vertex + u]! * (horizontal ? 1 : sign || 1),
      positions[vertex + v]! * (horizontal ? sign || 1 : 1));
  }
  return coordinates;
}

/** One normal per triangle corner. Smooth across paired edges below the crease angle. */
export function meshCornerNormals({ positions, index }: CustomBodyMesh, angleDeg: number): number[] {
  const count = index?.length ?? positions.length / 3;
  const threshold = Math.cos(angleDeg * Math.PI / 180) - 1e-9;
  const vertexIds = new Map<string, number>();
  const vertices = Array.from({ length: positions.length / 3 }, (_, vertex) => {
    const i = vertex * 3;
    const key = [0, 1, 2].map(axis => Math.round(positions[i + axis]! * 1e6)).join(',');
    if (!vertexIds.has(key)) vertexIds.set(key, vertexIds.size);
    return vertexIds.get(key)!;
  });
  const cornerVertex = (corner: number) => index?.[corner] ?? corner;
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const edges = new Map<string, [number, number, number, number] | null>();
  const seams: Array<[number, number, number, number, string]> = [];
  const faces: number[][] = [];
  for (let first = 0; first < count; first += 3) {
    const [a, b, c] = [0, 1, 2].map(i => cornerVertex(first + i) * 3);
    const u = [0, 1, 2].map(i => positions[b! + i]! - positions[a! + i]!);
    const v = [0, 1, 2].map(i => positions[c! + i]! - positions[a! + i]!);
    const face = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const length = Math.hypot(...face);
    faces.push(length ? face.map(axis => axis / length) : face);
    if (!length) continue;
    for (let side = 0; side < 3; side++) {
      const start = first + side, end = first + (side + 1) % 3;
      const from = vertices[cornerVertex(start)]!, to = vertices[cornerVertex(end)]!;
      const key = from < to ? from + ':' + to : to + ':' + from;
      const prior = edges.get(key);
      if (prior === undefined) {
        edges.set(key, [start, end, from, to]);
      } else if (prior) {
        if (prior[2] === to && prior[3] === from) seams.push([prior[0], prior[1], start, end, key]);
        edges.set(key, null);
      } else {
        // A third incident face makes this edge ambiguous.
        edges.set(key + ':nonmanifold', null);
      }
    }
  }
  for (const [a, b, c, d, key] of seams) {
    if (edges.has(key + ':nonmanifold')) continue;
    const left = faces[Math.floor(a / 3)]!, right = faces[Math.floor(c / 3)]!;
    if (left.reduce((dot, axis, i) => dot + axis * right[i]!, 0) < threshold) continue;
    parent[root(a)] = root(d);
    parent[root(b)] = root(c);
  }
  const sums = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    const face = faces[Math.floor(i / 3)]!, offset = root(i) * 3;
    for (let axis = 0; axis < 3; axis++) sums[offset + axis] = sums[offset + axis]! + face[axis]!;
  }
  const normals = new Array<number>(count * 3);
  for (let i = 0; i < count; i++) {
    const offset = root(i) * 3;
    const length = Math.hypot(sums[offset]!, sums[offset + 1]!, sums[offset + 2]!);
    const face = faces[Math.floor(i / 3)]!;
    for (let axis = 0; axis < 3; axis++)
      normals[i * 3 + axis] = length > 1e-12 ? sums[offset + axis]! / length : face[axis]!;
  }
  return normals;
}

/** An extrudable box outline with a row of bevelled vertical channels on +Z. */
export function groovedMassingProfile(width: number, depth: number): Module['massingProfile'] {
  if (width < 100 || depth < 12) return undefined;
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const count = Math.min(40, Math.max(3, Math.floor(width / 32) - 1));
  const pitch = width / (count + 1);
  const halfOpening = Math.min(7, pitch / 4);
  const halfBottom = halfOpening - 2.5;
  const uvPoints = [
    { u: -halfWidth, v: -halfDepth },
    { u: halfWidth, v: -halfDepth },
    { u: halfWidth, v: halfDepth },
  ];
  for (let index = count; index > 0; index--) {
    const centre = -halfWidth + index * pitch;
    uvPoints.push(
      { u: centre + halfOpening, v: halfDepth },
      { u: centre + halfBottom, v: halfDepth - 4 },
      { u: centre - halfBottom, v: halfDepth - 4 },
      { u: centre - halfOpening, v: halfDepth },
    );
  }
  uvPoints.push({ u: -halfWidth, v: halfDepth });
  return { kind: 'polygon', uvPoints };
}

/** Keep an interior flat face even after a panel is resized. */
export function massingEdgeRadiusLimit(mod: Module): number {
  if (mod.type !== 'massing' || mod.massingProfile || mod.importMeshGeometry) return 0;
  return Math.max(0, Math.min(30, .45 * Math.min(mod.width, mod.height, mod.depth)));
}

function roundedBodyMesh(mod: Module, radiusMm: number): RenderBodyMesh {
  const halfSize = [mod.width / 2000, mod.height / 2000, mod.depth / 2000];
  const radius = radiusMm / 1000;
  const inset = halfSize.map(size => size - radius);
  const divisions = 4;
  const grid = halfSize.map((size, axis) => {
    const edge = Array.from({ length: divisions + 1 }, (_, step) => size - radius * step / divisions);
    edge[divisions] = inset[axis]!;
    return [...edge.map(value => -value), ...edge.reverse()];
  });
  const rowLength = grid[0]!.length;
  const positions: number[] = [];
  const vertexNormals: number[][] = [];
  const index: number[] = [];

  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const side of [-1, 1]) {
      const start = positions.length / 3;
      for (const y of grid[v]!) {
        for (const x of grid[u]!) {
          const point = [0, 0, 0];
          point[axis] = side * halfSize[axis]!;
          point[u] = x;
          point[v] = y;
          const core = point.map((value, i) => Math.max(-inset[i]!, Math.min(inset[i]!, value)));
          const offset = point.map((value, i) => value - core[i]!);
          const distance = Math.hypot(...offset);
          const normal = offset.map(value => value / distance);
          positions.push(...core.map((value, i) => value + radius * normal[i]!));
          vertexNormals.push(normal);
        }
      }
      for (let row = 0; row < rowLength - 1; row++) {
        for (let column = 0; column < rowLength - 1; column++) {
          const a = start + row * rowLength + column;
          const b = a + 1, c = b + rowLength, d = a + rowLength;
          if (side > 0) index.push(a, b, c, a, c, d);
          else index.push(a, c, b, a, d, c);
        }
      }
    }
  }

  return { positions, index, cornerNormals: index.flatMap(vertex => vertexNormals[vertex]!) };
}

/** Module-local metres in the editor's Y-up frame. The profile is drawn in plan X/Z. */
export function customBodyMesh(mod: Module): RenderBodyMesh | undefined {
  if (mod.importMeshGeometry) return mod.importMeshGeometry;
  if (mod.type !== 'massing') return undefined;
  const radius = Math.min(mod.massingEdgeRadiusMm ?? 0, massingEdgeRadiusLimit(mod));
  if (radius > 0) return roundedBodyMesh(mod, radius);
  const halfW = mod.width / 2;
  const halfD = mod.depth / 2;
  const profile = mod.massingProfile?.uvPoints;
  const outline = profile && profile.length >= 3 ? profile : [
    { u: -halfW, v: -halfD }, { u: halfW, v: -halfD },
    { u: halfW, v: halfD }, { u: -halfW, v: halfD },
  ];
  return extrudePlanMesh(outline, mod.height, undefined, !!mod.outerLaminate || !!customBodyStockVeneer(mod));
}

/** A vertical prism from a centre-relative X/Z outline and height in millimetres. */
export function extrudePlanMesh(
  outline: ReadonlyArray<{ u: number; v: number }>,
  height: number,
  uvFrame?: { width: number; depth: number; rotation: number },
  wrapCurvedLaminate = false,
): RenderBodyMesh {
  // CAD rings may repeat the first point at the end or contain adjacent duplicates.
  const ring = outline.filter((p, i) => {
    const prev = outline[(i + outline.length - 1) % outline.length]!;
    return p.u !== prev.u || p.v !== prev.v;
  });
  const n = ring.length;
  const signedArea2 = ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % n]!;
    return sum + p.u * q.v - q.u * p.v;
  }, 0);
  if (n < 3 || !signedArea2) throw new Error('The massing profile needs a closed outline with a nonzero area.');
  if (signedArea2 < 0) ring.reverse();
  const edges = ring.map((p, i) => {
    const q = ring[(i + 1) % n]!;
    return { u: q.u - p.u, v: q.v - p.v, length: Math.hypot(q.u - p.u, q.v - p.v) };
  });
  // Keep the established independent projection for flat panels and sharp chamfers.
  const wrap = wrapCurvedLaminate && edges.some((edge, i) => {
    const next = edges[(i + 1) % n]!;
    const dot = (edge.u * next.u + edge.v * next.v) / (edge.length * next.length);
    return dot > Math.cos(Math.PI / 9) && Math.abs(edge.u * next.v - edge.v * next.u) > 1e-6;
  });
  const stations = new Float64Array(n);
  let perimeter = 0;
  if (wrap) {
    // Put the single join at the rear of the body in its original local frame.
    const seam = ring.reduce((best, point, i) => point.v < ring[best]!.v ||
      (point.v === ring[best]!.v && point.u < ring[best]!.u) ? i : best, 0);
    for (let offset = 0; offset < n; offset++) {
      const i = (seam + offset) % n;
      stations[i] = perimeter;
      perimeter += edges[i]!.length;
    }
  }
  const cap = earcut(ring.flatMap(p => [p.u, p.v]));
  const mid = height / 2000;
  const positions = [-mid, mid].flatMap(y => ring.flatMap(p => [p.u / 1000, y, p.v / 1000]));
  const index: number[] = [];
  const angle = (uvFrame?.rotation ?? 0) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const uvRing = uvFrame && ring.map(({ u, v }) => ({
    u: .5 + (u * c + v * s) / uvFrame.width,
    v: .5 + (-u * s + v * c) / uvFrame.depth,
  }));
  const uv = uvRing && [0, 1].flatMap(top => uvRing.flatMap(p => [p.u, top ? 1 - p.v : p.v]));
  for (let i = 0; i < cap.length; i += 3) {
    const a = cap[i]!, b = cap[i + 1]!, c = cap[i + 2]!;
    index.push(a, b, c, a + n, c + n, b + n);
  }
  const cornerUvMetres = wrap ? customBodyCornerUvMetres({ positions, index }) : undefined;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Side faces use their own normals so triangulation cannot soften a machined top edge.
    const start = positions.length / 3;
    for (const vertex of [i, i + n, j + n, j]) {
      positions.push(positions[3 * vertex]!, positions[3 * vertex + 1]!, positions[3 * vertex + 2]!);
    }
    if (uv && uvRing) {
      const a = uvRing[i]!, b = uvRing[j]!;
      const useWidth = Math.abs(b.u - a.u) >= Math.abs(b.v - a.v);
      const from = useWidth ? a.u : a.v, to = useWidth ? b.u : b.v;
      uv.push(from, 0, from, 1, to, 1, to, 0);
    }
    if (cornerUvMetres) {
      const from = (perimeter / 2 - stations[i]!) / 1000;
      const to = from - edges[i]!.length / 1000;
      cornerUvMetres.push(from, -mid, from, mid, to, mid, from, -mid, to, mid, to, -mid);
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  return { positions, index, ...(uv && { uv }), ...(cornerUvMetres && { cornerUvMetres }) };
}

/** Bake the editor's XYZ Euler angles around the local origin for downstream renderers. */
export function orientedCustomBodyMesh(mod: Module): RenderBodyMesh | undefined {
  const source = customBodyMesh(mod);
  if (!source) return undefined;
  const localFinishSampleMm = supportsMassingFinishRepeat(mod) ? mod.massingFinishRepeat : undefined;
  const body = customBodyStockVeneer(mod)
    ? { ...source, cornerUvMetres: customBodyVeneerUvMetres(mod, source) }
    : (mod.outerLaminate || (mod.localMaterialId && !source.uv)) && !source.cornerUvMetres
      ? { ...source, cornerUvMetres: customBodyCornerUvMetres(source) }
      : source;
  if (localFinishSampleMm) body.localFinishSampleMm = localFinishSampleMm;
  const deg = Math.PI / 180;
  const ax = mod.type === 'massing' ? (mod.massingPitchDeg ?? 0) * deg : 0;
  const ay = -(mod.orientation ?? 0) * deg;
  const az = mod.type === 'massing' ? (mod.massingRollDeg ?? 0) * deg : 0;
  if (!ax && !ay && !az) return body;
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
  const cz = Math.cos(az), sz = Math.sin(az);
  function rotateTriples(source: number[]): number[] {
    const rotated = new Array<number>(source.length);
    for (let i = 0; i < source.length; i += 3) {
      const x = source[i]!, y = source[i + 1]!, z = source[i + 2]!;
      const rx = cz * x - sz * y;
      const ry = sz * x + cz * y;
      const rz = -sy * rx + cy * z;
      rotated[i] = cy * rx + sy * z;
      rotated[i + 1] = cx * ry - sx * rz;
      rotated[i + 2] = sx * ry + cx * rz;
    }
    return rotated;
  }
  return {
    ...body,
    positions: rotateTriples(body.positions),
    ...(body.cornerNormals && { cornerNormals: rotateTriples(body.cornerNormals) }),
  };
}
