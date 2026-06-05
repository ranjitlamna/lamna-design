/**
 * Copy `packages/parametric/assets/thumbs/*.webp` → `web/public/catalog-thumbs/`
 * so Vite serves them at `/catalog-thumbs/<slug>.webp`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'packages', 'parametric', 'assets', 'thumbs');
const DEST = path.join(ROOT, 'web', 'public', 'catalog-thumbs');

if (!fs.existsSync(SRC)) {
  // eslint-disable-next-line no-console
  console.warn('[sync-catalog-thumbs-to-public] source missing — run sync-catalog-thumbs.mjs first');
  process.exit(0);
}

fs.mkdirSync(DEST, { recursive: true });
const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.webp'));
for (const f of files) {
  fs.copyFileSync(path.join(SRC, f), path.join(DEST, f));
}
// eslint-disable-next-line no-console
console.log(`[sync-catalog-thumbs-to-public] copied ${files.length} files → ${DEST}`);
