#!/usr/bin/env node
/**
 * Blocking security audit against a known baseline.
 *
 * Fails when `npm audit --omit=dev` reports a high/critical advisory that is
 * not listed in qa/audit-baseline.json. Fixed advisories drop out of the
 * baseline on `--update`, so the list only shrinks over time.
 *
 *   node scripts/audit-ratchet.mjs           check
 *   node scripts/audit-ratchet.mjs --update  rewrite baseline from current audit
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'qa/audit-baseline.json');
const BLOCKING = new Set(['high', 'critical']);

const res = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
  cwd: ROOT,
  encoding: 'utf8',
  shell: process.platform === 'win32',
  maxBuffer: 64 * 1024 * 1024,
});
let report;
try {
  report = JSON.parse(res.stdout);
} catch {
  console.error('npm audit did not return JSON:\n', res.stdout?.slice(0, 2000), res.stderr?.slice(0, 2000));
  process.exit(2);
}

/** advisory key = "<package>:<GHSA url or title>" */
const current = new Map();
for (const [pkg, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vuln.via ?? []) {
    if (typeof via !== 'object' || !BLOCKING.has(via.severity)) continue;
    const key = `${pkg}:${via.url ?? via.title}`;
    current.set(key, { package: pkg, severity: via.severity, title: via.title, url: via.url ?? null });
  }
}

if (process.argv.includes('--update')) {
  const list = [...current.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => ({ key, ...v }));
  writeFileSync(BASELINE, `${JSON.stringify(list, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, BASELINE)} (${list.length} known high/critical advisories)`);
  process.exit(0);
}

const known = new Set(existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')).map((e) => e.key) : []);
const fresh = [...current.entries()].filter(([key]) => !known.has(key));
const fixed = [...known].filter((key) => !current.has(key));

console.log(`high/critical advisories: ${current.size} (baseline ${known.size})`);
if (fixed.length) console.log(`fixed since baseline (run --update to shrink it):\n  ${fixed.join('\n  ')}`);
if (fresh.length) {
  console.error(
    `\n✖ new high/critical advisories:\n${fresh
      .map(([, v]) => `  [${v.severity}] ${v.package}: ${v.title} ${v.url ?? ''}`)
      .join('\n')}`
  );
  process.exit(1);
}
console.log('✔ no new high/critical advisories');
