import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const furniture = name => fileURLToPath(new URL('../web/public/furniture/' + name + '.glb', import.meta.url));

function readGlb(name) {
  const bytes = readFileSync(furniture(name));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const jsonLength = bytes.readUInt32LE(12);
  return {doc: JSON.parse(bytes.subarray(20, 20 + jsonLength)), bin: bytes.subarray(28 + jsonLength)};
}

const armchair = readGlb('studio-modern-arm-chair-01');
const scan = readGlb('studio-oak-linen-dining-chair-scan');
const stock = armchair.doc.materials.findIndex(material => material.name === 'modern_arm_chair_01_pillow');
const fabric = structuredClone(scan.doc.materials.find(material => material.name === 'Oatmeal | interlaced natural linen'));
assert.ok(stock >= 0 && fabric);
fabric.name = 'Flax chair upholstery';
fabric.pbrMetallicRoughness.baseColorFactor = [.63, .54, .43, 1];
fabric.extensions.KHR_materials_sheen.sheenColorFactor = [.35, .31, .27];
fabric.extensions.KHR_materials_sheen.sheenRoughnessFactor = .66;

// The original upholstery islands cover a median 2.96 metres per UV unit,
// weighted by triangle area. The source textile repeats every 0.47 metres.
const repeats = 2.96 / .47;
const textures = [
  fabric.pbrMetallicRoughness.baseColorTexture,
  fabric.pbrMetallicRoughness.metallicRoughnessTexture,
  fabric.normalTexture,
];
for (const info of textures) {
  const texture = scan.doc.textures[info.index];
  const image = scan.doc.images[texture.source];
  const view = scan.doc.bufferViews[image.bufferView];
  const start = view.byteOffset ?? 0;
  const bytes = scan.bin.subarray(start, start + view.byteLength);
  assert.equal(bytes.length, view.byteLength);
  const alignment = (4 - armchair.bin.length % 4) % 4;
  const byteOffset = armchair.bin.length + alignment;
  armchair.bin = Buffer.concat([armchair.bin, Buffer.alloc(alignment), bytes]);
  const bufferView = armchair.doc.bufferViews.push({buffer: 0, byteOffset, byteLength: bytes.length}) - 1;
  const source = armchair.doc.images.push({...image, bufferView}) - 1;
  let sampler;
  if (texture.sampler !== undefined) {
    armchair.doc.samplers ??= [];
    sampler = armchair.doc.samplers.push(scan.doc.samplers[texture.sampler]) - 1;
  }
  info.index = armchair.doc.textures.push({ source, ...(sampler === undefined ? {} : { sampler }) }) - 1;
  info.extensions = {KHR_texture_transform: {scale: [repeats, repeats]}};
}

const variantName = 'Woven flax upholstery';
const variantKey = 'KHR_materials_variants';
armchair.doc.extensions = {...armchair.doc.extensions, [variantKey]: {variants: [{name: variantName}]}};
armchair.doc.extensionsUsed = [...new Set([
  ...(armchair.doc.extensionsUsed ?? []), variantKey, 'KHR_texture_transform', 'KHR_materials_sheen',
])];
const material = armchair.doc.materials.push(fabric) - 1;
for (const primitive of armchair.doc.meshes.flatMap(mesh => mesh.primitives)) {
  if (primitive.material === stock) {
    primitive.extensions = {...primitive.extensions, [variantKey]: {mappings: [{material, variants: [0]}]}};
  }
}

armchair.bin = Buffer.concat([armchair.bin, Buffer.alloc((4 - armchair.bin.length % 4) % 4)]);
armchair.doc.buffers[0].byteLength = armchair.bin.length;
const json = Buffer.from(JSON.stringify(armchair.doc));
const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + padded.length + armchair.bin.length, 8);
header.writeUInt32LE(padded.length, 12);
header.write('JSON', 16);
const binaryHeader = Buffer.alloc(8);
binaryHeader.writeUInt32LE(armchair.bin.length, 0);
binaryHeader.write('BIN\0', 4);
writeFileSync(furniture('studio-modern-arm-chair-01-flax'), Buffer.concat([header, padded, binaryHeader, armchair.bin]));
