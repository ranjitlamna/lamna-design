import type { FurniturePart } from './furniture.js';

type Shape = 'round' | 'rect' | 'arch';
type Point = [number, number];
type Vertex = [number, number, number];

function outline(shape: Shape, width: number, height: number, inset: number): Point[] {
  const x = width / 2 - inset, y = height / 2 - inset;
  if (shape === 'rect') return [[-x, -y], [x, -y], [x, y], [-x, y]];
  if (shape === 'round') return Array.from({ length: 64 }, (_, i) => {
    const a = i * Math.PI / 32;
    return [x * Math.cos(a), y * Math.sin(a)];
  });
  const rise = Math.min(x, y);
  return [[-x, -y], [x, -y], ...Array.from({ length: 33 }, (_, i): Point => {
    const a = i * Math.PI / 32;
    return [x * Math.cos(a), y - rise + rise * Math.sin(a)];
  })];
}

export function catalogueMirrorKind(id: string): Shape | undefined {
  const match = /^built-in:decor:art-mirror-(round|rect|arch)$/.exec(id);
  return match?.[1] as Shape | undefined;
}

export function catalogueMirrorParts(id: string, width: number, height: number, depth: number, tint?: string, installedSilveredDepthMm?: number): FurniturePart[] {
  const shape = catalogueMirrorKind(id);
  if (!shape) return [];
  const rim = outline(shape, width, height, 0);
  const inset = Math.min(16, width / 12, height / 12);
  const opening = outline(shape, width, height, inset);
  const frame = { positions: [] as number[], indices: [] as number[] };
  const glass = { positions: [] as number[], indices: [] as number[] };
  const point = ([x, y]: Point, z: number): Vertex => [x / width, y / height, z];
  const triangle = (mesh: typeof frame, a: Vertex, b: Vertex, c: Vertex) => {
    const j = mesh.positions.length / 3;
    mesh.positions.push(...a, ...b, ...c);
    mesh.indices.push(j, j + 1, j + 2);
  };
  const quad = (a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
    triangle(frame, a, b, c);
    triangle(frame, a, c, d);
  };
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    const a = rim[i]!, b = rim[j]!, u = opening[i]!, v = opening[j]!;
    const backA = point(a, -.5), backB = point(b, -.5), frontA = point(a, .5), frontB = point(b, .5);
    const rimA = point(u, .5), rimB = point(v, .5), cavityA = point(u, .24), cavityB = point(v, .24);
    quad(backA, backB, frontB, frontA);
    quad(frontA, frontB, rimB, rimA);
    quad(rimA, rimB, cavityB, cavityA);
    triangle(frame, [0, 0, -.5], backB, backA);
    triangle(frame, [0, 0, .24], cavityA, cavityB);
    if (installedSilveredDepthMm === undefined) triangle(glass, [0, 0, .40], point(u, .40), point(v, .40));
  }
  if (installedSilveredDepthMm !== undefined) {
    // A nominal 3 mm sheet fits inside the same bezel, with clearance from the cavity back.
    const back = .40 - Math.min(3 / installedSilveredDepthMm, .14);
    const count = opening.length;
    const vertices = [...opening.map(vertex => point(vertex, .40)), ...opening.map(vertex => point(vertex, back)),
      [0, 0, .40], [0, 0, back]];
    const indices: number[] = [];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      indices.push(2 * count, i, j, 2 * count + 1, j + count, i + count);
      indices.push(i, i + count, j + count, i, j + count, j);
    }
    glass.positions = vertices.flat();
    glass.indices = indices;
  }
  // Keep the original catalogue fixture's centre for existing placements.
  const base = { shape: 'box' as const, center: [0, 1500, 0] as Vertex, size: [width, height, depth] as Vertex, yaw: 0 };
  return [
    { ...base, mesh: frame, color: tint ?? '#363639', roughness: .32, metalness: .8 },
    { ...base, mesh: glass, color: '#f2f2f2', roughness: .008, metalness: 1, planarMirror: true, ...(installedSilveredDepthMm !== undefined && { backSilveredMirror: true }) },
  ];
}
