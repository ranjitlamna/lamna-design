#!/usr/bin/env node
/**
 * Gate G1 — Phase A/B playbook audit (automated presence checks).
 * Does not replace manual pilot smoke (design → WO → drift → CNC).
 * Run from repo root: `node scripts/playbook-audit.mjs`
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function exists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const checks = [
  {
    id: 'WS-P0-01',
    ok: () =>
      exists('server/src/routes/v1/world.ts') &&
      exists('server/src/services/world-import.service.ts') &&
      read('server/src/routes/v1/index.ts').includes("/world', worldRouter"),
  },
  {
    id: 'WS-P0-02',
    ok: () =>
      read('server/src/routes/v1/work-orders.ts').includes('info') &&
      read('web/src/routes/production.tsx').includes('matchesCoverageQuery'),
  },
  {
    id: 'WS-P0-03',
    ok: () =>
      read('packages/parametric/src/cncFormats.ts').includes('rowToPgmx') &&
      read('web/src/services/cnc.ts').includes('useCncFormats'),
  },
  {
    id: 'WS-P0-04',
    ok: () =>
      read('server/src/routes/v1/work-orders.ts').includes('withDiff') &&
      read('server/src/routes/v1/work-orders.ts').includes('rowDiff'),
  },
  {
    id: 'WS-P0-05',
    ok: () => {
      const sch = read('server/prisma/schema.prisma');
      const rj = sch.includes('model RenderJob') && sch.includes('payload') && sch.includes('Json?');
      return (
        rj &&
        read('server/src/routes/v1/render.ts').includes('/:id/retry') &&
        read('web/src/components/workspace/RenderPanel.tsx').includes('useRetryRenderJob')
      );
    },
  },
];

let failed = 0;
// eslint-disable-next-line no-console
console.log('Playbook audit (Phase A/B P0 signals)\n');
for (const c of checks) {
  const ok = c.ok();
  if (!ok) failed += 1;
  // eslint-disable-next-line no-console
  console.log(`${ok ? 'DONE' : 'FAIL'}\t${c.id}`);
}

if (failed > 0) {
  // eslint-disable-next-line no-console
  console.error(`\n${failed} check(s) failed — see comparison/lamna-implementation-playbook.md §3`);
  process.exit(1);
}
// eslint-disable-next-line no-console
console.log('\nAll P0 presence checks passed. Next: manual pilot smoke + doc gates (roadmap log, playbook §10, infurnia §12).');
process.exit(0);
