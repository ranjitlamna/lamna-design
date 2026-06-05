/**
 * Optional second step for `npm run test:dwg-roundtrip`.
 * When `DWG_EXPORT_ODA_CMD` is set, runs the same placeholder contract as
 * `server/src/services/dwg-export.service.ts`: `{inDxf}` and `{outDwg}`.
 * Skips with exit 0 when unset (CI / dev laptops without ODA).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const cmd = process.env.DWG_EXPORT_ODA_CMD?.trim();
if (!cmd) {
  console.log('[dwg-oda-roundtrip] SKIP: DWG_EXPORT_ODA_CMD not set');
  process.exit(0);
}

const minimalDxf = `0
SECTION
2
HEADER
0
ENDSEC
0
SECTION
2
TABLES
0
ENDSEC
0
SECTION
2
ENTITIES
0
LINE
8
LMN_WALLS
10
0
20
0
11
5000
21
0
0
ENDSEC
0
EOF
`;

const dir = mkdtempSync(join(tmpdir(), 'lamna-oda-'));
const inDxf = join(dir, 'probe.dxf');
const outDwg = join(dir, 'probe.dwg');
writeFileSync(inDxf, minimalDxf, 'utf8');

const rendered = cmd.replaceAll('{inDxf}', inDxf).replaceAll('{outDwg}', outDwg);
const r = spawnSync(rendered, { shell: true, encoding: 'utf8' });
if (r.status !== 0) {
  console.error(r.stdout || '', r.stderr || '');
  rmSync(dir, { recursive: true, force: true });
  process.exit(r.status ?? 1);
}

const buf = readFileSync(outDwg);
if (buf.length < 32) {
  console.error('[dwg-oda-roundtrip] DWG output too small');
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
}

rmSync(dir, { recursive: true, force: true });
console.log('[dwg-oda-roundtrip] OK', buf.length, 'bytes');
