/**
 * Minimal GLB 2.0 reader — header, JSON chunk, BIN chunk, node hierarchy.
 * Deliberately independent of three.js so it can judge three's exporter.
 */

export type Vec3 = [number, number, number];
type Mat4 = number[]; // column-major, glTF convention

export interface GlbJson {
  asset: { version: string };
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: Array<{
    name?: string;
    mesh?: number;
    children?: number[];
    translation?: Vec3;
    rotation?: [number, number, number, number];
    scale?: Vec3;
    matrix?: Mat4;
  }>;
  meshes?: Array<{
    name?: string;
    primitives: Array<{ attributes: Record<string, number>; indices?: number; material?: number; mode?: number }>;
  }>;
  accessors?: Array<{
    min?: number[];
    max?: number[];
    count: number;
    type: string;
    componentType: number;
    bufferView?: number;
    byteOffset?: number;
  }>;
  bufferViews?: Array<{ buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }>;
  materials?: Array<{ name?: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }>;
}

export interface GlbMeshNode {
  nodeIndex: number;
  name?: string;
  /** World AABB in glTF units (metres for Lamna exports). */
  min: Vec3;
  max: Vec3;
  /** World-space translation of the node origin. */
  worldOrigin: Vec3;
  materialNames: Array<string | undefined>;
  mesh: number;
  world: Mat4;
}

export interface ParsedGlb {
  version: number;
  json: GlbJson;
  bin: Uint8Array | null;
  meshNodes: GlbMeshNode[];
}

const MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

function identity(): Mat4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mul(a: Mat4, b: Mat4): Mat4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
      o[c * 4 + r] = s;
    }
  }
  return o;
}

function trs(t: Vec3 = [0, 0, 0], q: [number, number, number, number] = [0, 0, 0, 1], s: Vec3 = [1, 1, 1]): Mat4 {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
    2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
    2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function apply(m: Mat4, p: Vec3): Vec3 {
  return [
    m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!,
    m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!,
    m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!,
  ];
}

export function parseGlb(buf: ArrayBuffer | Uint8Array): ParsedGlb {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('GLB: bad magic');
  const version = dv.getUint32(4, true);
  const total = dv.getUint32(8, true);
  if (total !== bytes.byteLength) throw new Error(`GLB: header length ${total} != ${bytes.byteLength}`);
  let off = 12;
  let json: GlbJson | null = null;
  let bin: Uint8Array | null = null;
  while (off < total) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const body = bytes.subarray(off + 8, off + 8 + len);
    if (type === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(body)) as GlbJson;
    else if (type === CHUNK_BIN) bin = body;
    off += 8 + len;
  }
  if (!json) throw new Error('GLB: missing JSON chunk');

  const nodes = json.nodes ?? [];
  const meshNodes: GlbMeshNode[] = [];
  const visit = (idx: number, parent: Mat4) => {
    const n = nodes[idx]!;
    const local = n.matrix ? [...n.matrix] : trs(n.translation, n.rotation, n.scale);
    const world = mul(parent, local);
    if (n.mesh !== undefined) {
      const mesh = json!.meshes![n.mesh]!;
      const min: Vec3 = [Infinity, Infinity, Infinity];
      const max: Vec3 = [-Infinity, -Infinity, -Infinity];
      const materialNames: Array<string | undefined> = [];
      for (const prim of mesh.primitives) {
        const acc = json!.accessors![prim.attributes.POSITION!]!;
        if (!acc.min || !acc.max) throw new Error('GLB: POSITION accessor without min/max');
        const [x0, y0, z0] = acc.min as Vec3;
        const [x1, y1, z1] = acc.max as Vec3;
        for (const c of [
          [x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0],
          [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1],
        ] as Vec3[]) {
          const w = apply(world, c);
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k]!, w[k]!);
            max[k] = Math.max(max[k]!, w[k]!);
          }
        }
        materialNames.push(prim.material !== undefined ? json!.materials?.[prim.material]?.name : undefined);
      }
      meshNodes.push({
        nodeIndex: idx,
        name: n.name,
        min,
        max,
        worldOrigin: apply(world, [0, 0, 0]),
        materialNames,
        mesh: n.mesh,
        world,
      });
    }
    for (const c of n.children ?? []) visit(c, world);
  };
  const scene = json.scenes?.[json.scene ?? 0];
  for (const root of scene?.nodes ?? []) visit(root, identity());
  return { version, json, bin, meshNodes };
}

