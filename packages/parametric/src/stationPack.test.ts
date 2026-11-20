import { describe, expect, it } from 'vitest';
import {
  explodeRowsForStation,
  missingPanelKeys,
  packingCartons,
  packingKey,
  type PackRow,
} from './stationPack.js';

const rows: PackRow[] = [
  { panel: 'Left', length: 720, width: 580, thick: 18, material: 'White', copies: 1 },
  { panel: 'Right', length: 720, width: 580, thick: 18, material: 'White', copies: 1 },
  { panel: 'Top', length: 800, width: 400, thick: 18, material: 'White', copies: 1 },
];

describe('packingKey / missingPanelKeys', () => {
  it('flags panels never scanned', () => {
    const left = packingKey(rows[0]!);
    expect(missingPanelKeys(rows, [left])).toEqual([
      packingKey(rows[1]!),
      packingKey(rows[2]!),
    ]);
    expect(missingPanelKeys(rows, rows.map(packingKey))).toEqual([]);
  });
});

describe('packingCartons', () => {
  it('splits by max panels then reports volume', () => {
    const cartons = packingCartons(rows, { maxPanels: 2, maxVolumeM3: 10 });
    expect(cartons).toHaveLength(2);
    expect(cartons[0]!.panelKeys).toHaveLength(2);
    expect(cartons[1]!.panelKeys).toEqual([packingKey(rows[2]!)]);
    expect(cartons[0]!.volumeM3).toBeGreaterThan(0);
  });
});

describe('explodeRowsForStation', () => {
  it('returns exploded 2d boxes with roles for station SVG', () => {
    const exploded = explodeRowsForStation(rows);
    expect(exploded).toHaveLength(3);
    expect(exploded.map((p) => p.panel).sort()).toEqual(['Left', 'Right', 'Top']);
    expect(exploded.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(exploded.every((p) => p.width > 0 && p.height > 0)).toBe(true);
  });
});
