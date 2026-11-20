#!/usr/bin/env node
/** Publish readiness for @lamna/parametric + cutlist-engine (rev 16 P3.12). */
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

console.log('== Lamna SDK publish prep ==\n');
execSync('node scripts/prepublish-parametric.mjs', { cwd: root, stdio: 'inherit' });
console.log('\nNote: @lamna/cutlist-engine must be published from lamnaplus first.');
console.log('Then bump packages/parametric/package.json to semver ^x.y.z');
