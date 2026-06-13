/**
 * Regenerates LayOut benchmark PDF from walkthrough fixture (T5.1).
 * Run: npm run benchmark:layout-pdf
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DesignState } from '@lamna/types';
import { buildLayoutBenchmarkSheets, collectAllUniqueRooms } from '@lamna/parametric';
import { sheetsToPdfArrayBuffer } from '../src/lib/pdfExport.js';

/** Same geometry as `e2e/fixtures/walkthrough-design.ts` (kept inline for tsx). */
const WALKTHROUGH_DESIGN_STATE: DesignState = {
  designName: 'Walkthrough Smoke',
  rooms: [
    {
      id: 'room-kitchen',
      name: 'Kitchen',
      category: 'kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 120 },
        { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 120 },
      ],
      modules: [
        {
          id: 'mod-1',
          type: 'base',
          x: 400,
          y: 400,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
        },
        {
          id: 'mod-2',
          type: 'base',
          x: 1100,
          y: 400,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
        },
      ],
    },
    {
      id: 'room-2',
      name: 'Room 2',
      category: 'other',
      walls: [
        { id: 'w5', start: { x: 4000, y: 0 }, end: { x: 7000, y: 0 }, height: 2700, thickness: 120 },
        { id: 'w6', start: { x: 7000, y: 0 }, end: { x: 7000, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w7', start: { x: 7000, y: 3000 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 120 },
      ],
      modules: [],
    },
  ],
};

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = join(root, 'docs/benchmarks');
const outFile = join(outDir, 'layout-benchmark-2026-06.pdf');

const sheets = buildLayoutBenchmarkSheets(WALKTHROUGH_DESIGN_STATE, {
  designName: WALKTHROUGH_DESIGN_STATE.designName ?? 'Walkthrough Smoke',
  paper: 'A3',
  orientation: 'landscape',
  planScale: 50,
  fixedDate: '2026-06-12',
  clientName: 'Benchmark Client',
  drawnBy: 'Lamna QA',
  projectCode: 'WT-2026-06',
  currentRevision: 1,
});

const rooms = collectAllUniqueRooms(WALKTHROUGH_DESIGN_STATE);
const pdf = sheetsToPdfArrayBuffer(sheets, rooms);
if (!pdf) {
  console.error('No sheets generated — walkthrough fixture may be missing rooms/walls.');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, Buffer.from(pdf));
console.log(`Wrote ${outFile} (${sheets.length} pages)`);
