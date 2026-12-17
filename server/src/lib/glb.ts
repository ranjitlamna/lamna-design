/**
 * Minimal-but-valid glTF 2.0 binary (GLB) writer plus parametric prop meshes.
 * No external deps; output loads in three.js GLTFLoader / SketchUp / Blender.
 */

export interface PropMesh {
  /** Flat xyz triplets in meters. */
  positions: Float32Array;
  /** Flat xyz triplets, unit length. */
  normals: Float32Array;
  indices: Uint32Array;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

/** Serialize one mesh + base color into a spec-compliant GLB buffer. */
export function buildGlb(mesh: PropMesh, opts: { name: string; baseColor: [number, number, number] }): Buffer {
  const posBytes = Buffer.from(mesh.positions.buffer, mesh.positions.byteOffset, mesh.positions.byteLength);
  const nrmBytes = Buffer.from(mesh.normals.buffer, mesh.normals.byteOffset, mesh.normals.byteLength);
  const idxBytes = Buffer.from(mesh.indices.buffer, mesh.indices.byteOffset, mesh.indices.byteLength);

  const posOff = 0;
  const nrmOff = align4(posOff + posBytes.length);
  const idxOff = align4(nrmOff + nrmBytes.length);
  const binLen = align4(idxOff + idxBytes.length);
  const bin = Buffer.alloc(binLen);
  posBytes.copy(bin, posOff);
  nrmBytes.copy(bin, nrmOff);
  idxBytes.copy(bin, idxOff);

  const vertCount = mesh.positions.length / 3;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = mesh.positions[i + a]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
  }

  const json = {
    asset: { version: '2.0', generator: 'lamna-design prop-gen' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: opts.name }],
    meshes: [
      {
        name: opts.name,
        primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0, mode: 4 }],
      },
    ],
    materials: [
      {
        name: 'prop-material',
        pbrMetallicRoughness: {
          baseColorFactor: [...opts.baseColor, 1],
          metallicFactor: 0,
          roughnessFactor: 0.85,
        },
        doubleSided: false,
      },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertCount, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count: vertCount, type: 'VEC3' },
      { bufferView: 2, componentType: 5125, count: mesh.indices.length, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: posOff, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: nrmOff, byteLength: nrmBytes.length, target: 34962 },
      { buffer: 0, byteOffset: idxOff, byteLength: idxBytes.length, target: 34963 },
    ],
    buffers: [{ byteLength: binLen }],
  };

  return encodeGlb(json, bin);
}

export function encodeGlb(json: unknown, bin: Buffer): Buffer {
  const binLen = align4(bin.length);
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = align4(jsonBuf.length) - jsonBuf.length;
  if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const total = 12 + 8 + jsonBuf.length + 8 + binLen;
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonBuf.copy(out, 20);
  const binChunkOff = 20 + jsonBuf.length;
  out.writeUInt32LE(binLen, binChunkOff);
  out.writeUInt32LE(0x004e4942, binChunkOff + 4); // 'BIN\0'
  bin.copy(out, binChunkOff + 8);
  return out;
}

/** Axis-aligned box centered on origin in XZ, resting on y=0. Dimensions in meters. */
export function boxMesh(w: number, h: number, d: number): PropMesh {
  const x = w / 2;
  const z = d / 2;
  // 6 faces × 4 verts (per-face normals), 6 faces × 2 tris.
  const faces: Array<{ n: [number, number, number]; v: Array<[number, number, number]> }> = [
    { n: [0, 0, 1], v: [[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]] },
    { n: [0, 0, -1], v: [[x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]] },
    { n: [1, 0, 0], v: [[x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]] },
    { n: [-1, 0, 0], v: [[-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]] },
    { n: [0, 1, 0], v: [[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]] },
    { n: [0, -1, 0], v: [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]] },
  ];
  const positions = new Float32Array(faces.length * 4 * 3);
  const normals = new Float32Array(faces.length * 4 * 3);
  const indices = new Uint32Array(faces.length * 6);
  faces.forEach((f, fi) => {
    for (let i = 0; i < 4; i++) {
      positions.set(f.v[i]!, (fi * 4 + i) * 3);
      normals.set(f.n, (fi * 4 + i) * 3);
    }
    const b = fi * 4;
    indices.set([b, b + 1, b + 2, b, b + 2, b + 3], fi * 6);
  });
  return { positions, normals, indices };
}

/**
 * Revolve a 2D profile (radius, y) around the Y axis — turned legs, vases,
 * cylinders. Profile y ascending, radii in meters; first/last rings are capped.
 */
export function latheMesh(profile: Array<[number, number]>, radialSegments = 32): PropMesh {
  if (profile.length < 2) throw new Error('lathe profile needs >= 2 points');
  const rings = profile.length;
  const seg = radialSegments;
  const ringVerts = seg + 1; // duplicate seam vertex for clean normals
  const sideVertCount = rings * ringVerts;

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  // Per-ring outward normal from profile slope (in r-y plane).
  const ringNormals: Array<[number, number]> = profile.map((_, i) => {
    const prev = profile[Math.max(0, i - 1)]!;
    const next = profile[Math.min(rings - 1, i + 1)]!;
    const dr = next[0] - prev[0];
    const dy = next[1] - prev[1];
    // Normal of segment direction (dr, dy) rotated -90° → (dy, -dr), normalized.
    const len = Math.hypot(dy, dr) || 1;
    return [dy / len, -dr / len];
  });

  for (let i = 0; i < rings; i++) {
    const [r, y] = profile[i]!;
    const [nr, ny] = ringNormals[i]!;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(r * ca, y, r * sa);
      normals.push(nr * ca, ny, nr * sa);
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * ringVerts + j;
      const b = a + ringVerts;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  // Caps (bottom faces down, top faces up) — fan around centroid vertex.
  const addCap = (ringIdx: number, up: boolean) => {
    const [r, y] = profile[ringIdx]!;
    if (r <= 1e-6) return;
    const centerIdx = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, up ? 1 : -1, 0);
    const ringStart = positions.length / 3;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      positions.push(r * Math.cos(a), y, r * Math.sin(a));
      normals.push(0, up ? 1 : -1, 0);
    }
    for (let j = 0; j < seg; j++) {
      if (up) indices.push(centerIdx, ringStart + j + 1, ringStart + j);
      else indices.push(centerIdx, ringStart + j, ringStart + j + 1);
    }
  };
  addCap(0, false);
  addCap(rings - 1, true);
  void sideVertCount;

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
  };
}

/** Classic turned-leg silhouette: foot, bead, taper, vase swell, square top block. */
export function turnedLegProfile(heightM: number, maxRadiusM: number): Array<[number, number]> {
  const h = heightM;
  const r = maxRadiusM;
  return [
    [0.55 * r, 0],
    [0.62 * r, 0.04 * h],
    [0.45 * r, 0.08 * h],
    [0.78 * r, 0.14 * h],
    [0.82 * r, 0.2 * h],
    [0.5 * r, 0.3 * h],
    [0.42 * r, 0.45 * h],
    [0.6 * r, 0.62 * h],
    [0.95 * r, 0.74 * h],
    [r, 0.8 * h],
    [0.7 * r, 0.86 * h],
    [0.92 * r, 0.9 * h],
    [0.92 * r, h],
  ];
}
