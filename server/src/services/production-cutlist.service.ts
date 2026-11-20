/**
 * Canonical production cutlist rows — same pipeline as the canvas Cutlist panel
 * and manufacturing rule evaluation (mfg rules + scripts before Plus push).
 */
import {
  applyConstructionMethod,
  applyMachineKeepOutsToRows,
  applyMfgRules,
  generateCutlist,
  generateCutlistFromState,
  moduleToCutlist,
  orgDefaultMethod,
  resolveConstructionMethod,
  resolveJobOverride,
  type ConstructionMethodTypeDefaults,
} from '@lamna/parametric';
import type {
  ConstructionMethod,
  CutlistRow,
  DesignState,
  HardwarePickListItem,
  Module,
  ModuleStyle,
  ModuleType,
  Space,
} from '@lamna/types';
import { applyMfgRuleScripts } from './mfg-script-eval.service.js';

export type ProductionCutlistMethodsMap = Map<string, ConstructionMethod>;

export interface ProductionCutlistMethodsContext {
  methods: ProductionCutlistMethodsMap;
  typeDefaultIds?: Partial<Record<ModuleType, string>>;
}

export function collectModules(state: DesignState): Module[] {
  const out: Module[] = [];
  for (const r of state.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  }
  return out;
}

function collectModuleStyles(state: DesignState): ModuleStyle[] {
  const out: ModuleStyle[] = [];
  for (const r of state.rooms ?? []) out.push(...(r.moduleStyles ?? []));
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) out.push(...(r.moduleStyles ?? []));
  }
  return out;
}

function findRoomForModule(state: DesignState, moduleId: string): Space | undefined {
  for (const r of state.rooms ?? []) {
    if (r.modules?.some((m) => m.id === moduleId)) return r;
  }
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) {
      if (r.modules?.some((m) => m.id === moduleId)) return r;
    }
  }
  return undefined;
}

function moduleForRow(modules: Module[], row: CutlistRow): Module | undefined {
  const hit = modules.find((m) => row.panel.includes(m.id.slice(0, 8)));
  if (hit) return hit;
  if (modules.length === 1) return modules[0];
  return undefined;
}

function resolveTypeDefaults(
  ctx: ProductionCutlistMethodsContext | undefined
): ConstructionMethodTypeDefaults {
  if (!ctx?.methods?.size || !ctx.typeDefaultIds) return {};
  const out: ConstructionMethodTypeDefaults = {};
  for (const [moduleType, methodId] of Object.entries(ctx.typeDefaultIds)) {
    const method = ctx.methods.get(methodId);
    if (method) out[moduleType as ModuleType] = method;
  }
  return out;
}

function applyMethodsToRows(
  rows: CutlistRow[],
  modules: Module[],
  state: DesignState,
  ctx?: ProductionCutlistMethodsContext
): { rows: CutlistRow[]; hardwarePickList: HardwarePickListItem[] } {
  if (!ctx?.methods?.size) return { rows, hardwarePickList: [] };
  const typeDefaults = resolveTypeDefaults(ctx);
  const byModule = new Map<string, CutlistRow[]>();
  const unassigned: CutlistRow[] = [];
  const hardwarePickList: HardwarePickListItem[] = [];

  for (const row of rows) {
    const mod = moduleForRow(modules, row);
    if (!mod) {
      unassigned.push(row);
      continue;
    }
    const bucket = byModule.get(mod.id) ?? [];
    bucket.push(row);
    byModule.set(mod.id, bucket);
  }

  const out: CutlistRow[] = [...unassigned];
  for (const mod of modules) {
    const modRows = byModule.get(mod.id);
    if (!modRows?.length) continue;
    const room = findRoomForModule(state, mod.id);
    const jobOverride = resolveJobOverride(room, state, ctx.methods);
    const method =
      resolveConstructionMethod(mod, room, state, typeDefaults, jobOverride) ??
      orgDefaultMethod(ctx.methods);
    const applied = applyConstructionMethod(modRows, method, mod);
    out.push(...applied.rows);
    hardwarePickList.push(...applied.hardwarePickList);
  }
  return { rows: out, hardwarePickList };
}

export interface ProductionCutlistPackage {
  rows: CutlistRow[];
  hardwarePickList: HardwarePickListItem[];
}

/** Full-design production rows (rooms + floors + sweeps). Honours active workscope. */
export function buildProductionRowsFromState(
  state: DesignState,
  methodsCtx?: ProductionCutlistMethodsContext
): CutlistRow[] {
  return buildProductionPackageFromState(state, methodsCtx).rows;
}

export function buildProductionPackageFromState(
  state: DesignState,
  methodsCtx?: ProductionCutlistMethodsContext
): ProductionCutlistPackage {
  const modules = collectModules(state);
  const applied = applyMethodsToRows(
    enrichRows(generateCutlistFromState(state), modules, state),
    modules,
    state,
    methodsCtx
  );
  return applied;
}

function enrichRows(raw: CutlistRow[], modules: Module[], state: DesignState): CutlistRow[] {
  const ruleOpts = {
    moduleResolver: (row: CutlistRow) => moduleForRow(modules, row),
  };
  return applyMfgRuleScripts(applyMfgRules(raw, state.mfgRules ?? [], ruleOpts), state.mfgRules ?? [], ruleOpts);
}

/** Apply mfg rules (+ scripts) to raw cutlist rows — matches CutlistPanel preview. */
export function buildProductionRows(
  modules: Module[],
  state: DesignState,
  sweeps?: Parameters<typeof generateCutlist>[2],
  methodsCtx?: ProductionCutlistMethodsContext
): CutlistRow[] {
  return buildProductionPackage(modules, state, sweeps, methodsCtx).rows;
}

export function buildProductionPackage(
  modules: Module[],
  state: DesignState,
  sweeps?: Parameters<typeof generateCutlist>[2],
  methodsCtx?: ProductionCutlistMethodsContext
): ProductionCutlistPackage {
  const raw = applyMachineKeepOutsToRows(
    generateCutlist(modules, undefined, sweeps, { moduleStyles: collectModuleStyles(state) }),
    state.machineProfiles
  );
  const ruleOpts = {
    moduleResolver: (row: CutlistRow) => moduleForRow(modules, row),
  };
  const enriched = applyMfgRuleScripts(
    applyMfgRules(raw, state.mfgRules ?? [], ruleOpts),
    state.mfgRules ?? [],
    ruleOpts
  );
  return applyMethodsToRows(enriched, modules, state, methodsCtx);
}

/** Per-module rows for live sync (one cabinet at a time). */
export function buildModuleProductionRows(
  mod: Module,
  state: DesignState,
  methodsCtx?: ProductionCutlistMethodsContext
): CutlistRow[] {
  const style = collectModuleStyles(state).find((s) => s.moduleId === mod.id);
  const raw = moduleToCutlist(mod, undefined, style);
  const ruleOpts = {
    moduleResolver: () => mod,
  };
  const enriched = applyMfgRuleScripts(
    applyMfgRules(raw, state.mfgRules ?? [], ruleOpts),
    state.mfgRules ?? [],
    ruleOpts
  );
  if (!methodsCtx?.methods?.size) return enriched;
  const room = findRoomForModule(state, mod.id);
  const typeDefaults = resolveTypeDefaults(methodsCtx);
  const jobOverride = resolveJobOverride(room, state, methodsCtx.methods);
  const method =
    resolveConstructionMethod(mod, room, state, typeDefaults, jobOverride) ??
    orgDefaultMethod(methodsCtx.methods);
  return applyConstructionMethod(enriched, method, mod).rows;
}
