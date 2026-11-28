import type { CutlistRow, Module, ModuleStyle } from '@lamna/types';
import { parseMachiningOps } from '@lamna/cutlist-engine';
import { isSensysCupBore, sensysArticle } from './manufacturerFittings.js';
import { hardwareDrillDecision } from './parityPilot.js';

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

export function rightHandHinge(side: NonNullable<ModuleStyle['leaves']>[number]['hingeSide'] | undefined, index: number): boolean {
  return side === 'right' || ((!side || side === 'auto') && index === 1);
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
  let nextFront = 0;
  return rows.map((row) => {
    if (/^shutter\.(?:subpanel|dado)(?:;|$)/.test(row.info)) return row;
    if (/^Sliding shutter \d+$/i.test(row.panel)) return row;
    const kind = classifyHardwarePanel(row.panel);
    if (kind === 'other') return row;
    const numbered = /^(?:Shutter|Drawer Front) (\d+)$/i.exec(row.panel);
    const index = numbered ? Number(numbered[1]) - 1 : nextFront;
    const isFront = kind === 'shutter' || kind === 'drawer-front';
    if (isFront) nextFront++;
    const leaf = isFront ? style?.leaves?.[index] : undefined;
    const right = rightHandHinge(leaf?.hingeSide, numbered ? index : 0);
    const pullKind = leaf?.pull?.kind ?? style?.pull?.kind;
    const skipHandle = pullKind === 'none' || pullKind === 'finger' || pullKind === 'recessed';
    const parsed = parseMachiningOps(row.info);
    const tokens: string[] = [];
    const height = row.length;
    const width = row.width;
    const purchasedRole = kind === 'shutter' ? ['hinge'] : kind === 'drawer-front' ? ['runner', 'slide'] : [];
    const purchasedRefs = (_mod.catalogAccessoryRefs ?? []).filter(item => purchasedRole.includes(item.role ?? ''));
    const hasSensys = kind === 'shutter' && purchasedRefs.some(ref => sensysArticle({catalogItemId:ref.catalogItemId,sku:ref.hardwareSku,brand:ref.hardwareVariant?.brand}));
    if (hasSensys) {
      const marks = row.shutterDatum ?? [];
      const selected = purchasedRefs.filter(ref => marks.some(m => m.sku === sensysArticle({
        catalogItemId:ref.catalogItemId,sku:ref.hardwareSku,brand:ref.hardwareVariant?.brand})?.sku));
      if (!selected.length) return {...row, info:appendTokens(row.info,['Shutter has no bound Sensys drilling datum.'])};
      for (const ref of selected) {
        const decision = hardwareDrillDecision(ref);
        const variant = ref.hardwareVariant;
        if (decision?.status !== 'qualified' || !variant || variant.targetPart !== row.panel ||
            variant.face !== 'B' || variant.datum !== 'shutter-back-cup-centre-inward-up-mm' ||
            !decision.holes.some(h => isSensysCupBore(decision.sku, h))) {
          tokens.push(decision?.status === 'unresolved' ? decision.reason : 'Signed Sensys cup-centre table required for this shutter back.');
          continue;
        }
        for (const mark of marks.filter(m => m.sku === decision.sku)) {
          const hand = mark.right ? 'right' : 'left';
          if (variant.handedness !== 'either' && variant.handedness !== hand) {
            tokens.push('Signed hinge table requires the other hand.');
            continue;
          }
          const holes = decision.holes.map(h => ({...h,x:mark.cupX+(mark.right?-1:1)*h.xMm,y:mark.cupY+h.yMm}));
          if (holes.some(h => h.x-h.diameterMm/2<0 || h.x+h.diameterMm/2>width ||
              h.y-h.diameterMm/2<0 || h.y+h.diameterMm/2>height || h.depthMm>row.thick)) {
            tokens.push('Signed hinge drilling extends beyond the shutter.');
            continue;
          }
          for (const h of holes) tokens.push('bore B x='+h.x+' y='+h.y+' d='+h.diameterMm+' z='+h.depthMm);
        }
      }
      return {...row,info:appendTokens(row.info,[...new Set(tokens)])};
    }
    if (purchasedRefs.length > 1) {
      tokens.push(`${purchasedRefs.map(item => item.hardwareSku ?? item.catalogItemId).join(', ')} has an ambiguous binding. Drilling stays unresolved.`);
    }
    const purchasedRef = purchasedRefs.length === 1 ? purchasedRefs[0] : undefined;
    const purchased = purchasedRef ? hardwareDrillDecision(purchasedRef, {
      panel: row.panel,
      widthMm: width,
      lengthMm: height,
      thickMm: row.thick,
      handedness: right ? 'right' : 'left',
    }) : undefined;
    if (purchasedRefs.length > 1) {
      // The ambiguous line is the only machining this panel may carry.
    } else if (kind === 'shutter' && purchased?.status === 'qualified') {
      for (const hole of purchased.holes) {
        tokens.push(`bore ${purchased.face} x=${hole.xMm} y=${hole.yMm} d=${hole.diameterMm} z=${hole.depthMm}`);
      }
    } else if (kind === 'shutter' && purchased?.status === 'unresolved') {
      if (!row.info.includes('signed manufacturer sheet required') && !row.info.includes('no hole table')) {
        tokens.push(purchased.reason);
      }
    } else if (kind === 'shutter') {
      const hasCups = parsed.bores.some((b) => b.diameter >= 30);
      const hasHandle = parsed.bores.some((b) => b.diameter > 0 && b.diameter <= 8);
      const horizontal = leaf?.hingeSide === 'top' || leaf?.hingeSide === 'bottom';
      if (!hasCups && !horizontal && leaf?.shutterSystemSku !== 'SYS-SLIDING' && !leaf?.isDrawer) {
        const hingeX = right ? Math.max(32, width - 32) : 32;
        for (const y of hingeYs(height, hingeCountForHeightMm(height))) {
          tokens.push(`bore F x=${hingeX} y=${Number(y.toFixed(3))} d=35 z=13`);
        }
      }
      if (horizontal && !hasCups && !row.info.includes('Confirm lift hardware drilling')) {
        tokens.push('Confirm lift hardware drilling');
      }
      if (!horizontal && !skipHandle && !hasHandle) {
        const handleX = right ? 40 : Math.max(32, width - 40);
        tokens.push(`bore F x=${handleX} y=${Number((height / 2).toFixed(3))} d=5 z=12`);
      }
    } else if (kind === 'drawer-front' && purchased?.status === 'unresolved') {
      if (!row.info.includes('signed manufacturer sheet required')) {
        tokens.push(purchased.reason);
      }
    } else if (kind === 'drawer-front' && purchased?.status === 'qualified') {
      for (const hole of purchased.holes) {
        tokens.push(`bore ${purchased.face} x=${hole.xMm} y=${hole.yMm} d=${hole.diameterMm} z=${hole.depthMm}`);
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
