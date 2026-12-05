/**
 * BI-C1 — materialise one `.webp` per built-in catalog SKU under
 * `packages/parametric/assets/thumbs/` (placeholder bytes, valid RIFF WEBP).
 *
 * Rebuilds `@lamna/parametric` when `dist/` is missing or older than sources.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PARAM = path.join(ROOT, 'packages/parametric');
const DIST = path.join(PARAM, 'dist', 'builtInCatalog.js');
const SRC_IDX = path.join(PARAM, 'src', 'builtInCatalog.ts');
const THUMB_DIR = path.join(PARAM, 'assets', 'thumbs');

/** 38-byte minimal lossy WebP (1×1). */
const MINI_WEBP = Buffer.from(
  'UklGRiIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
  'base64'
);

function needsParametricBuild() {
  if (!fs.existsSync(DIST)) return true;
  const srcM = Math.max(
    fs.statSync(SRC_IDX).mtimeMs,
    fs.statSync(path.join(PARAM, 'src', 'defaultCabinetLibrary.ts')).mtimeMs,
    fs.statSync(path.join(PARAM, 'src', 'decorCatalog.ts')).mtimeMs,
    fs.statSync(path.join(PARAM, 'src', 'kitchenCollections.ts')).mtimeMs,
    fs.statSync(path.join(PARAM, 'src', 'catalogVolumeExpansion.ts')).mtimeMs
  );
  return fs.statSync(DIST).mtimeMs < srcM;
}

function slug(id) {
  const s = id
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
  return s.length > 0 ? s : 'sku';
}

if (needsParametricBuild()) {
  execSync('npm run build --workspace=@lamna/parametric', { cwd: ROOT, stdio: 'inherit' });
}

const mod = await import(pathToFileURL(DIST).href);
const { BUILTIN_CATALOG } = mod;

fs.mkdirSync(THUMB_DIR, { recursive: true });
let written = 0;
for (const item of BUILTIN_CATALOG) {
  if (item.thumbnailUrl?.startsWith('/catalog-thumbs/collections/')) continue;
  const id = item.id ?? item.name;
  const name = `${slug(id)}.webp`;
  const dest = path.join(THUMB_DIR, name);
  if (!fs.existsSync(dest)) {
    fs.writeFileSync(dest, MINI_WEBP);
    written++;
  }
}

// eslint-disable-next-line no-console
console.log(
  `[sync-catalog-thumbs] ${BUILTIN_CATALOG.length} SKUs → ${THUMB_DIR} (${written} new files)`
);