function readAccessor(glb: ParsedGlb, index: number): number[] {
  const acc = glb.json.accessors![index]!;
  if (acc.bufferView === undefined || !glb.bin) throw new Error('GLB: accessor without bufferView');
  const bv = glb.json.bufferViews![acc.bufferView]!;
  const comps = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[acc.type]!;
  const size = ({ 5121: 1, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>)[acc.componentType]!;
  const stride = bv.byteStride ?? comps * size;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const dv = new DataView(glb.bin.buffer, glb.bin.byteOffset, glb.bin.byteLength);
  const out: number[] = [];
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < comps; c++) {
      const o = base + i * stride + c * size;
      if (acc.componentType === 5126) out.push(dv.getFloat32(o, true));
      else if (acc.componentType === 5125) out.push(dv.getUint32(o, true));
      else if (acc.componentType === 5123) out.push(dv.getUint16(o, true));
      else out.push(dv.getUint8(o));
    }
  }
  return out;
}

/** World-space triangles of a mesh node (glTF units). */
export function worldTriangles(glb: ParsedGlb, node: GlbMeshNode): Array<[Vec3, Vec3, Vec3]> {
  const mesh = glb.json.meshes![node.mesh]!;
  const tris: Array<[Vec3, Vec3, Vec3]> = [];
  for (const prim of mesh.primitives) {
    if (prim.mode !== undefined && prim.mode !== 4) continue;
    const pos = readAccessor(glb, prim.attributes.POSITION!);
    const vtx = (i: number): Vec3 => apply(node.world, [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!]);
    const idx = prim.indices !== undefined ? readAccessor(glb, prim.indices) : [...Array(pos.length / 3).keys()];
    for (let t = 0; t + 2 < idx.length; t += 3) tris.push([vtx(idx[t]!), vtx(idx[t + 1]!), vtx(idx[t + 2]!)]);
  }
  return tris;
}

/**
 * Plan (X/Z) area of triangles lying on the topmost Y plane of the given
 * nodes — equals the footprint area for any vertical prism. Returns 0 when
 * there is no geometry.
 */
export function topPlanArea(glb: ParsedGlb, nodes: GlbMeshNode[], tol = 1e-4): number {
  const tris = nodes.flatMap((n) => worldTriangles(glb, n));
  if (!tris.length) return 0;
  const topY = Math.max(...tris.flatMap((t) => t.map((v) => v[1])));
  let area = 0;
  for (const [a, b, c] of tris) {
    if (Math.abs(a[1] - topY) > tol || Math.abs(b[1] - topY) > tol || Math.abs(c[1] - topY) > tol) continue;
    // Plan axes X,Z (Y-up); side faces project to zero.
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    area += Math.abs(ny) / 2;
  }
  return area;
}

/** Union AABB of a set of mesh nodes. */
export function unionBounds(nodes: GlbMeshNode[]): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, n.min[k]!);
      max[k] = Math.max(max[k]!, n.max[k]!);
    }
  }
  return { min, max };
}

/**
 * three's GLTFExporter needs `FileReader` for binary output; Node has `Blob`
 * but no `FileReader`. Test-only shim.
 */
export function installFileReaderShim(): void {
  const g = globalThis as unknown as { FileReader?: unknown };
  if (g.FileReader) return;
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((b) => {
        this.result = b;
        this.onloadend?.();
      });
    }
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((b) => {
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(b).toString('base64')}`;
        this.onloadend?.();
      });
    }
  }
  g.FileReader = NodeFileReader;
}
