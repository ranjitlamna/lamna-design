/**
 * Headless manufacturing perf matrix (rev 12 P0).
 * Run: npm run benchmark:model-perf
 */
import { performance } from 'node:perf_hooks';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Space } from '@lamna/types';
import { generateCutlist, nestPanels } from '@lamna/parametric';
import { buildKitchenRunModules } from '../src/lib/kitchenRunKit.js';
import { estimateViewportFpsBudget } from '../src/lib/viewportPerfBudget.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const outDoc = join(root, 'docs/benchmarks/model-perf-2026.md');

const BOARD = {
  material: 'mdf-18',
  thick: 18,
  width: 1220,
  length: 2440,
  kerf: 4,
};

function benchRoom(spanMm: number): Space {
  return {
    id: 'r-bench',
    name: 'Kitchen',
    walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: spanMm, y: 0 }, thickness: 100, height: 2700 }],
    modules: [],
    doors: [],
    windows: [],
  };
}

function benchKitchenRun(copies: number, baseCount = 3, iterations = 5) {
  const base = buildKitchenRunModules(benchRoom(4800 + baseCount * 600), undefined, {
    baseCount,
    baseWidthMm: 600,
  });
  if (!base) throw new Error(`kitchen run failed baseCount=${baseCount}`);
  const oneRun = [
    ...base.tallModules,
    ...base.baseModules,
    ...base.applianceModules,
    ...base.wallModules,
    ...base.loftModules,
  ];
  const modules: typeof oneRun = [];
  for (let c = 0; c < copies; c++) {
    const dx = c * 5200;
    for (const m of oneRun) {
      modules.push({ ...m, id: `${m.id}-c${c}`, x: m.x + dx });
    }
  }

  const cutlistStart = performance.now();
  const rows = generateCutlist(modules);
  const cutlistMs = performance.now() - cutlistStart;

  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    nestPanels(rows, [BOARD]);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const nestMs = times[Math.floor(times.length / 2)]!;

  return {
    label: copies === 1 ? 'Small run (~10 mod)' : copies === 3 ? 'Medium run (~30 mod)' : 'Large run (~50 mod)',
    moduleCount: modules.length,
    rowCount: rows.length,
    cutlistMs: Math.round(cutlistMs * 10) / 10,
    nestMs: Math.round(nestMs * 10) / 10,
  };
}

function patchDoc(rows: ReturnType<typeof benchKitchenRun>[]) {
  const stamp = new Date().toISOString().slice(0, 10);
  let doc = readFileSync(outDoc, 'utf8');

  for (const r of rows) {
    const line = `| ${r.label} | _manual DevTools_ | _manual_ | ${r.nestMs} | ${r.rowCount} rows · ${r.moduleCount} modules · cutlist ${r.cutlistMs} ms |`;
    const esc = r.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\| ${esc} \\|[^\\n]+\\n`);
    if (re.test(doc)) doc = doc.replace(re, `${line}\n`);
  }

  const autoSection = `## Automated samples\n\nLast run: ${stamp}. Viewport FPS heuristic: see table above (CI via \`viewportPerfBudget\`).\n`;
  if (doc.includes('## Automated samples')) {
    doc = doc.replace(/## Automated samples[\s\S]*?(?=\n## |$)/, `${autoSection}\n`);
  } else {
    doc += `\n${autoSection}`;
  }

  writeFileSync(outDoc, doc, 'utf8');
}

function main() {
  const results = [
    benchKitchenRun(1, 3),
    benchKitchenRun(3, 3),
    benchKitchenRun(5, 3),
  ];
  mkdirSync(dirname(outDoc), { recursive: true });
  patchDoc(results);

  console.log('model-perf-benchmark (rev 13 matrix):');
  for (const r of results) {
    console.log(`  ${r.label}: ${r.moduleCount} modules, ${r.rowCount} rows, cutlist ${r.cutlistMs} ms, nest ${r.nestMs} ms`);
  }
  const vpSmall = estimateViewportFpsBudget(results[0]!.moduleCount, 1);
  const vpLarge = estimateViewportFpsBudget(results[2]!.moduleCount, 5);
  console.log(`  viewport heuristic: small target ${vpSmall.targetFps} FPS (${vpSmall.tier}), large target ${vpLarge.targetFps} FPS (${vpLarge.tier})`);
  console.log(`  updated: ${outDoc}`);
}

main();
