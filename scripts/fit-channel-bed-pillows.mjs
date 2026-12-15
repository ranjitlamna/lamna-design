/**
 * Finish the channel bed GLBs after generating the mattress and pillow mesh.
 * Run with node scripts/fit-channel-bed-pillows.mjs [source-dir] [output-dir].
 * The mattress and both pillows share a single indexed cotton primitive.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const catalog = fileURLToPath(new URL('../web/public/furniture/', import.meta.url));
const [, , source = catalog, output = source] = process.argv;

function components(positions, indices) {
  const parent = Array.from({ length: positions.length / 3 }, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 1; j < 3; j++) parent[root(indices[i + j])] = root(indices[i]);
  }
  // Join duplicated UV seam vertices for classification only.
  const seen = new Map();
  for (let i = 0; i < parent.length; i++) {
    const key = positions.subarray(i * 3, i * 3 + 3).join();
    if (seen.has(key)) parent[root(i)] = root(seen.get(key));
    seen.set(key, i);
  }
  return Object.values(Object.groupBy(parent.map((_, i) => i), root))
    .sort((a, b) => b.length - a.length);
}

function fit(bytes) {
  const end = 20 + bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, end));
  const bin = bytes.subarray(end + 8);
  const cotton = gltf.meshes.flatMap(mesh => mesh.primitives)
    .filter(p => gltf.materials[p.material].name === 'Cotton pillowcase');
  if (!cotton.length) return;
  assert.equal(cotton.length, 1);
  const [mesh] = cotton;
  assert.equal(mesh.attributes.TANGENT, undefined);
  function array(id, indexed = false) {
    const a = gltf.accessors[id], view = gltf.bufferViews[a.bufferView];
    const Type = indexed ? { 5123: Uint16Array, 5125: Uint32Array }[a.componentType] : Float32Array;
    assert(Type && !a.sparse && view.buffer === 0);
    if (!indexed) assert.equal(a.componentType, 5126);
    assert.equal(a.type, indexed ? 'SCALAR' : 'VEC3');
    const stride = Type.BYTES_PER_ELEMENT * (indexed ? 1 : 3);
    assert.equal(view.byteStride ?? stride, stride);
    return new Type(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0),
      a.count * (indexed ? 1 : 3));
  }
  const pos = array(mesh.attributes.POSITION), normal = array(mesh.attributes.NORMAL);
  const groups = components(pos, array(mesh.indices, true));
  assert.equal(groups.length, 3);
  const heights = group => group.map(i => pos[3 * i + 1]);
  const base = Math.max(...heights(groups[2]));
  const clearance = .00001;
  for (const pillow of groups.slice(0, 2)) {
    const bottom = Math.min(...heights(pillow)), top = Math.max(...heights(pillow));
    assert(Math.abs(bottom - base) < .001 && top > base + .1);
    if (Math.abs(bottom - base - clearance) < 1e-7) continue;
    // Broaden the contact patch over the lower quarter. The smooth transition
    // preserves the top cloth and the placement grid sampled from above.
    const range = (top - bottom) * .24;
    for (const i of pillow) {
      const h = pos[3 * i + 1] - bottom, t = h / range;
      if (t >= 1) continue;
      const blend = t * t * (3 - 2 * t), k = .09 + .91 * blend;
      const y = base + clearance + h * k + (bottom - base - clearance) * blend;
      // Inverse transpose of the vertical deformation's local derivative.
      const slope = k + (.91 * h + bottom - base - clearance) * 6 * t * (1 - t) / range;
      assert(slope > 0 && y >= base);
      pos[3 * i + 1] = y;
      normal[3 * i + 1] /= slope;
      const length = Math.hypot(...normal.subarray(i * 3, i * 3 + 3));
      for (let c = 0; c < 3; c++) normal[3 * i + c] /= length;
    }
  }
}

mkdirSync(output, { recursive: true });
for (const file of readdirSync(source).filter(f => /^studio-bed-channel-.*\.glb$/.test(f))) {
  const original = readFileSync(join(source, file));
  const bytes = Buffer.from(original);
  fit(bytes);
  if (source !== output || !bytes.equals(original)) writeFileSync(join(output, file), bytes);
}
