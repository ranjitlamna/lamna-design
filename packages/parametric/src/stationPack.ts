import { explodeModule, packagingMetrics, type ExplodedPanel } from './explodedView.js';

export type PackRow = {
  panel: string;
  length: number;
  width: number;
  thick: number;
  material: string;
  copies?: number;
};

export function packingKey(r: PackRow): string {
  return `${r.panel}|${r.length}|${r.width}|${r.thick}|${r.material}`;
}

export function missingPanelKeys(rows: PackRow[], scannedKeys: Iterable<string>): string[] {
  const seen = new Set(scannedKeys);
  return rows.map(packingKey).filter((k) => !seen.has(k));
}

export interface PackingCarton {
  index: number;
  panelKeys: string[];
  volumeM3: number;
  panelCount: number;
}

export function packingCartons(
  rows: PackRow[],
  opts?: { maxPanels?: number; maxVolumeM3?: number }
): PackingCarton[] {
  const maxPanels = Math.max(1, opts?.maxPanels ?? 8);
  const maxVolumeM3 = Math.max(0.001, opts?.maxVolumeM3 ?? 0.2);
  const cartons: PackingCarton[] = [];
  let current: PackRow[] = [];

  const flush = () => {
    if (current.length === 0) return;
    const metrics = packagingMetrics(current.map((r) => ({ ...r, copies: r.copies ?? 1 })));
    cartons.push({
      index: cartons.length + 1,
      panelKeys: current.map(packingKey),
      volumeM3: metrics.volumeM3,
      panelCount: metrics.panelCount,
    });
    current = [];
  };

  for (const row of rows) {
    const copies = row.copies && row.copies > 0 ? row.copies : 1;
    const piece: PackRow = { ...row, copies: 1 };
    for (let i = 0; i < copies; i++) {
      const trial = [...current, piece];
      const metrics = packagingMetrics(trial.map((r) => ({ ...r, copies: r.copies ?? 1 })));
      if (current.length > 0 && (trial.length > maxPanels || metrics.volumeM3 > maxVolumeM3)) {
        flush();
      }
      current.push(piece);
    }
  }
  flush();
  return cartons;
}

export interface StationExplodedBox {
  panel: string;
  key: string;
  role: ExplodedPanel['role'];
  x: number;
  y: number;
  width: number;
  height: number;
}

export function explodeRowsForStation(rows: PackRow[]): StationExplodedBox[] {
  const width = Math.max(600, ...rows.map((r) => r.length), 1);
  const depth = Math.max(400, ...rows.map((r) => r.width), 1);
  const height = Math.max(700, ...rows.map((r) => Math.max(r.length, r.width)), 1);
  const exploded = explodeModule({ width, depth, height }, rows, { factor: 0.45 });
  return exploded.map((p, i) => {
    const row = rows[i]!;
    return {
      panel: p.panel,
      key: packingKey(row),
      role: p.role,
      x: p.exploded[0],
      y: p.exploded[2],
      width: p.size[0],
      height: p.size[1],
    };
  });
}
