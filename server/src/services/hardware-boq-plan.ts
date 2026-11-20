/**
 * Plan Plus Hardware-section BOQ lines from a Design construction-method pick list.
 * Matching is Hardware Master `(category, name)` — never invent a Master row.
 */

export interface HardwarePickInput {
  sku: string;
  qty: number;
  category?: string;
  panel?: string;
}

export interface HardwareMasterRow {
  id: number;
  name: string;
  category: string;
}

export interface HardwareBoqMatchedLine {
  sku: string;
  qty: number;
  hardwareTypeId: number;
  name: string;
  category: string;
}

export interface HardwareBoqPlan {
  matched: HardwareBoqMatchedLine[];
  unmatched: HardwarePickInput[];
}

export const DESIGN_HW_BOQ_TAG = 'source=lamna-design';

export function hardwareMatchKey(category: string, name: string): string {
  return `${category.trim().toLowerCase()}\0${name.trim().toLowerCase()}`;
}

export function aggregateHardwarePickList(pickList: HardwarePickInput[]): HardwarePickInput[] {
  const map = new Map<string, HardwarePickInput>();
  for (const item of pickList) {
    const sku = item.sku?.trim();
    if (!sku) continue;
    const qty = Number(item.qty);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const category = item.category?.trim() || undefined;
    const key = `${(category ?? '').toLowerCase()}\0${sku.toLowerCase()}`;
    const prev = map.get(key);
    if (prev) prev.qty += qty;
    else map.set(key, { sku, qty, category, panel: item.panel });
  }
  return [...map.values()];
}

export function planHardwareBoqLines(
  pickList: HardwarePickInput[],
  master: HardwareMasterRow[]
): HardwareBoqPlan {
  const byCatName = new Map<string, HardwareMasterRow>();
  const byName = new Map<string, HardwareMasterRow[]>();
  for (const row of master) {
    const name = row.name?.trim();
    const category = row.category?.trim() ?? '';
    if (!name) continue;
    byCatName.set(hardwareMatchKey(category, name), row);
    const nk = name.toLowerCase();
    const list = byName.get(nk) ?? [];
    list.push(row);
    byName.set(nk, list);
  }

  const matched: HardwareBoqMatchedLine[] = [];
  const unmatched: HardwarePickInput[] = [];
  for (const row of aggregateHardwarePickList(pickList)) {
    let hit: HardwareMasterRow | undefined;
    if (row.category) {
      hit = byCatName.get(hardwareMatchKey(row.category, row.sku));
    } else {
      const same = byName.get(row.sku.toLowerCase()) ?? [];
      if (same.length === 1) hit = same[0];
    }
    if (hit) {
      matched.push({
        sku: row.sku,
        qty: row.qty,
        hardwareTypeId: hit.id,
        name: hit.name,
        category: hit.category,
      });
    } else {
      unmatched.push(row);
    }
  }
  return { matched, unmatched };
}

export function designHardwareBoqDescription(sku: string, matched: boolean): string {
  return matched
    ? `${DESIGN_HW_BOQ_TAG} sku=${sku}`
    : `${DESIGN_HW_BOQ_TAG} sku=${sku} unmatched=1`;
}

export function isDesignHardwareBoqItem(item: { description?: string | null }): boolean {
  return String(item.description ?? '').includes(DESIGN_HW_BOQ_TAG);
}

export function extractHardwarePickList(input: {
  hardwarePickList?: HardwarePickInput[] | null;
  panels?: Array<{ importIntent?: Record<string, unknown> | { hardware?: HardwarePickInput[] } | null }>;
}): HardwarePickInput[] {
  if (Array.isArray(input.hardwarePickList) && input.hardwarePickList.length) {
    return input.hardwarePickList;
  }
  for (const panel of input.panels ?? []) {
    const intent = panel.importIntent;
    const hw =
      intent && typeof intent === 'object' && !Array.isArray(intent)
        ? (intent as { hardware?: HardwarePickInput[] }).hardware
        : undefined;
    if (Array.isArray(hw) && hw.length) return hw;
  }
  return [];
}
