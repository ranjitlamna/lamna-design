#!/usr/bin/env node
/**
 * Elevation PDF ↔ projection parity validator (rev 16 P2.9 / BI-INF-A3).
 * Compares capture-elevation-sales-deck proof against expected internals + dims.
 * If the proof file is missing, builds it from the sales-deck fixture.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.tmp-shots');
const proofFile = join(outDir, 'elevation-sales-deck-proof.json');
const reportFile = join(outDir, 'elevation-parity-report.json');

async function main() {
  if (!existsSync(proofFile)) {
    const cap = spawnSync('npx', ['tsx', join(root, 'scripts/capture-elevation-sales-deck.mjs')], {
      cwd: root,
      stdio: 'inherit',
      shell: true,
    });
    if (cap.status !== 0) {
      console.error('Missing proof — capture:elevation-deck failed');
      process.exit(1);
    }
  }
  const proof = JSON.parse(readFileSync(proofFile, 'utf8'));
  const issues = [];

  for (const row of proof.projections ?? []) {
    if (row.w == null || row.x == null) {
      issues.push({ moduleId: row.moduleId, reason: 'missing projection span' });
      continue;
    }
    if (row.w <= 0 || row.h <= 0) {
      issues.push({ moduleId: row.moduleId, reason: 'non-positive projection box' });
    }
    if (!row.fill) {
      issues.push({ moduleId: row.moduleId, reason: 'missing elevationModuleFill' });
    }
  }

  if ((proof.projections?.length ?? 0) < 1) {
    issues.push({ reason: 'no projections in proof' });
  }

  const internalCount = proof.internalCount ??
    (proof.features ?? []).filter(
      (f) => f.kind === 'panel' && (f.role === 'shelf' || f.role === 'back')
    ).length;
  if (internalCount < 1) {
    issues.push({ reason: 'no internal panel features (shelves / back)' });
  }

  const dimCount = proof.dimCount ?? (proof.dims ?? []).length;
  if (dimCount < 6) {
    issues.push({ reason: 'elevation dim count too low', dimCount });
  }
  const centreCount =
    proof.centreCount ??
    (proof.dims ?? []).filter((d) => d.kind === 'hardware').length;
  if (Array.isArray(proof.dims) && proof.dims.some((d) => d.kind === 'hardware') && centreCount < 4) {
    issues.push({ reason: 'hardware centre count too low', centreCount });
  }

  const report = {
    at: new Date().toISOString(),
    proofFile,
    wallSpanMm: proof.wallSpanMm,
    projectionCount: proof.projections?.length ?? 0,
    internalCount,
    dimCount,
    centreCount,
    pass: issues.length === 0,
    issues,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
  console.log(`Wrote ${reportFile} — ${report.pass ? 'PASS' : 'FAIL'} (${issues.length} issues)`);
  if (!report.pass) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
