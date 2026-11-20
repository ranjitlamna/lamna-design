import type { CutlistRow, Module, ModuleStyle } from '@lamna/types';
import { parseMachiningOps } from '@lamna/cutlist-engine';

/** Factory hinge table (same bands Plus quotation uses). */
export function hingeCountForHeightMm(heightMm: number): number {
  if (heightMm < 200) return 0;
  if (heightMm <= 900) return 2;
  if (heightMm <= 1700) return 3;
  if (heightMm <= 2100) return 4;
  return 5;
}

function hingeYs(heightMm: number, count: number): number[] {
  if (count <= 0) return [];
  const inset = Math.min(100, Math.max(32, heightMm / 6));
  if (count === 1) return [heightMm / 2];
  const span = Math.max(0, heightMm - 2 * inset);
  return Array.from({ length: count }, (_, i) => inset + (span * i) / (count - 1));
}

function classifyHardwarePanel(name: string): 'shutter' | 'drawer-front' | 'side' | 'other' {
  const n = name.toLowerCase();
  if (/drawer/.test(n)) {
    if (/\bfront\b/.test(n) && !/box|side|back|bottom/.test(n)) return 'drawer-front';
    return 'other';
  }
  if (/skirting|blind panel|rail/.test(n)) return 'other';
  if (/shutter|^door|facia|fascia/.test(n)) return 'shutter';
  if (/\b(left|right)\b/.test(n)) return 'side';
  return 'other';
}

function hingeSideOf(style?: ModuleStyle): 'left' | 'right' {
  const side = style?.leaves?.[0]?.hingeSide;
  return side === 'right' ? 'right' : 'left';
}

function appendTokens(info: string, tokens: string[]): string {
  const extra = tokens.join('; ');
  if (!extra) return info;
  if (!info.trim()) return extra;
  return `${info.trim()}; ${extra}`;
}

/**
 * Panel-local machining DSL for factory push (Plus `machining_json`).
 * Skips cup / handle / system32 tokens that are already present so re-apply is idempotent.
 */
export function applyHardwareMachiningToModuleRows(
  rows: CutlistRow[],
  _mod: Module,
  style?: ModuleStyle
): CutlistRow[] {
  const hinge = hingeSideOf(style);
  const skipHandle = style?.pull?.kind === 'none';
  return rows.map((row) => {
    const kind = classifyHardwarePanel(row.panel);
    if (kind === 'other') return row;
    const parsed = parseMachiningOps(row.info);
    const tokens: string[] = [];
    const height = row.length;
    const width = row.width;
    if (kind === 'shutter') {
      const hasCups = parsed.bores.some((b) => b.diameter >= 30);
      const hasHandle = parsed.bores.some((b) => b.diameter > 0 && b.diameter <= 8);
      if (!hasCups) {
        const hingeX = hinge === 'left' ? 32 : Math.max(32, width - 32);
        for (const y of hingeYs(height, hingeCountForHeightMm(height))) {
          tokens.push(`bore F x=${hingeX} y=${Number(y.toFixed(3))} d=35 z=13`);
        }
      }
      if (!skipHandle && !hasHandle) {
        const handleX = hinge === 'left' ? Math.max(32, width - 40) : 40;
        tokens.push(`bore F x=${handleX} y=${Number((height / 2).toFixed(3))} d=5 z=12`);
      }
    } else if (kind === 'drawer-front') {
      const hasHandle = parsed.bores.some((b) => b.diameter > 0 && b.diameter <= 8);
      if (!skipHandle && !hasHandle) {
        tokens.push(`bore F x=${Number((width / 2).toFixed(3))} y=${Number((height / 2).toFixed(3))} d=5 z=12`);
      }
    } else if (kind === 'side') {
      if (parsed.system32.length === 0) {
        tokens.push('system32 F y=37 d=5 z=13');
      }
    }
    if (!tokens.length) return row;
    return { ...row, info: appendTokens(row.info ?? '', tokens) };
  });
}
