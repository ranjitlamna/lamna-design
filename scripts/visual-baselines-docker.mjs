#!/usr/bin/env node
/**
 * Regenerate Linux visual baselines inside the pinned Playwright image so
 * fonts, SwiftShader WebGL and DPR match CI exactly.
 *
 *   npm run test:visual:update            update baselines
 *   npm run test:visual:update -- --check compare only (no update)
 *
 * The repo is copied into the container without node_modules (host binaries
 * are platform-specific), installed with `npm install` (the Playwright image
 * ships npm 11, which rejects `npm ci` while the cutlist-engine file override
 * is absent from the lock), and only the `tests/visual/**-snapshots` folders
 * are copied back.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARENT = path.dirname(ROOT);
const REPO = path.basename(ROOT);
const pwVersion = JSON.parse(
  readFileSync(path.join(ROOT, 'node_modules/@playwright/test/package.json'), 'utf8')
).version;
const IMAGE = `mcr.microsoft.com/playwright:v${pwVersion}-noble`;
const check = process.argv.includes('--check');

const inner = [
  'set -euo pipefail',
  'mkdir -p /work',
  `tar -C /src --exclude=node_modules --exclude=.git --exclude=.playwright-browsers --exclude=test-results --exclude=qa/reports --exclude=graphify-out -cf - ${REPO} lamnaplus/backend/cutlist-engine | tar -C /work -xf -`,
  `cd /work/${REPO}`,
  'npm install --no-audit --no-fund',
  'npm run build:packages',
  'status=0',
  `QA_E2E=1 VITE_QA_INSPECTOR=1 CI=1 npx playwright test tests/visual --project=chromium ${check ? '' : '--update-snapshots'} --reporter=line || status=$?`,
  'cd tests/visual && find . -type d -name "*-snapshots" -exec cp -r {} /out/ \\;',
  'exit $status',
].join('\n');

const args = [
  'run',
  '--rm',
  '--ipc=host',
  '-v',
  `${PARENT}:/src:ro`,
  '-v',
  `${path.join(ROOT, 'tests/visual')}:/out`,
  IMAGE,
  'bash',
  '-c',
  inner,
];

console.log(`▶ ${IMAGE} (${check ? 'check' : 'update'})`);
const res = spawnSync('docker', args, { stdio: 'inherit' });
process.exit(res.status ?? 1);
