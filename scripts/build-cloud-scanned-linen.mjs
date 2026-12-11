import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.argv[2] ?? 'web/public/furniture');
const file = name => path.join(directory, name);

function readGlb(filename) {
  const bytes = readFileSync(filename);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const length = bytes.readUInt32LE(12);
  return { doc: JSON.parse(bytes.subarray(20, 20 + length)), bin: bytes.subarray(28 + length) };
}

const sofa = readGlb(file('studio-sofa-cloud.glb'));
const chair = readGlb(file('studio-oak-linen-dining-chair-scan.glb'));
const upholstery = sofa.doc.materials.findIndex(material => material.name === 'Upholstery weave');
const donor = chair.doc.materials.find(material => material.name === 'Oatmeal | interlaced natural linen');
assert.ok(upholstery >= 0 && donor);

const linen = structuredClone(sofa.doc.materials[upholstery]);
linen.name = 'Upholstery weave | scanned oatmeal linen';
linen.pbrMetallicRoughness.baseColorFactor = [.72, .64, .50, 1];
linen.pbrMetallicRoughness.roughnessFactor = 1;
linen.extensions.KHR_materials_sheen.sheenColorFactor = [.38, .36, .33];

// Keep the sofa's existing thread color and normal maps. Copy the scanned
// roughness map from the bundled chair without touching the geometry bytes.
const roughnessMap = structuredClone(donor.pbrMetallicRoughness.metallicRoughnessTexture);
linen.pbrMetallicRoughness.metallicRoughnessTexture = roughnessMap;
const texture = chair.doc.textures[roughnessMap.index];
const image = chair.doc.images[texture.source];
const view = chair.doc.bufferViews[image.bufferView];
const first = view.byteOffset ?? 0;
const bytes = chair.bin.subarray(first, first + view.byteLength);
assert.equal(bytes.length, view.byteLength);
const padding = (4 - sofa.bin.length % 4) % 4;
const byteOffset = sofa.bin.length + padding;
sofa.bin = Buffer.concat([sofa.bin, Buffer.alloc(padding), bytes]);
const bufferView = sofa.doc.bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length }) - 1;
const source = sofa.doc.images.push({ ...image, bufferView }) - 1;
let sampler;
if (texture.sampler !== undefined) {
  sofa.doc.samplers ??= [];
  sampler = sofa.doc.samplers.push(chair.doc.samplers[texture.sampler]) - 1;
}
roughnessMap.index = sofa.doc.textures.push({ source, ...(sampler === undefined ? {} : { sampler }) }) - 1;
// Sofa coordinates span about half a metre per UV unit. The source textile
// was mapped at a 0.47 m repeat on the scanned chair and saddle stool.
roughnessMap.extensions = { KHR_texture_transform: { scale: [1.08, 1.08] } };

const material = sofa.doc.materials.push(linen) - 1;
const extension = 'KHR_materials_variants';
sofa.doc.extensions = { ...sofa.doc.extensions, [extension]: { variants: [{ name: 'Scanned oatmeal linen' }] } };
sofa.doc.extensionsUsed = [...new Set([...sofa.doc.extensionsUsed, extension])];
for (const primitive of sofa.doc.meshes.flatMap(mesh => mesh.primitives)) {
  if (primitive.material !== upholstery) continue;
  primitive.extensions = { ...primitive.extensions, [extension]: { mappings: [{ material, variants: [0] }] } };
}
sofa.bin = Buffer.concat([sofa.bin, Buffer.alloc((4 - sofa.bin.length % 4) % 4)]);
sofa.doc.buffers[0].byteLength = sofa.bin.length;
const json = Buffer.from(JSON.stringify(sofa.doc));
const body = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + body.length + sofa.bin.length, 8);
header.writeUInt32LE(body.length, 12);
header.write('JSON', 16);
const binaryHeader = Buffer.alloc(8);
binaryHeader.writeUInt32LE(sofa.bin.length, 0);
binaryHeader.write('BIN\0', 4);
const output = process.argv[3] ?? file('studio-sofa-cloud-scanned-linen.glb');
writeFileSync(output, Buffer.concat([header, body, binaryHeader, sofa.bin]));
