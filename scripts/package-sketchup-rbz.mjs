/**
 * Package Lamna SketchUp extension as an installable .rbz (zip archive).
 * Run: npm run package:sketchup-rbz
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'addins', 'sketchup');
const dist = path.join(root, 'dist');
const version = process.env.SKETCHUP_EXT_VERSION ?? '1.2.0';
const outZip = path.join(dist, `lamna_import-v${version}.zip`);
const outRbz = path.join(dist, `lamna_import-v${version}.rbz`);

fs.mkdirSync(dist, { recursive: true });
for (const f of [outZip, outRbz]) {
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

const loader = path.join(src, 'lamna_import.rb');
const folder = path.join(src, 'lamna_import');
if (!fs.existsSync(loader) || !fs.existsSync(folder)) {
  console.error('Missing addins/sketchup/lamna_import.rb or lamna_import/ folder');
  process.exit(1);
}

const ps = spawnSync(
  'powershell',
  [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${loader.replace(/'/g, "''")}','${folder.replace(/'/g, "''")}' -DestinationPath '${outZip.replace(/'/g, "''")}' -Force`,
  ],
  { stdio: 'inherit' }
);

if (ps.status !== 0) {
  console.error('Compress-Archive failed');
  process.exit(ps.status ?? 1);
}

fs.renameSync(outZip, outRbz);
console.log(`Wrote ${outRbz}`);
console.log('Install: SketchUp → Window → Extension Manager → Install Extension…');
