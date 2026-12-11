import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.argv[2] ?? 'web/public/furniture');
const source = readFileSync(path.join(directory, 'studio-saddle-counter-stool-linen.glb'));
assert.equal(source.toString('ascii', 0, 4), 'glTF');
const jsonLength = source.readUInt32LE(12);
const asset = JSON.parse(source.toString('utf8', 20, 20 + jsonLength));
const binary = source.subarray(20 + jsonLength);
const oak = asset.materials.findIndex(material => material.name === 'Oiled oak');
const seat = asset.materials.findIndex(material => material.name === 'Oatmeal saddle linen');
assert.ok(oak >= 0 && seat >= 0);

const ebonized = structuredClone(asset.materials[oak]);
ebonized.name = 'Ebonized oak';
ebonized.pbrMetallicRoughness.baseColorFactor = [.19, .18, .17, 1];
const ebonizedIndex = asset.materials.push(ebonized) - 1;
const extension = 'KHR_materials_variants';
const variant = asset.extensions[extension].variants.push({ name: 'Ebonized oak and linen' }) - 1;
for (const primitive of asset.meshes.flatMap(mesh => mesh.primitives)) {
  if (primitive.material !== oak && primitive.material !== seat) continue;
  primitive.extensions ??= {};
  primitive.extensions[extension] ??= { mappings: [] };
  primitive.extensions[extension].mappings.push({
    material: primitive.material === oak ? ebonizedIndex : seat,
    variants: [variant]
  });
}

const json = Buffer.from(JSON.stringify(asset));
const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.from(source.subarray(0, 20));
header.writeUInt32LE(20 + padded.length + binary.length, 8);
header.writeUInt32LE(padded.length, 12);
const output = process.argv[3] ?? path.join(directory, 'studio-saddle-counter-stool-ebonized.glb');
writeFileSync(output, Buffer.concat([header, padded, binary]));
