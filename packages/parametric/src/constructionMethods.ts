/**
 * B3 — Construction method resolution + cutlist row application.
 * Pure functions; no IO.
 */
import type {
  ConstructionMethod,
  CutlistRow,
  DesignState,
  HardwarePickListItem,
  Module,
  ModuleType,
  PanelType,
  Space,
} from '@lamna/types';
import { namedBoardCore } from './boardStock.js';
import { contextFor } from './mfgRules.js';

export type ConstructionMethodTypeDefaults = Partial<Record<ModuleType, ConstructionMethod>>;

function guessPanelType(label: string): PanelType {
  const l = label.toLowerCase();
  if (/\bleft\b/.test(l) && (l.includes('panel') || l.includes('side'))) return 'left';
  if (/\bright\b/.test(l) && (l.includes('panel') || l.includes('side'))) return 'right';
  if (/\btop\b/.test(l) && l.includes('panel')) return 'top';
  if (/\bbottom\b/.test(l) && l.includes('panel')) return 'bottom';
  if (/\bback\b/.test(l) && (l.includes('panel') || l.endsWith('back'))) return 'back';
  if (l.includes('adjustable') && l.includes('shelf')) return 'shelf_adjustable';
  if (l.includes('fixed') && l.includes('shelf')) return 'shelf_fixed';
  if (l.includes('shelf')) return 'shelf';
  if (l.includes('shutter')) return 'shutter';
  if (l.includes('facia') || l.includes('fascia')) return 'facia';
  if (l.includes('drawer') && l.includes('bottom')) return 'drawer_bottom';
  if (l.includes('drawer') && (l.includes('side') || l.includes('sides'))) return 'drawer_side';
  if (l.includes('drawer') && l.includes('back')) return 'drawer_back';
  if (l.includes('drawer')) return 'drawer_front';
  return 'other';
}

function lookupMethod(
  id: string | undefined,
  methodsById: Map<string, ConstructionMethod>
): ConstructionMethod | null {
  if (!id) return null;
  return methodsById.get(id) ?? null;
}

export function orgDefaultMethod(
  methodsById: Map<string, ConstructionMethod>
): ConstructionMethod | null {
  for (const m of methodsById.values()) {
    if (m.isOrgDefault) return m;
  }
  return null;
}

/**
 * Resolution order: job override > module-type default.
 * Callers should pass a pre-resolved job override from design/room ids when needed.
 */
export function resolveConstructionMethod(
  module: Module,
  _room: Space | undefined,
  _state: Pick<DesignState, 'constructionMethodId'>,
  typeDefaults: ConstructionMethodTypeDefaults,
  jobOverride?: ConstructionMethod | null
): ConstructionMethod | null {
  if (jobOverride) return jobOverride;
  return typeDefaults[module.type] ?? null;
}

/** Resolve design/room/job override ids before {@link resolveConstructionMethod}. */
export function resolveJobOverride(
  room: Space | undefined,
  state: Pick<DesignState, 'constructionMethodId'>,
  methodsById: Map<string, ConstructionMethod>
): ConstructionMethod | null {
  return (
    lookupMethod(state.constructionMethodId, methodsById) ??
    lookupMethod(room?.constructionMethodId, methodsById)
  );
}

export type SavedMethodSettings = Pick<DesignState, 'productionMethods' | 'constructionMethodId'>;

/** Apply the saved factory method to cabinet-owned rows, leaving room-level parts alone. */
export function applySavedConstructionMethods(rows: CutlistRow[], rooms: Space[], settings?: SavedMethodSettings) {
  const hardwarePickList: HardwarePickListItem[] = [];
  const snapshot = settings?.productionMethods;
  if (!snapshot?.methods.length || !settings) return { rows, hardwarePickList };
  const methods = new Map(snapshot.methods.map(method => [method.id, method]));
  const defaults: ConstructionMethodTypeDefaults = {};
  for (const entry of snapshot.typeDefaults) defaults[entry.moduleType] = methods.get(entry.constructionMethodId);
  const fallback = orgDefaultMethod(methods);
  const owners = new Map(rooms.flatMap(room => {
    const override = resolveJobOverride(room, settings, methods);
    return room.modules.map(mod => [mod.id, { mod, method: resolveConstructionMethod(mod, room, settings, defaults, override) ?? fallback }] as const);
  }));
  const updated = rows.map(row => {
    const owner = owners.get(row.moduleId ?? '');
    if (!owner?.method) return row;
    const applied = applyConstructionMethod([row], owner.method, owner.mod);
    hardwarePickList.push(...applied.hardwarePickList);
    return applied.rows[0]!;
  });
  return { rows: updated, hardwarePickList };
}

