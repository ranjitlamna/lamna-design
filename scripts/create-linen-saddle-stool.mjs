import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const furniture = relative => fileURLToPath(new URL(relative, import.meta.url));

function readGlb(path) {
  const file = readFileSync(path);
  assert.equal(file.toString('ascii', 0, 4), 'glTF');
  const length = file.readUInt32LE(12);
  return {
    doc: JSON.parse(file.toString('utf8', 20, 20 + length)),
    bin: Buffer.from(file.subarray(28 + length)),
  };
}

const stool = readGlb(furniture('../web/public/furniture/studio-saddle-counter-stool.glb'));
const chair = readGlb(furniture('../web/public/furniture/studio-oak-linen-dining-chair-scan.glb'));
const seatIndex = stool.doc.materials.findIndex(material => material.name === 'Warm grey saddle');
const linen = structuredClone(chair.doc.materials.find(material => material.name === 'Oatmeal | interlaced natural linen'));
assert.ok(seatIndex >= 0 && linen);

const seat = stool.doc.meshes.flatMap(mesh => mesh.primitives).find(primitive => primitive.material === seatIndex);
const coords = stool.doc.accessors[seat.attributes.POSITION];
const uv = stool.doc.accessors[seat.attributes.TEXCOORD_0];
const coordsView = stool.doc.bufferViews[coords.bufferView];
const uvView = stool.doc.bufferViews[uv.bufferView];
assert.equal(coords.componentType, 5126);
assert.equal(uv.componentType, 5126);
assert.equal(coords.count, uv.count);
const coordOffset = (coordsView.byteOffset ?? 0) + (coords.byteOffset ?? 0);
const uvOffset = (uvView.byteOffset ?? 0) + (uv.byteOffset ?? 0);

for (let i = 0; i < coords.count; i++) {
  const start = coordOffset + i * (coordsView.byteStride ?? 12);
  const target = uvOffset + i * (uvView.byteStride ?? 8);
  const x = stool.bin.readFloatLE(start);
  const y = stool.bin.readFloatLE(start + 4);
  const z = stool.bin.readFloatLE(start + 8);
  // Keep the weave at the millimetre scale of the source chair upholstery.
  // A slight vertical term retains a visible pattern on the rounded front lip.
  stool.bin.writeFloatLE(.5 + x / .47, target);
  stool.bin.writeFloatLE(.5 + (z + .38 * (y - .75)) / .47, target + 4);
}
delete uv.min;
delete uv.max;

function importTexture(info) {
  const srcTexture = chair.doc.textures[info.index];
  const srcImage = chair.doc.images[srcTexture.source];
  const srcView = chair.doc.bufferViews[srcImage.bufferView];
  const bytes = chair.bin.subarray(srcView.byteOffset ?? 0, (srcView.byteOffset ?? 0) + srcView.byteLength);
  assert.equal(bytes.length, srcView.byteLength);
  const pad = (4 - stool.bin.length % 4) % 4;
  const byteOffset = stool.bin.length + pad;
  stool.bin = Buffer.concat([stool.bin, Buffer.alloc(pad), bytes]);
  const bufferView = stool.doc.bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length }) - 1;
  const source = stool.doc.images.push({ ...srcImage, bufferView }) - 1;
  let sampler;
  if (srcTexture.sampler !== undefined) {
    stool.doc.samplers ??= [];
    sampler = stool.doc.samplers.push(chair.doc.samplers[srcTexture.sampler]) - 1;
  }
  info.index = stool.doc.textures.push({ source, ...(sampler === undefined ? {} : { sampler }) }) - 1;
}

for (const info of [linen.pbrMetallicRoughness.baseColorTexture, linen.pbrMetallicRoughness.metallicRoughnessTexture, linen.normalTexture]) importTexture(info);
linen.name = 'Oatmeal saddle linen';
linen.extensions.KHR_materials_sheen.sheenColorFactor = [.36, .34, .30];
linen.extensions.KHR_materials_sheen.sheenRoughnessFactor = .68;
stool.doc.materials[seatIndex] = linen;
stool.doc.extensions ??= {};
stool.doc.extensions.KHR_materials_variants = { variants: [{ name: 'Woven oatmeal linen' }] };
seat.extensions ??= {};
seat.extensions.KHR_materials_variants = { mappings: [{ material: seatIndex, variants: [0] }] };
stool.doc.extensionsUsed = [...new Set([...(stool.doc.extensionsUsed ?? []), 'KHR_materials_sheen', 'KHR_materials_variants'])];
stool.bin = Buffer.concat([stool.bin, Buffer.alloc((4 - stool.bin.length % 4) % 4)]);
stool.doc.buffers[0].byteLength = stool.bin.length;

const json = Buffer.from(JSON.stringify(stool.doc));
const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + padded.length + stool.bin.length, 8);
header.writeUInt32LE(padded.length, 12);
header.write('JSON', 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(stool.bin.length);
binHeader.write('BIN\0', 4);
writeFileSync(furniture('../web/public/furniture/studio-saddle-counter-stool-linen.glb'),
  Buffer.concat([header, padded, binHeader, stool.bin]));
