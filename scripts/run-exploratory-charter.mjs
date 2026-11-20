#!/usr/bin/env node
/**
 * Prints charter path and runner hints for Playwright MCP / Cursor browser (Phase 4).
 * Usage: node scripts/run-exploratory-charter.mjs curved-walls-openings
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const name = process.argv[2];
if (!name) {
  console.error('Usage: node scripts/run-exploratory-charter.mjs <charter-name-without-md>');
  process.exit(1);
}
const charterPath = path.resolve('qa/charters', `${name}.md`);
const text = readFileSync(charterPath, 'utf8');
console.log(text);
console.log('\n--- Runner ---\nOpen design with QA_E2E=1, follow charter via real UI only, read window.__lamnaQA and browser-monitor logs, write qa/reports/exploratory/');
