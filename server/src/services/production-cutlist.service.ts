/**
 * Canonical production cutlist rows — same pipeline as the canvas Cutlist panel
 * and manufacturing rule evaluation (mfg rules + scripts before Plus push).
 */
import {
  applyConstructionMethod,
  applyMfgRules,
  generateCutlist,
  moduleToCutlist,
  orgDefaultMethod,
  resolveConstructionMethod,
  resolveJobOverride,
  type ConstructionMethodTypeDefaults,
} from '@lamna/parametric';
import type { ConstructionMethod, CutlistRow, DesignState, Module, ModuleType, Space } from '@lamna/types';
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
  return modules.find((m) => row.panel.includes(m.id.slice(0, 8)));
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
): CutlistRow[] {
  if (!ctx?.methods?.size) return rows;
  const typeDefaults = resolveTypeDefaults(ctx);
  const byModule = new Map<string, CutlistRow[]>();
  const unassigned: CutlistRow[] = [];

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
    const { rows: applied } = applyConstructionMethod(modRows, method, mod);
    out.push(...applied);
  }
  return out;
}

/** Full-design production rows (rooms + floors + sweeps). */
export function buildProductionRowsFromState(
  state: DesignState,
  methodsCtx?: ProductionCutlistMethodsContext
): CutlistRow[] {
  const modules = collectModules(state);
  const sweeps = state.rooms.flatMap((r) => r.sweepSolids ?? []);
  return buildProductionRows(modules, state, sweeps, methodsCtx);
}

/** Apply mfg rules (+ scripts) to raw cutlist rows — matches CutlistPanel preview. */
export function buildProductionRows(
  modules: Module[],
  state: DesignState,
  sweeps?: Parameters<typeof generateCutlist>[2],
  methodsCtx?: ProductionCutlistMethodsContext
): CutlistRow[] {
  const raw = generateCutlist(modules, undefined, sweeps);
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
  const raw = moduleToCutlist(mod);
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
