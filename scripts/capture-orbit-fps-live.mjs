#!/usr/bin/env node
/**
 * Live orbit FPS capture via Playwright (rev 16 P0.1).
 * Requires dev stack: web on :5173 (or WEB_URL) with walkthrough design.
 *
 * Usage: node scripts/capture-orbit-fps-live.mjs
 * Env: WEB_URL, E2E_DESIGN_ID (optional)
 */
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.tmp-shots');
const outFile = join(outDir, 'orbit-fps-live.json');
const docFile = join(root, 'docs/benchmarks/orbit-fps-2026.md');
const designId = process.env.E2E_DESIGN_ID ?? 'e2e-walkthrough-design';
const webUrl = process.env.WEB_URL ?? 'http://127.0.0.1:5173';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await page.addInitScript(() => {
    localStorage.setItem('lamna.onboarding.v1.dismissed', '1');
  });

  await page.goto(`${webUrl}/design/${designId}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForSelector('canvas', { timeout: 45_000 }).catch(() => null);

  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  if (box) {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'middle' });
    for (let i = 0; i < 28; i++) {
      await page.mouse.move(cx + i * 5, cy + i * 3, { steps: 1 });
      await page.waitForTimeout(16);
    }
    await page.mouse.up({ button: 'middle' });
  }

  let snap = await page.evaluate(() => window.__lamnaOrbitFps ?? null);
  if (!snap) {
    snap = await page.evaluate(() => window.__lamnaDevOrbitSample?.(55) ?? null);
  }

  await browser.close();

  if (!snap) {
    console.error('No orbit FPS sample — is web dev server running?');
    process.exit(1);
  }

  const proof = {
    at: new Date().toISOString(),
    source: box ? 'playwright-orbit' : 'playwright-dev-fallback',
    webUrl,
    designId,
    snap,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile, JSON.stringify(proof, null, 2), 'utf8');

  try {
    let doc = readFileSync(docFile, 'utf8');
    const stamp = new Date().toISOString().slice(0, 10);
    const row = `| Live capture (${designId.slice(0, 12)}…) | ${snap.moduleCount} | **${snap.fps}** (${proof.source}) | ${snap.tier !== 'critical' ? 'yes' : 'no'} (≥${snap.targetFps}) | ${stamp} |`;
    if (doc.includes('## Live captures')) {
      doc = doc.replace(/\| Live capture[^\n]+\n/, `${row}\n`);
    } else {
      doc += `\n## Live captures\n\n| Scenario | Modules | Measured FPS | Pass? | Date |\n|----------|---------|--------------|-------|------|\n${row}\n`;
    }
    writeFileSync(docFile, doc, 'utf8');
  } catch {
    /* doc optional */
  }

  console.log(`Wrote ${outFile} — ${snap.fps} FPS (${snap.tier})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
