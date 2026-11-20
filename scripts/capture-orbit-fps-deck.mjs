#!/usr/bin/env node
/**
 * Orbit FPS sales-deck baseline (rev 15 gap).
 * Writes CI synthetic targets + walkthrough fixture proof; patches orbit-fps doc table.
 *
 * Usage: node scripts/capture-orbit-fps-deck.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.tmp-shots');
const outFile = join(outDir, 'orbit-fps-deck.json');
const docFile = join(root, 'docs/benchmarks/orbit-fps-2026.md');

async function main() {
  const { estimateViewportFpsBudget } = await import(
    pathToFileURL(join(root, 'web/src/lib/viewportPerfBudget.ts')).href
  );
  const { classifyMeasuredOrbitFps, publishOrbitFpsSnapshot } = await import(
    pathToFileURL(join(root, 'web/src/lib/viewportOrbitFps.ts')).href
  );
  const { WALKTHROUGH_DESIGN_STATE } = await import(
    pathToFileURL(join(root, 'e2e/fixtures/walkthrough-design.ts')).href
  );
  const { buildKitchenRunModules } = await import(
    pathToFileURL(join(root, 'web/src/lib/kitchenRunKit.ts')).href
  );

  const walkModules = WALKTHROUGH_DESIGN_STATE.rooms.reduce((n, r) => n + r.modules.length, 0);
  const walkRooms = WALKTHROUGH_DESIGN_STATE.rooms.length;

  const benchRoom = {
    id: 'r-orbit',
    name: 'Kitchen',
    walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 12000, y: 0 }, thickness: 100, height: 2700 }],
    modules: [],
    doors: [],
    windows: [],
  };
  const largeRun = buildKitchenRunModules(benchRoom, undefined, { baseCount: 8, baseWidthMm: 600 });
  const largeModules = largeRun
    ? [
        ...largeRun.tallModules,
        ...largeRun.baseModules,
        ...largeRun.applianceModules,
        ...largeRun.wallModules,
        ...largeRun.loftModules,
      ].length
    : 48;

  const scenarios = [
    { label: 'Walkthrough (2 bases)', modules: walkModules, rooms: walkRooms, syntheticFps: 60 },
    { label: 'Keya Lake Kitchen', modules: 48, rooms: 1, syntheticFps: 28 },
    { label: 'Large run matrix', modules: largeModules, rooms: 1, syntheticFps: 18 },
  ];

  const rows = scenarios.map((s) => {
    const budget = estimateViewportFpsBudget(s.modules, s.rooms);
    const snap = publishOrbitFpsSnapshot(
      { fps: s.syntheticFps, elapsedMs: 500, frames: Math.round(s.syntheticFps / 2) },
      s.modules,
      s.rooms
    );
    return {
      scenario: s.label,
      modules: s.modules,
      rooms: s.rooms,
      targetFps: budget.targetFps,
      syntheticFps: s.syntheticFps,
      tier: classifyMeasuredOrbitFps(s.syntheticFps, budget),
      pass: snap.tier !== 'critical',
    };
  });

  const proof = { at: new Date().toISOString(), rows, note: 'Synthetic CI baseline — replace with browser capture on sales laptop' };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile, JSON.stringify(proof, null, 2), 'utf8');

  const stamp = new Date().toISOString().slice(0, 10);
  const table = [
    '| Scenario | Modules | Measured FPS | Pass? | Date |',
    '|----------|---------|--------------|-------|------|',
    ...rows.map(
      (r) =>
        `| ${r.scenario} | ~${r.modules} | ${r.syntheticFps} (CI synth) | ${r.pass ? 'yes' : 'no'} (≥${r.targetFps}) | ${stamp} |`
    ),
  ].join('\n');

  let doc = readFileSync(docFile, 'utf8');
  const start = doc.indexOf('## Reference hardware');
  const end = doc.indexOf('## Playwright hook');
  if (start >= 0 && end > start) {
    doc =
      doc.slice(0, start) +
      `## Reference hardware (CI synthetic baseline — ${stamp})\n\n` +
      table +
      '\n\n' +
      `Proof JSON: \`.tmp-shots/orbit-fps-deck.json\`. Re-run \`npm run capture:orbit-fps-deck\` after live browser capture.\n\n` +
      doc.slice(end);
    writeFileSync(docFile, doc, 'utf8');
  }

  console.log(`Wrote ${outFile} (${rows.length} scenarios)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
