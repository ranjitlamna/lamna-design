#!/usr/bin/env node
/**
 * Fails if the production web bundle contains the QA inspector global.
 * Run after `npm -w web run build`.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('web/dist');
const NEEDLE = '__lamnaQA';

async function* walk(dir) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) yield* walk(full);
    else if (ent.name.endsWith('.js')) yield full;
  }
}

async function main() {
  let hit = null;
  try {
    for await (const file of walk(dist)) {
      const text = await readFile(file, 'utf8');
      if (text.includes(NEEDLE)) {
        hit = file;
        break;
      }
    }
  } catch (err) {
    console.error('qa-inspector-prod-check: web/dist missing — build web first.', err);
    process.exit(2);
  }
  if (hit) {
    console.error(`qa-inspector-prod-check: found "${NEEDLE}" in ${hit}`);
    process.exit(1);
  }
  console.log('qa-inspector-prod-check: OK (no QA globals in production bundle)');
}

main();
