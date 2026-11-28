/**
 * Compare sheet counts: maxrects backend vs strip (legacy).
 * Run: node backend/cutlist-engine/scripts/benchmark-sheet-count.mjs
 */
import { nestPanelsGuillotine } from '../dist/index.js';
const board2135 = { material: 'PLY-18', thick: 18, width: 1220, length: 2135, kerf: 4 };
const board2440 = { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 4 };

const row = (over) => ({
  panel: over.panel ?? 'Side',
  copies: over.copies ?? 1,
  thick: 18,
  width: over.width ?? 560,
  length: over.length ?? 720,
  material: 'PLY-18',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
  ...over,
});

const kitchen = [
  row({ panel: 'Left Panel', width: 560, length: 720, copies: 2 }),
  row({ panel: 'Right Panel', width: 560, length: 720, copies: 2 }),
  row({ panel: 'Bottom Panel', width: 964, length: 560, copies: 2 }),
  row({ panel: 'Top Panel', width: 964, length: 560, copies: 1 }),
  row({ panel: 'Back Panel', width: 964, length: 684, copies: 1 }),
  row({ panel: 'Shelf 1', width: 964, length: 542, copies: 2 }),
];

function bench(label, board, rows) {
  const res = nestPanelsGuillotine(rows, [board], {
    machine: 'panel-saw',
    stockTrim: 5,
    partPadding: 0,
    rotation: true,
    packingStrategy: 'low-waste',
  });
  const waste = ((1 - res.summary.overallUtilization) * 100).toFixed(1);
  console.log(`${label}: ${res.boards.length} sheets, waste ${waste}%, algo ${res.algorithm}, unplaced ${res.unplaced.length}`);
}

bench('kitchen 1220x2135', board2135, kitchen);
bench('kitchen 1220x2440', board2440, kitchen);

// User-like large panel + small mix
const mixed = [
  row({ panel: 'TV Panel', width: 1198.4, length: 1198.4, copies: 1 }),
  row({ panel: 'Queen Top', width: 746, length: 1526, copies: 2 }),
  row({ panel: 'Tandem', width: 463.4, length: 490.4, copies: 4 }),
  row({ panel: 'Dr Side', width: 148.4, length: 450, copies: 20 }),
  row({ panel: 'Rail', width: 58, length: 1182.4, copies: 6 }),
];

bench('mixed 1220x2135', board2135, mixed);

const res = nestPanelsGuillotine(mixed, [board2135], { machine: 'panel-saw', stockTrim: 5, rotation: true, packingStrategy: 'low-waste' });
if (res.unplaced.length) {
  console.log('unplaced:', res.unplaced.map((p) => p.panel));
}
