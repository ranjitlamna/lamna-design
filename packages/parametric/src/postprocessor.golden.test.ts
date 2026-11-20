import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { CutlistRow } from '@lamna/types';
import { rowToHomagMpr, rowToBiesseCix, rowToKdtBan, rowToFelderTcn } from './postprocessor.js';
import { rowToPgmx } from './cncFormats.js';

const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../docs/cnc-validation/fixtures');

interface GoldenFixture {
  vendor: string;
  project: string;
  index: number;
  row: CutlistRow;
  expectedSnippets: string[];
}

function loadFixture(name: string): GoldenFixture {
  return JSON.parse(readFileSync(path.join(FIXTURE_DIR, name), 'utf8')) as GoldenFixture;
}

describe('postprocessor golden fixtures (machine validation)', () => {
  it('homag-side-L.json emits stable MPR snippets', () => {
    const fx = loadFixture('homag-side-L.json');
    const { filename, contents } = rowToHomagMpr(fx.row, fx.index, { project: fx.project });
    expect(filename).toMatch(/p1-0001-side-L\.mpr$/);
    for (const snippet of fx.expectedSnippets) {
      expect(contents).toContain(snippet);
    }
  });

  it('homag-side-L row also round-trips key CIX ops (cross-vendor sanity)', () => {
    const fx = loadFixture('homag-side-L.json');
    const { contents } = rowToBiesseCix(fx.row, fx.index, { project: fx.project });
    expect(contents).toMatch(/SETUP=1 TYPE=BH X=32\.00 Y=37\.00/);
    expect(contents).toMatch(/TYPE=SYS32 Y=37\.00/);
  });

  it('biesse-side-L.json emits stable CIX snippets', () => {
    const fx = loadFixture('biesse-side-L.json');
    const { filename, contents } = rowToBiesseCix(fx.row, fx.index, { project: fx.project });
    expect(filename).toMatch(/p1-0001-side-L\.cix$/);
    for (const snippet of fx.expectedSnippets) {
      expect(contents).toContain(snippet);
    }
  });

  it('scm-side-L.json emits stable PGMX snippets', () => {
    const fx = loadFixture('scm-side-L.json');
    const { filename, contents } = rowToPgmx(fx.row, fx.index, { project: fx.project, pgmxFull: true });
    expect(filename).toMatch(/p1-0001-side-L\.pgmx$/);
    for (const snippet of fx.expectedSnippets) {
      expect(contents).toContain(snippet);
    }
  });

  it('kdt-side-L.json emits stable BAN snippets', () => {
    const fx = loadFixture('kdt-side-L.json');
    const { filename, contents } = rowToKdtBan(fx.row, fx.index, { project: fx.project });
    expect(filename).toMatch(/p1-0001-side-L\.ban$/);
    for (const snippet of fx.expectedSnippets) {
      expect(contents).toContain(snippet);
    }
  });

  it('tpa-side-L.json emits stable TCN snippets', () => {
    const fx = loadFixture('tpa-side-L.json');
    const { filename, contents } = rowToFelderTcn(fx.row, fx.index, { project: fx.project });
    expect(filename).toMatch(/p1-0001-side-L\.tcn$/);
    for (const snippet of fx.expectedSnippets) {
      expect(contents).toContain(snippet);
    }
  });
});
