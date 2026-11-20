#!/usr/bin/env node
/** Instructional SVGs for 3-part minifix carcass assembly SOP. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/factory-handbook/assets/areas');
const BRAND = '#131f33';
const ACCENT = '#ffbd59';
const PANEL = '#d4a574';
const PANEL_EDGE = '#a67c52';
const METAL = '#94a3b8';
const CAM = '#475569';
const HIGHLIGHT = '#dc2626';
const GOOD = '#15803d';

function wrap(title, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720">
  <rect width="1200" height="720" fill="#f8fafc"/>
  <rect x="0" y="0" width="1200" height="56" fill="${BRAND}"/>
  <text x="24" y="36" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#fff">${title}</text>
  <text x="1176" y="36" text-anchor="end" font-family="Arial,sans-serif" font-size="14" fill="${ACCENT}">Lamna Plus · Assembly SOP</text>
  ${body}
</svg>`;
}

function panel(x, y, w, h, label) {
  return `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PANEL}" stroke="${PANEL_EDGE}" stroke-width="2"/>
  <text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="${BRAND}">${label}</text>`;
}

function badge(x, y, n, text) {
  return `
  <circle cx="${x}" cy="${y}" r="16" fill="${ACCENT}" stroke="${BRAND}" stroke-width="2"/>
  <text x="${x}" y="${y + 5}" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="${BRAND}">${n}</text>
  <text x="${x + 24}" y="${y + 5}" font-family="Arial,sans-serif" font-size="15" font-weight="600" fill="${BRAND}">${text}</text>`;
}

const parts = wrap(
  '3-Part Minifix — Component Identification',
  `
  ${panel(80, 120, 280, 420, 'Side panel (vertical)')}
  ${panel(420, 380, 520, 160, 'Bottom panel (horizontal)')}
  <!-- Part 1 anchor -->
  <rect x="155" y="280" width="48" height="48" rx="4" fill="${METAL}" stroke="${BRAND}" stroke-width="2"/>
  <text x="179" y="308" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" fill="#fff">Anchor</text>
  ${badge(80, 260, '1', 'Anchor housing — pressed/flushed into edge of vertical panel')}
  <!-- Part 2 bolt -->
  <line x1="179" y1="304" x2="520" y2="430" stroke="${METAL}" stroke-width="8" stroke-linecap="round"/>
  <circle cx="520" cy="430" r="14" fill="${METAL}" stroke="${BRAND}" stroke-width="2"/>
  ${badge(520, 390, '2', 'Connector bolt — passes through cam into anchor')}
  <!-- Part 3 cam -->
  <ellipse cx="620" cy="430" rx="36" ry="22" fill="${CAM}" stroke="${BRAND}" stroke-width="2"/>
  <path d="M 604 430 L 636 430 M 620 414 L 620 446" stroke="${ACCENT}" stroke-width="3"/>
  ${badge(680, 400, '3', 'Cam housing — sits in horizontal bore; rotated 180° to lock')}
  <rect x="80" y="580" width="1040" height="100" rx="8" fill="#fff" stroke="#cbd5e1"/>
  <text x="100" y="615" font-family="Arial,sans-serif" font-size="14" fill="${BRAND}">Typical Ebco/Hettich-style 15mm minifix set · Bore depth: anchor 12.5 mm · cam housing 13 mm · use 4 mm Allen key</text>
  <text x="100" y="645" font-family="Arial,sans-serif" font-size="13" fill="#64748b">One joint = 1 anchor + 1 bolt + 1 cam per corner connection (bottom-to-side, top-to-side)</text>
  `
);

const step1 = wrap(
  'Step 1 — Install Anchor (Part 1) in Vertical Panel Edge',
  `
  ${panel(120, 140, 320, 460, 'Side panel')}
  <rect x="400" y="300" width="60" height="60" fill="none" stroke="${HIGHLIGHT}" stroke-width="3" stroke-dasharray="8 4"/>
  <rect x="408" y="308" width="44" height="44" rx="3" fill="${METAL}" stroke="${BRAND}" stroke-width="2"/>
  <text x="432" y="336" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" fill="#fff">①</text>
  ${badge(500, 280, '1', 'Tap anchor flush with panel edge — flange must sit square')}
  ${badge(500, 320, '2', 'Check bore is 15 mm dia × 12.5 mm deep — no blow-out on face')}
  ${badge(500, 360, '3', 'Reject panel if anchor spins loose (oversize hole)')}
  <path d="M 468 330 L 540 330" stroke="${GOOD}" stroke-width="3" marker-end="url(#arr)"/>
  <defs><marker id="arr" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="${GOOD}"/></marker></defs>
  <text x="548" y="335" font-family="Arial,sans-serif" font-size="13" fill="${GOOD}">Flange flush with edge</text>
  <rect x="80" y="580" width="1040" height="90" rx="8" fill="#fef2f2" stroke="#fecaca"/>
  <text x="100" y="615" font-family="Arial,sans-serif" font-size="14" fill="${HIGHLIGHT}">Wrong: anchor recessed below edge or proud above edge — bolt will not seat</text>
  `
);

const step2 = wrap(
  'Step 2 — Insert Cam Housing (Part 3) in Horizontal Panel',
  `
  ${panel(140, 380, 520, 180, 'Bottom / top panel')}
  <ellipse cx="400" cy="470" rx="40" ry="24" fill="${CAM}" stroke="${BRAND}" stroke-width="2"/>
  <line x1="384" y1="470" x2="416" y2="470" stroke="${ACCENT}" stroke-width="4"/>
  <line x1="400" y1="454" x2="400" y2="486" stroke="${ACCENT}" stroke-width="4"/>
  ${badge(560, 420, '1', 'Press cam housing until flange contacts panel face')}
  ${badge(560, 460, '2', 'Cam slot must face the joint — arrow toward side panel')}
  ${badge(560, 500, '3', 'Do not pre-turn cam before panels are together')}
  ${panel(720, 140, 280, 400, 'Side panel (edge view)')}
  <rect x="990" y="320" width="8" height="120" fill="${PANEL_EDGE}"/>
  <text x="100" y="620" font-family="Arial,sans-serif" font-size="14" fill="${BRAND}">Horizontal bore: 15 mm × 13 mm deep, centred on panel thickness</text>
  `
);

const step3 = wrap(
  'Step 3 — Connect Panels with Bolt (Part 2) and Lock Cam',
  `
  ${panel(80, 200, 260, 380, 'Side')}
  ${panel(340, 480, 480, 140, 'Bottom')}
  <line x1="210" y1="400" x2="420" y2="520" stroke="${METAL}" stroke-width="10" stroke-linecap="round"/>
  <ellipse cx="420" cy="520" rx="34" ry="20" fill="${CAM}" stroke="${BRAND}" stroke-width="2"/>
  <path d="M 600 520 A 40 40 0 1 1 560 480" fill="none" stroke="${ACCENT}" stroke-width="4"/>
  <text x="610" y="510" font-family="Arial,sans-serif" font-size="16" font-weight="700" fill="${ACCENT}">180°</text>
  ${badge(620, 440, '1', 'Insert bolt through cam into anchor — hand-start only')}
  ${badge(620, 480, '2', 'Bring panels square; clamp diagonal before final lock')}
  ${badge(620, 520, '3', 'Turn cam 180° with 4 mm Allen until tight — do not over-torque')}
  ${badge(620, 560, '4', 'Pull test: no gap at joint; re-square if diagonal off > 1 mm')}
  <rect x="80" y="600" width="520" height="80" rx="8" fill="#f0fdf4" stroke="#bbf7d0"/>
  <text x="100" y="635" font-family="Arial,sans-serif" font-size="14" fill="${GOOD}">Correct: joint tight, cam fully rotated, no visible gap at laminate edge</text>
  <rect x="620" y="600" width="500" height="80" rx="8" fill="#fef2f2" stroke="#fecaca"/>
  <text x="640" y="635" font-family="Arial,sans-serif" font-size="14" fill="${HIGHLIGHT}">Wrong: cam only 90° — panel will separate in transit</text>
  `
);

const sequence = wrap(
  'Minifix Carcass Sequence — Typical Base Cabinet',
  `
  <rect x="60" y="100" width="240" height="200" rx="8" fill="#fff" stroke="#cbd5e1"/>
  <text x="180" y="130" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${BRAND}">A. Bottom + Left side</text>
  <text x="180" y="160" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#64748b">2 joints · 2× minifix set</text>
  <rect x="80" y="180" width="80" height="60" fill="${PANEL}" stroke="${PANEL_EDGE}"/>
  <rect x="160" y="180" width="20" height="100" fill="${PANEL}" stroke="${PANEL_EDGE}"/>

  <rect x="340" y="100" width="240" height="200" rx="8" fill="#fff" stroke="#cbd5e1"/>
  <text x="460" y="130" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${BRAND}">B. Add Right side</text>
  <text x="460" y="160" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#64748b">2 more joints · square check</text>
  <rect x="360" y="180" width="80" height="60" fill="${PANEL}" stroke="${PANEL_EDGE}"/>
  <rect x="440" y="180" width="20" height="100" fill="${PANEL}" stroke="${PANEL_EDGE}"/>
  <rect x="520" y="180" width="20" height="100" fill="${PANEL}" stroke="${PANEL_EDGE}"/>

  <rect x="620" y="100" width="240" height="200" rx="8" fill="#fff" stroke="#cbd5e1"/>
  <text x="740" y="130" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${BRAND}">C. Add Top / stretchers</text>
  <text x="740" y="160" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#64748b">Remaining minifix + back groove</text>

  <rect x="900" y="100" width="240" height="200" rx="8" fill="#fff" stroke="#cbd5e1"/>
  <text x="1020" y="130" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${BRAND}">D. Back panel</text>
  <text x="1020" y="160" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#64748b">Pin nail · final square</text>

  <text x="60" y="360" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="${BRAND}">Joint count guide (standard base unit)</text>
  <text x="60" y="390" font-family="Arial,sans-serif" font-size="13" fill="#475569">• 4 corners bottom-to-sides: 4 minifix sets</text>
  <text x="60" y="415" font-family="Arial,sans-serif" font-size="13" fill="#475569">• 4 corners top-to-sides: 4 minifix sets (or 2 if stretcher rail used)</text>
  <text x="60" y="440" font-family="Arial,sans-serif" font-size="13" fill="#475569">• Add 1 minifix every 300 mm on long runs (wall units)</text>
  <text x="60" y="480" font-family="Arial,sans-serif" font-size="13" fill="#64748b">Bore locations come from multi-boring station program — match panel QR to drawing</text>
  `
);

const files = [
  ['minifix-01-parts.svg', parts],
  ['minifix-02-anchor.svg', step1],
  ['minifix-03-cam-housing.svg', step2],
  ['minifix-04-connect-lock.svg', step3],
  ['minifix-05-carcass-sequence.svg', sequence],
];

fs.mkdirSync(OUT, { recursive: true });
for (const [name, svg] of files) {
  fs.writeFileSync(path.join(OUT, name), svg);
  console.log('wrote', name);
}
