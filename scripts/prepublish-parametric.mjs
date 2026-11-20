#!/usr/bin/env node
/**
 * Pre-flight checks before `npm publish @lamna/parametric` (rev 15 gap).
 * Does not publish — reports blockers only.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = join(root, 'packages/parametric/package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));

const blockers = [];
const warnings = [];

if (pkg.dependencies?.['@lamna/cutlist-engine']?.startsWith('file:')) {
  blockers.push(
    '@lamna/cutlist-engine uses file: link — publish @lamna/cutlist-engine to npm first, then pin semver here'
  );
}

if (!existsSync(join(root, 'packages/parametric/dist/index.js'))) {
  warnings.push('dist/ missing — run npm run build --workspace=@lamna/parametric');
}

try {
  execSync('npm run typecheck --workspace=@lamna/parametric', { cwd: root, stdio: 'pipe' });
} catch {
  blockers.push('typecheck failed for @lamna/parametric');
}

try {
  execSync('npm test --workspace=@lamna/parametric', { cwd: root, stdio: 'pipe' });
} catch {
  blockers.push('tests failed for @lamna/parametric');
}

console.log(`@lamna/parametric v${pkg.version} publish readiness\n`);
if (warnings.length) {
  console.log('Warnings:');
  warnings.forEach((w) => console.log(`  - ${w}`));
}
if (blockers.length) {
  console.log('\nBlockers:');
  blockers.forEach((b) => console.log(`  ✗ ${b}`));
  console.log('\nSee packages/parametric/PUBLISH-NPM.md');
  process.exit(1);
}

console.log('Ready to publish (after npm login + version bump):');
console.log('  npm run build --workspace=@lamna/parametric');
console.log('  npm publish --workspace=@lamna/parametric --access public');
