import { carcassGeometry, carcassWidth } from './parametricEmit.js';
import type { ParametricInput } from './types.js';

const r1 = (n: number) => Math.round(n * 10) / 10;

type Op = { type: string; kind: string; x: number; y: number; dia?: number; depth?: number; edge?: string };
type Panel = {
  panel: string;
  role: string;
  width: number;
  length: number;
  thickness: number;
  face: 'A';
  ops: Op[];
  notes: string[];
};

function blank(panel: string, role: string, width: number, length: number, thickness: number): Panel {
  return { panel, role, width: r1(width), length: r1(length), thickness, face: 'A', ops: [], notes: [] };
}

/** Server-side drilling used when the browser has not bound the wizard rules. */
export function defaultParametricMachining(mod: unknown, cfg: Record<string, unknown> = {}): { panels: Panel[] } {
  const m = (mod ?? {}) as ParametricInput;
  const construction = String(cfg.construction ?? 'cam_dowel');
  const t = m.thick || 18;
  const w = carcassWidth(m);
  const geo = carcassGeometry(m, w);
  const left = blank('Left Panel', 'side', geo.sideWidth, geo.sideLength, t);
  const right = blank('Right Panel', 'side', geo.sideWidth, geo.sideLength, t);
  const top = blank('Top Panel', 'topbottom', geo.tbWidth, geo.topLength, t);
  const bottom = blank('Bottom Panel', 'topbottom', geo.tbWidth, geo.bottomLength, t);

  if (construction !== 'none') {
    const front = 37;
    const back = r1(left.width - 37);
    const kinds = construction === 'cam_dowel' ? (['dowel', 'camBolt'] as const) : construction === 'confirmat' ? (['confirmat', 'confirmat'] as const) : (['dowel', 'dowel'] as const);
    const xs = [front, back];
    for (const side of [left, right]) {
      for (const y of [r1(t / 2), r1(side.length - t / 2)]) {
        xs.forEach((x, i) => side.ops.push({ type: 'hole', kind: kinds[i] ?? 'dowel', x, y, dia: 8, depth: 11 }));
      }
    }
    for (const horiz of [top, bottom]) {
      for (const endY of [0, r1(horiz.length)]) {
        xs.forEach((x, i) => {
          horiz.ops.push({ type: 'hole', kind: kinds[i] ?? 'dowel', x, y: endY, dia: 8, depth: 11, edge: endY === 0 ? 'y0' : 'ymax' });
        });
      }
    }
  }

  if (m.adjustableShelves?.has && (m.adjustableShelves.count ?? 0) > 0) {
    for (const side of [left, right]) {
      const yEnd = side.length - 37;
      for (const x of [37, r1(side.width - 37)]) {
        for (let y = 37; y <= yEnd + 0.001; y += 32) {
          side.ops.push({ type: 'hole', kind: 'shelf', x, y: r1(y), dia: 5, depth: 13 });
        }
      }
    }
  }

  return { panels: [left, right, top, bottom] };
}
