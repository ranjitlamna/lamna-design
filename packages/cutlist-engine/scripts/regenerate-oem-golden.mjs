#!/usr/bin/env node
/**
 * Regenerate OEM golden export artifacts from fixture JSON.
 * Usage: node scripts/regenerate-oem-golden.mjs [fixture-id]
 */
import { writeFileSync } from 'node:fs';
import { buildOemGoldenExports, goldenArtifactPath, loadOemFixture } from '../dist/oemFixtures.js';

const fixtureId = process.argv[2] || 'kitchen-baseline';
const fixture = loadOemFixture(fixtureId);
const exports = buildOemGoldenExports(fixture);

const artifacts = [
  ['ptx', exports.ptx],
  ['saw', exports.homagSaw],
  ['cpout', exports.biesseCpout],
  ['nc500', exports.biesseNc500],
  ['osi', exports.biesseOsi],
  ['mes-queue.csv', exports.mesQueueCsv],
  ['mes-queue.json', exports.mesQueueJson],
];

for (const [suffix, body] of artifacts) {
  const path = goldenArtifactPath(fixtureId, suffix);
  writeFileSync(path, body, 'utf8');
  console.log('wrote', path);
}
