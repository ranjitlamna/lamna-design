#!/usr/bin/env node
/**
 * Writes qa/reports/run-summary.json from JUnit, perf artifacts and visual diffs.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('qa/reports');
mkdirSync(outDir, { recursive: true });

function walk(dir, pred, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(p, pred, out);
    else if (pred(p)) out.push(p);
  }
  return out;
}

let e2eFailed = 0;
let e2ePassed = 0;
let flaky = 0;
let durationMs = null;
const junitPath = path.join(outDir, 'junit-e2e.xml');
try {
  const xml = readFileSync(junitPath, 'utf8');
  const fail = Number(xml.match(/failures="(\d+)"/)?.[1] ?? 0);
  const tests = Number(xml.match(/tests="(\d+)"/)?.[1] ?? 0);
  const time = xml.match(/\btime="([0-9.]+)"/)?.[1];
  e2eFailed = fail;
  e2ePassed = Math.max(0, tests - fail);
  durationMs = time ? Math.round(Number(time) * 1000) : null;
  flaky = (xml.match(/<flakyFailure[\s>]/g) ?? []).length;
} catch {
  /* no e2e junit yet */
}

const perf = { p95FrameMs: null, heapMB: null, geometries: null, textures: null };
const perfDir = path.join(outDir, 'perf');
if (existsSync(perfDir)) {
  const files = readdirSync(perfDir)
    .filter((f) => /^stress-\d+\.json$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const last = files.at(-1);
  if (last) {
    try {
      const body = JSON.parse(readFileSync(path.join(perfDir, last), 'utf8'));
      perf.p95FrameMs = body.perf?.frameMsP95 ?? null;
      perf.heapMB = body.perf?.jsHeapUsedMb ?? null;
      perf.geometries = body.renderer?.geometries ?? null;
      perf.textures = body.renderer?.textures ?? null;
    } catch {
      /* ignore bad perf file */
    }
  }
}

const visualDiffs = walk(path.resolve('test-results'), (p) => /-diff\.png$/i.test(p)).map((p) =>
  path.relative(process.cwd(), p).replace(/\\/g, '/')
);

const summary = {
  suite: 'lamna-design',
  commit: process.env.GITHUB_SHA ?? 'local',
  passed: e2ePassed,
  failed: e2eFailed,
  flaky,
  durationMs,
  perf,
  visualDiffs,
  generatedAt: new Date().toISOString(),
};

writeFileSync(path.join(outDir, 'run-summary.json'), JSON.stringify(summary, null, 2));
console.log('wrote qa/reports/run-summary.json', summary);