type EdgebandKey = keyof ConstructionMethod['edgebandSpec'];

const SUBUNIT_EDGE_KEY: Record<
  ReturnType<typeof contextFor>['subUnit'],
  EdgebandKey | undefined
> = {
  carcass: 'carcass',
  'carcass-ex-back': 'carcass',
  back: 'back',
  shelf: 'shelf',
  'drawer-front': 'drawerFront',
  'door-front': 'doorFront',
  other: 'other',
};

function applyEdgeRoleSpec(row: CutlistRow, spec: { front?: string; back?: string; left?: string; right?: string }) {
  if (spec.front !== undefined) row.f = spec.front;
  if (spec.back !== undefined) row.b = spec.back;
  if (spec.left !== undefined) row.l = spec.left;
  if (spec.right !== undefined) row.r = spec.right;
}

function materialForSubUnit(
  method: ConstructionMethod,
  subUnit: ReturnType<typeof contextFor>['subUnit']
): string | undefined {
  if (subUnit === 'back') return method.backMaterial;
  if (
    subUnit === 'carcass' ||
    subUnit === 'carcass-ex-back' ||
    subUnit === 'shelf' ||
    subUnit === 'drawer-front' ||
    subUnit === 'door-front' ||
    subUnit === 'other'
  ) {
    return method.carcassMaterial;
  }
  return undefined;
}

function hardwareMatchesPartType(
  partType: ConstructionMethod['hardware'][number]['partType'],
  subUnit: ReturnType<typeof contextFor>['subUnit']
): boolean {
  if (!partType) return true;
  return partType === subUnit;
}

/**
 * Apply a construction method to cutlist rows. Returns updated rows + hardware pick list.
 * When `method` is null, rows pass through unchanged and pick list is empty.
 */
export function applyConstructionMethod(
  rows: CutlistRow[],
  method: ConstructionMethod | null,
  mod?: Module
): { rows: CutlistRow[]; hardwarePickList: HardwarePickListItem[] } {
  if (!method) {
    return { rows, hardwarePickList: [] };
  }

  const hardwarePickList: HardwarePickListItem[] = [];
  const updated = rows.map((row) => {
    const next: CutlistRow = { ...row };
    const ctx = contextFor(row, mod, { panelType: guessPanelType(row.panel) });
    const mat = materialForSubUnit(method, ctx.subUnit);
    if (mat) {
      next.material = mat;
      const core = namedBoardCore(mat);
      if (core) next.stockCore = core;
    }

    const edgeKey = SUBUNIT_EDGE_KEY[ctx.subUnit];
    const edgeSpec = edgeKey ? method.edgebandSpec[edgeKey] : undefined;
    if (edgeSpec) applyEdgeRoleSpec(next, edgeSpec);
    if (mod?.backJoint && /^Back Panel [A-F]$/.test(next.panel)) {
      if (row.l === 'none') next.l = 'none';
      if (row.r === 'none') next.r = 'none';
    }

    for (const hw of method.hardware) {
      if (!hardwareMatchesPartType(hw.partType, ctx.subUnit)) continue;
      if (/^Sliding shutter \d+$/i.test(row.panel) && (hw.category?.toLowerCase() === 'hinge' ||
        /^(?:SYS-HINGED|BLUM-110)$/i.test(hw.sku))) continue;
      hardwarePickList.push({
        sku: hw.sku,
        qty: hw.qty * next.copies * (next.qty ?? 1),
        partType: hw.partType,
        panel: next.panel,
        ...(hw.category ? { category: hw.category } : {}),
        ...(mod?.id ? { moduleId: mod.id } : {}),
        methodId: method.id,
        methodVersion: method.updatedAt || method.createdAt || method.id,
      });
    }
    return next;
  });

  return { rows: updated, hardwarePickList };
}
