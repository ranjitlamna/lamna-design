#!/usr/bin/env node
/**
 * Build Lamna Plus factory handbook PDFs (EN / HI / KN / OR).
 * Usage: npm run build:factory-handbook
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { chromium } from '@playwright/test';
import { loadContent, validateContent, LOCALES } from './factory-handbook/content-loader.mjs';
import { renderFormHtml, renderHandbookHtml, renderLaminateHtml } from './factory-handbook/render-html.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/factory-handbook');
const DIST = path.join(ROOT, 'dist');
const FORM_IDS = [
  'dailyProduction',
  'qualityInspection',
  'preventiveMaintenance',
  'machineAuthorization',
  'safetyIncident',
  'attendancePolicy',
];

async function pdfFromHtml(html, outPath, browser) {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.pdf({
    path: outPath,
    format: 'A4',
    printBackground: true,
    margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' },
  });
  await page.close();
  return fs.statSync(outPath).size;
}

async function pageCount(filePath) {
  const pdf = await PDFDocument.load(fs.readFileSync(filePath));
  return pdf.getPageCount();
}

async function main() {
  const phScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'factory-handbook/generate-placeholders.mjs');
  await import(pathToFileURL(phScript).href);
  const minifixScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'factory-handbook/generate-minifix-diagrams.mjs');
  if (fs.existsSync(minifixScript)) await import(pathToFileURL(minifixScript).href);

  const contentDir = path.join(ROOT, 'content/machines');
  if (!fs.existsSync(contentDir) || fs.readdirSync(contentDir).length === 0) {
    const seedScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'factory-handbook/seed-content.mjs');
    const { main: seedMain } = await import(pathToFileURL(seedScript).href);
    seedMain();
  }

  fs.mkdirSync(path.join(DIST, 'laminate'), { recursive: true });
  fs.mkdirSync(path.join(DIST, 'forms'), { recursive: true });

  const content = loadContent(ROOT);
  validateContent(content);

  const browser = await chromium.launch({ headless: true });
  const summary = [];

  try {
    for (const lang of LOCALES) {
      const handbookPath = path.join(DIST, `lamna-plus-factory-handbook-${lang}.pdf`);
      const html = renderHandbookHtml(ROOT, content, lang);
      const bytes = await pdfFromHtml(html, handbookPath, browser);
      summary.push({ type: 'handbook', lang, path: handbookPath, bytes });

      const units = [...content.machines, ...content.areas];
      for (const unit of units) {
        const lamPath = path.join(DIST, 'laminate', `${unit.id}-${lang}.pdf`);
        const lamHtml = renderLaminateHtml(ROOT, unit, lang, content);
        await pdfFromHtml(lamHtml, lamPath, browser);
        summary.push({ type: 'laminate', lang, id: unit.id, path: lamPath });
      }

      for (const formId of FORM_IDS) {
        const formPath = path.join(DIST, 'forms', `${formId}-${lang}.pdf`);
        const formHtml = renderFormHtml(ROOT, formId, lang, content);
        await pdfFromHtml(formHtml, formPath, browser);
        summary.push({ type: 'form', lang, id: formId, path: formPath });
      }
    }
  } finally {
    await browser.close();
  }

  console.log('\n=== Lamna Plus Factory Handbook Build ===\n');
  for (const lang of LOCALES) {
    const hb = summary.find((s) => s.type === 'handbook' && s.lang === lang);
    const pages = await pageCount(hb.path);
    console.log(`${lang.toUpperCase()} handbook: ${path.relative(process.cwd(), hb.path)} (${(hb.bytes / 1024).toFixed(0)} KB, ${pages} pages)`);
    if (pages < 45) {
      console.warn(`  WARNING: ${lang} handbook may be under 45 pages (${pages} estimated)`);
    }
  }
  const laminateCount = summary.filter((s) => s.type === 'laminate').length;
  const formCount = summary.filter((s) => s.type === 'form').length;
  console.log(`\nLaminate SOPs: ${laminateCount} (${LOCALES.length} langs × ${content.machines.length + content.areas.length} units)`);
  console.log(`Forms: ${formCount}`);
  console.log(`\nOutput directory: ${DIST}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
