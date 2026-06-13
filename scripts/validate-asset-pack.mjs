#!/usr/bin/env node
/**
 * Validate asset pack manifests (R7-P2.3).
 * Usage: node scripts/validate-asset-pack.mjs [pack-id]
 */
import { ASSET_PACKS } from '../packages/parametric/dist/assetPacks.js';

const target = process.argv[2];

function validatePack(pack) {
  const errors = [];
  if (!pack.id?.startsWith('pack:')) errors.push('id must start with pack:');
  if (!pack.name?.trim()) errors.push('name required');
  if (!Array.isArray(pack.items)) errors.push('items must be array');
  const ids = new Set();
  for (const it of pack.items ?? []) {
    if (!it.id) errors.push('item missing id');
    else if (ids.has(it.id)) errors.push(`duplicate item id ${it.id}`);
    else ids.add(it.id);
    if (!it.name?.trim()) errors.push(`item ${it.id} missing name`);
    if (!(it.defaultWidth > 0)) errors.push(`item ${it.id} invalid width`);
  }
  return errors;
}

const packs = target ? ASSET_PACKS.filter((p) => p.id === target) : ASSET_PACKS;
if (target && packs.length === 0) {
  console.error(`Pack not found: ${target}`);
  process.exit(1);
}

let failed = 0;
for (const p of packs) {
  const errors = validatePack(p);
  if (errors.length) {
    failed++;
    console.error(`FAIL ${p.id}`);
    for (const e of errors) console.error(`  - ${e}`);
  } else {
    console.log(`OK ${p.id} (${p.items.length} items)`);
  }
}

process.exit(failed > 0 ? 1 : 0);
