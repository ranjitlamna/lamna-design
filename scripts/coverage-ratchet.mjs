#!/usr/bin/env node
/**
 * Per-suite Vitest coverage with a "no drop" ratchet.
 *
 *   node scripts/coverage-ratchet.mjs            run suites, compare to qa/coverage-baseline.json
 *   node scripts/coverage-ratchet.mjs --update   run suites, raise the baseline to current numbers
 *   node scripts/coverage-ratchet.mjs --check    compare existing reports only (no test run)
 *
 * A suite fails when any metric falls more than TOLERANCE points below its baseline.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPORTS = path.join(ROOT, 'qa/reports/coverage');
const BASELINE = path.join(ROOT, 'qa/coverage-baseline.json');
const TOLERANCE = 0.5;
const METRICS = ['lines', 'statements', 'functions', 'branches'];

const SUITES = [
  { name: 'root', depth: 0, cmd: ['npx', 'vitest', 'run', '--config', 'vitest.config.ts'] },
  { name: 'parametric', depth: 2, cmd: ['npm', '-w', '@lamna/parametric', 'exec', '--', 'vitest', 'run'] },
  { name: 'dwg', depth: 2, cmd: ['npm', '-w', '@lamna/dwg', 'exec', '--', 'vitest', 'run'] },
  {
    name: 'server-unit',
    depth: 1,
    cmd: ['npm', '-w', 'server', 'exec', '--', 'vitest', 'run', '--config', 'vitest.unit.config.ts'],
  },
  { name: 'web', depth: 1, cmd: ['npm', '-w', 'web', 'exec', '--', 'vitest', 'run'] },
];

/** Prisma unit tests reject the sqlite fallback in server/test/setup.ts. */
function serverUnitEnv() {
  try {
    const file = path.join(ROOT, 'server/.env');
    if (!existsSync(file)) return {};
    const text = readFileSync(file, 'utf8');
    const m = text.match(/^DATABASE_URL=["']?([^"'\r\n]+)/m);
    if (!m) return {};
    const url = new URL(m[1]);
    url.pathname = '/lamna_risks_test';
    return { DATABASE_URL: url.toString() };
  } catch {
    return {};
  }
}

const args = new Set(process.argv.slice(2));
const update = args.has('--update');
const checkOnly = args.has('--check');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',');

function runSuite(suite) {
  const dir = path.join(REPORTS, suite.name);
  mkdirSync(dir, { recursive: true });
  // npm -w exec runs vitest inside the package. Absolute Windows paths break
  // vitest's coverage dir, so this path is relative to that package root.
  const relDir = `${'../'.repeat(suite.depth)}qa/reports/coverage/${suite.name}`;
  const cmd = [
    ...suite.cmd,
    '--coverage.enabled=true',
    '--coverage.reportOnFailure=true',
    '--coverage.provider=v8',
    `--coverage.reportsDirectory=${relDir}`,
    '--coverage.reporter=json-summary',
    '--coverage.reporter=lcov',
    '--coverage.reporter=text-summary',
  ];
  console.log(`\n▶ coverage: ${suite.name}`);
  const extraEnv = suite.name === 'server-unit' ? serverUnitEnv() : {};
  const res = spawnSync(cmd[0], cmd.slice(1), {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnv },
  });
  return res.status === 0;
}

function readSummary(name) {
  const file = path.join(REPORTS, name, 'coverage-summary.json');
  if (!existsSync(file)) return null;
  const total = JSON.parse(readFileSync(file, 'utf8')).total;
  return Object.fromEntries(METRICS.map((m) => [m, Number(total[m]?.pct ?? 0)]));
}

const suites = SUITES.filter((s) => !only || only.includes(s.name));
const failedRuns = [];
if (!checkOnly) {
  for (const s of suites) if (!runSuite(s)) failedRuns.push(s.name);
}

const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
const drops = [];
const next = { ...baseline };

for (const s of suites) {
  const cur = readSummary(s.name);
  if (!cur) {
    drops.push(`${s.name}: no coverage-summary.json produced`);
    continue;
  }
  const base = baseline[s.name];
  const row = METRICS.map((m) => `${m} ${cur[m].toFixed(2)}${base ? ` (base ${Number(base[m]).toFixed(2)})` : ''}`);
  console.log(`coverage ${s.name}: ${row.join(', ')}`);
  if (base) {
    for (const m of METRICS) {
      if (cur[m] + TOLERANCE < Number(base[m])) {
        drops.push(`${s.name}.${m}: ${cur[m].toFixed(2)} < baseline ${Number(base[m]).toFixed(2)}`);
      }
    }
  }
  if (update || !base) {
    next[s.name] = Object.fromEntries(
      METRICS.map((m) => [m, Math.max(cur[m], update ? 0 : Number(base?.[m] ?? 0))])
    );
  }
}

if (update || Object.keys(next).length !== Object.keys(baseline).length) {
  writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, BASELINE)}`);
}

if (failedRuns.length) {
  console.error(`\n✖ test failures in: ${failedRuns.join(', ')}`);
}
if (drops.length && !update) {
  console.error(`\n✖ coverage dropped:\n  ${drops.join('\n  ')}`);
}
process.exit(failedRuns.length || (drops.length && !update) ? 1 : 0);
