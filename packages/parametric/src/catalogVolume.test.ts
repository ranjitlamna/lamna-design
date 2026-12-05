import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { describe, it, expect, beforeAll } from 'vitest';
import { BUILTIN_CATALOG } from './builtInCatalog.js';
import { catalogThumbFileSlug } from './catalogThumbSlug.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const THUMB_DIR = path.resolve(__dirname, '..', 'assets', 'thumbs');

describe('BI-C1 catalog volume', () => {
  beforeAll(() => {
    execSync('node scripts/sync-catalog-thumbs.mjs', { cwd: ROOT, stdio: 'inherit' });
  });

  it('has at least 500 published built-in SKUs', () => {
    expect(BUILTIN_CATALOG.length).toBeGreaterThanOrEqual(500);
  });

  it('each SKU has a taxonomy triple (category / subCategory / catalogGroupSlug)', () => {
    for (const it of BUILTIN_CATALOG) {
      expect(it.category, it.id).toBeTruthy();
      expect(it.subCategory, it.id).toBeTruthy();
      expect((it as { catalogGroupSlug?: string }).catalogGroupSlug, it.id).toBeTruthy();
    }
  });

  it('each SKU has a thumbnail file under packages/parametric/assets/thumbs/', () => {
    for (const it of BUILTIN_CATALOG) {
      const id = it.id ?? it.name;
      if (it.thumbnailUrl?.startsWith('/catalog-thumbs/collections/')) {
        expect(fs.existsSync(path.join(ROOT, 'web/public', it.thumbnailUrl)), id).toBe(true);
        continue;
      }
      const file = path.join(THUMB_DIR, `${catalogThumbFileSlug(id)}.webp`);
      expect(fs.existsSync(file), file).toBe(true);
    }
  });
});
