#!/usr/bin/env node
/**
 * Elevation sales-deck parity capture (rev 15 P1.7 / BI-INF-A3).
 * Runs elevationProjection + auto-dim and writes JSON proof.
 *
 * Usage: node scripts/capture-elevation-sales-deck.mjs [designId]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.tmp-shots');
const outFile = join(outDir, 'elevation-sales-deck-proof.json');

export function salesDeckRoom() {
  return {
    id: 'sales-deck',
    name: 'Kitchen',
    walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
    modules: [
      {
        id: 'm1',
        type: 'base',
        x: 200,
        y: 50,
        width: 600,
        height: 720,
        depth: 580,
        thick: 18,
        shelves: 1,
        drawers: 0,
        material: 'mdf-18',
      },
      {
        id: 'm2',
        type: 'wall',
        x: 200,
        y: 50,
        width: 600,
        height: 720,
        depth: 320,
        thick: 18,
        shelves: 2,
        drawers: 0,
        material: 'mdf-18',
      },
      {
        id: 'ward-1',
        type: 'custom',
        x: 900,
        y: 50,
        width: 900,
        height: 2100,
        depth: 600,
        thick: 18,
        shelves: 0,
        drawers: 0,
        material: 'BWR Ply',
        customPanelsRaw: [
          {
            id: 'p-back',
            type: 'back',
            name: 'Back Panel',
            copies: 1,
            thick: 18,
            width: 864,
            length: 2064,
            material: 'BWR Ply',
            f: '',
            b: '',
            l: '',
            r: '',
          },
          {
            id: 'p-shelf-lo',
            type: 'shelf',
            name: 'Low Shelf',
            copies: 1,
            thick: 18,
            width: 864,
            length: 582,
            material: 'BWR Ply',
            f: '',
            b: '',
            l: '',
            r: '',
          },
          {
            id: 'p-shelf-mid',
            type: 'shelf',
            name: 'Mid Shelf',
            copies: 1,
            thick: 18,
            width: 864,
            length: 582,
            material: 'BWR Ply',
            f: '',
            b: '',
            l: '',
            r: '',
          },
        ],
      },
    ],
    doors: [{ id: 'd1', wallId: 'w1', position: 1900, width: 900, height: 2100 }],
    windows: [],
  };
}

async function main() {
  const {
    elevationModuleFill,
    pickElevationWall,
    projectElevationScene,
    projectModuleToWall,
    wallLen,
  } = await import(pathToFileURL(join(root, 'web/src/lib/elevationProjection.ts')).href);

  const room = salesDeckRoom();
  const wall = pickElevationWall(room);
  if (!wall) throw new Error('no elevation wall');

  const projections = room.modules
    .map((m) => projectModuleToWall(m, wall))
    .filter(Boolean)
    .map((p, i) => ({
      moduleId: room.modules[i].id,
      x: p.x,
      w: p.w,
      h: p.h,
      fill: elevationModuleFill(room.modules[i]),
    }));

  const { features, dims } = projectElevationScene(room, wall);
  const internals = features.filter(
    (f) => f.kind === 'panel' && (f.role === 'shelf' || f.role === 'back' || /shelf|back/i.test(f.name))
  );

  const span = wallLen(wall);
  const proof = {
    at: new Date().toISOString(),
    designId: process.argv[2] ?? 'fixture',
    wallSpanMm: span,
    wallHeightMm: wall.height,
    svgThumbRects: features.length,
    projections,
    features,
    dims,
    internalCount: internals.length,
    dimCount: dims.length,
    pdfParityNote: 'SheetsPanel ElevationThumb uses projectElevationScene (solids + auto-dim)',
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile, JSON.stringify(proof, null, 2), 'utf8');
  console.log(`Wrote ${outFile} (${internals.length} internals, ${dims.length} dims)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
