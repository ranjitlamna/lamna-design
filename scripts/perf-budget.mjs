#!/usr/bin/env node
/**
 * WS-X-34 — front-end performance budget guard.
 *
 * Walks `web/dist/` (after `npm -w web run build`) and fails CI when:
 *   - any single JS chunk exceeds `MAX_CHUNK_KB` (gzip-equivalent estimate)
 *   - the sum of initial JS exceeds `MAX_INITIAL_JS_KB`
 *   - the sum of all CSS exceeds `MAX_CSS_KB`
 *   - the total `assets/` payload exceeds `MAX_TOTAL_KB`
 *
 * Budgets live at the top of this file (one source of truth) so PRs that
 * blow the budget show the exact regression in the diff. Tune up only
 * with explicit reviewer sign-off.
 *
 * Usage:
 *   node scripts/perf-budget.mjs              # checks web/dist/
 *   node scripts/perf-budget.mjs path/to/dist
 */
import { readdir, stat, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGETS = {
  MAX_CHUNK_KB: 350,
  MAX_INITIAL_JS_KB: 900,
  MAX_CSS_KB: 200,
  MAX_TOTAL_KB: 4500,
};

const root = path.resolve(process.argv[2] ?? 'web/dist');

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

async function gzipKb(file) {
  const buf = await readFile(file);
  return gzipSync(buf).byteLength / 1024;
}

async function main() {
  if (!existsSync(root)) {
    console.error(`perf-budget: ${root} not found — run \`npm -w web run build\` first.`);
    process.exit(2);
  }
  const files = [];
  for await (const f of walk(root)) files.push(f);
  const assets = files.filter((f) => f.includes(`${path.sep}assets${path.sep}`));

  let totalKb = 0;
  let initialJsKb = 0;
  let cssKb = 0;
  const offenders = [];

  for (const f of assets) {
    const s = await stat(f);
    const rawKb = s.size / 1024;
    totalKb += rawKb;
    const ext = path.extname(f).toLowerCase();
    if (ext === '.js' || ext === '.mjs') {
      const gz = await gzipKb(f);
      if (gz > BUDGETS.MAX_CHUNK_KB) {
        offenders.push(`chunk too large: ${path.relative(root, f)} = ${gz.toFixed(1)} KB gz (limit ${BUDGETS.MAX_CHUNK_KB})`);
      }
      // Initial JS heuristic: anything not lazy-imported (no `chunk-` prefix
      // and no hash-only filename like `index-XYZ.js` excluded). Vite
      // emits `index-*.js` for the main entry; route splits live in
      // `chunk-*.js`. Treat everything at the top level of `assets/` that
      // matches `index-*.js` as initial.
      if (/index-[A-Za-z0-9]+\.m?js$/.test(path.basename(f))) {
        initialJsKb += gz;
      }
    } else if (ext === '.css') {
      cssKb += await gzipKb(f);
    }
  }

  const failures = [...offenders];
  if (initialJsKb > BUDGETS.MAX_INITIAL_JS_KB) {
    failures.push(`initial JS too heavy: ${initialJsKb.toFixed(1)} KB gz (limit ${BUDGETS.MAX_INITIAL_JS_KB})`);
  }
  if (cssKb > BUDGETS.MAX_CSS_KB) {
    failures.push(`CSS too heavy: ${cssKb.toFixed(1)} KB gz (limit ${BUDGETS.MAX_CSS_KB})`);
  }
  if (totalKb > BUDGETS.MAX_TOTAL_KB) {
    failures.push(`total assets too heavy: ${totalKb.toFixed(1)} KB raw (limit ${BUDGETS.MAX_TOTAL_KB})`);
  }

  console.log('Perf budget report:');
  console.log(`  initial JS (gz):  ${initialJsKb.toFixed(1)} / ${BUDGETS.MAX_INITIAL_JS_KB} KB`);
  console.log(`  CSS (gz):         ${cssKb.toFixed(1)} / ${BUDGETS.MAX_CSS_KB} KB`);
  console.log(`  total assets:     ${totalKb.toFixed(1)} / ${BUDGETS.MAX_TOTAL_KB} KB`);

  if (failures.length) {
    console.error('\nperf-budget: BUDGET EXCEEDED');
    for (const m of failures) console.error('  - ' + m);
    process.exit(1);
  }
  console.log('perf-budget: OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
