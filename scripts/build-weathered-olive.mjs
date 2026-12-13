import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] ?? 'web/public/furniture/studio-potted-olive-tree.glb';
const output = process.argv[3] ?? 'web/public/furniture/studio-potted-olive-tree-weathered.glb';
const source = readFileSync(file);
assert.equal(source.toString('ascii', 0, 4), 'glTF');
const jsonLength = source.readUInt32LE(12);
const asset = JSON.parse(source.toString('utf8', 20, 20 + jsonLength));
const extension = 'KHR_materials_variants';
const variants = asset.extensions[extension].variants;
const terracotta = variants.findIndex(variant => variant.name === 'Terracotta planter');
assert.ok(terracotta >= 0);
const weatheredNames = ['Weathered bark', 'Weathered bark and terracotta'];
assert.ok(weatheredNames.every(name => !variants.some(variant => variant.name === name)));

const bark = asset.materials.findIndex(material => material.name === 'bark');
assert.ok(bark >= 0);
const weathered = structuredClone(asset.materials[bark]);
weathered.name = 'Weathered olive bark';
weathered.pbrMetallicRoughness.baseColorFactor = [.50, .65, .90, 1];
weathered.pbrMetallicRoughness.roughnessFactor = .89;
const material = asset.materials.push(weathered) - 1;
const barkVariant = variants.push({ name: weatheredNames[0] }) - 1;
const combinedVariant = variants.push({ name: weatheredNames[1] }) - 1;

for (const primitive of asset.meshes.flatMap(mesh => mesh.primitives)) {
  if (primitive.material === bark) {
    primitive.extensions ??= {};
    primitive.extensions[extension] ??= { mappings: [] };
    primitive.extensions[extension].mappings.push({
      material, variants: [barkVariant, combinedVariant],
    });
  }
  const mappings = primitive.extensions?.[extension]?.mappings;
  for (const mapping of mappings ?? []) {
    if (mapping.variants.includes(terracotta)) mapping.variants.push(combinedVariant);
  }
}

const json = Buffer.from(JSON.stringify(asset));
const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const binary = source.subarray(20 + jsonLength);
const header = Buffer.from(source.subarray(0, 20));
header.writeUInt32LE(20 + padded.length + binary.length, 8);
header.writeUInt32LE(padded.length, 12);
writeFileSync(output, Buffer.concat([header, padded, binary]));
