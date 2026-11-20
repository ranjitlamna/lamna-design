#!/usr/bin/env node
/**
 * Generate stock SVG placeholder images for factory handbook machines/areas.
 * Replace files in assets/machines|areas with real photos (same filename) and rebuild.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/factory-handbook');
const BRAND = '#131f33';
const ACCENT = '#ffbd59';

const items = [
  { dir: 'machines', file: 'cold-press-front.svg', title: '100T Cold Press', sub: '4-cylinder hydraulic' },
  { dir: 'machines', file: 'cold-press-control.svg', title: 'Control Panel', sub: 'Pressure & timer' },
  { dir: 'machines', file: 'altendorf-wa8-front.svg', title: 'Altendorf WA 8', sub: 'Panel saw' },
  { dir: 'machines', file: 'altendorf-wa8-guard.svg', title: 'Blade Guard', sub: 'Safety zone' },
  { dir: 'machines', file: 'hebrock-f4-front.svg', title: 'Hebrock F4', sub: 'Edge bander' },
  { dir: 'machines', file: 'hebrock-f4-glue.svg', title: 'Glue Pot', sub: 'Temperature control' },
  { dir: 'machines', file: 'multi-boring-front.svg', title: '3-Head Multi Borer', sub: 'Line boring' },
  { dir: 'machines', file: 'multi-boring-heads.svg', title: 'Drill Heads', sub: '32mm system' },
  { dir: 'machines', file: 'pin-router-front.svg', title: 'Pin Router', sub: 'Laminate trim' },
  { dir: 'machines', file: 'cnc-router-front.svg', title: 'CNC Router', sub: '3-axis vacuum table' },
  { dir: 'machines', file: 'cnc-router-spindle.svg', title: 'Spindle & Tool', sub: 'Collet & vacuum' },
  { dir: 'areas', file: 'assembly.svg', title: 'Assembly Area', sub: 'Cabinet build station' },
  { dir: 'areas', file: 'packing.svg', title: 'Packing Area', sub: 'Protect & crate' },
  { dir: 'areas', file: 'dispatch.svg', title: 'Dispatch Area', sub: 'Loading bay' },
  { dir: 'areas', file: 'hardware-store.svg', title: 'Hardware Store', sub: 'Hinges, slides, fittings' },
];

function svg(title, sub) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${BRAND}"/>
      <stop offset="100%" stop-color="#1e3a5f"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#bg)"/>
  <rect x="80" y="80" width="1040" height="560" rx="12" fill="#ffffff" opacity="0.08"/>
  <rect x="120" y="140" width="960" height="400" rx="8" fill="#ffffff" opacity="0.12"/>
  <circle cx="600" cy="340" r="80" fill="${ACCENT}" opacity="0.35"/>
  <text x="600" y="520" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" font-weight="700" fill="#ffffff">${title}</text>
  <text x="600" y="570" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" fill="${ACCENT}">${sub}</text>
  <text x="600" y="640" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" fill="#94a3b8">Stock placeholder — replace with factory photo</text>
  <text x="1100" y="780" text-anchor="end" font-family="Arial,sans-serif" font-size="14" fill="#64748b">Lamna Plus</text>
</svg>`;
}

for (const item of items) {
  const outDir = path.join(ROOT, 'assets', item.dir);
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, item.file);
  fs.writeFileSync(out, svg(item.title, item.sub));
  console.log('wrote', path.relative(ROOT, out));
}
