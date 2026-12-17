import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { normalizeCompressedFurnitureGlb, renderableFurnitureGlb } from './compressed-furniture-glb.js';
import { buildGlb, boxMesh, encodeGlb } from './glb.js';

const extension = 'EXT_meshopt_compression';
const positions = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);

function parse(file: Buffer) {
  const end = 20 + file.readUInt32LE(12);
  return { doc: JSON.parse(file.toString('utf8', 20, end)), bin: file.subarray(end + 8) };
}

async function compressedTriangle(count = 3) {
  await MeshoptEncoder.ready;
  const packed = Buffer.from(MeshoptEncoder.encodeGltfBuffer(positions, 3, 12, 'ATTRIBUTES'));
  return encodeGlb({
    asset: { version: '2.0' },
    buffers: [{ byteLength: packed.length }, { byteLength: positions.length, extensions: { [extension]: { fallback: true } } }],
    bufferViews: [{ buffer: 1, byteLength: positions.length, byteStride: 12, extensions: {
      [extension]: { buffer: 0, byteLength: packed.length, byteStride: 12, count, mode: 'ATTRIBUTES' },
    } }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    materials: [{ name: 'Linen', pbrMetallicRoughness: { roughnessFactor: 0.88 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
    extensionsUsed: [extension],
    extensionsRequired: [extension],
  }, packed);
}

describe('compressed furniture GLB', () => {
  it('returns ordinary GLB bytes unchanged', async () => {
    const original = buildGlb(boxMesh(1, 1, 1), { name: 'Box', baseColor: [0.5, 0.6, 0.7] });
    expect(await normalizeCompressedFurnitureGlb(original)).toBe(original);
  });

  it('restores the exact geometry and preserves the scene and material', async () => {
    const original = await compressedTriangle();
    const out = parse(await normalizeCompressedFurnitureGlb(original));
    const { doc } = parse(original);
    expect(out.doc.extensionsRequired).toEqual([]);
    expect(out.doc.bufferViews).toEqual([{ buffer: 0, byteOffset: 0, byteLength: positions.length, byteStride: 12 }]);
    expect(out.bin).toEqual(positions);
    expect(out.doc.accessors).toEqual(doc.accessors);
    expect(out.doc.materials).toEqual(doc.materials);
    expect(out.doc.nodes).toEqual(doc.nodes);
  });

  it('rejects inconsistent decoded lengths before decoding', async () => {
    await expect(normalizeCompressedFurnitureGlb(await compressedTriangle(4))).rejects.toThrow(/Meshopt layout/);
  });

  it('keeps a legacy upload intact and shares the compatible copy across callers', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'lamna-compressed-test-'));
    try {
      const file = path.join(folder, 'legacy.glb');
      const original = await compressedTriangle();
      await writeFile(file, original);
      const [preview, native] = await Promise.all([renderableFurnitureGlb(file), renderableFurnitureGlb(file)]);
      expect(preview).toEqual(native);
      expect(preview).not.toEqual(file);
      expect(parse(await readFile(native)).bin).toEqual(positions);
      expect(await readFile(file)).toEqual(original);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
