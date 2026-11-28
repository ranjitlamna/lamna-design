/**
 * Canonical production cutlist rows — same pipeline as the canvas Cutlist panel
 * and manufacturing rule evaluation (mfg rules + scripts before Plus push).
 */
import {
  applyConstructionMethod,
  applyMachineKeepOutsToRows,
  applyMfgRules,
  generateCutlist,
  collectRooms,
  generateCutlistForRooms,
  generateCutlistFromState,
  applySheetSchedule,
  moduleToCutlist,
  moduleAccessoryHardware,
  roomFittingHardware,
  modulesInWorkscope,
  orgDefaultMethod,
  resolveActiveWorkscope,
  resolveConstructionMethod,
  resolveJobOverride,
  type ConstructionMethodTypeDefaults,
  type EnrichedCutlistRow,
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

function savedMethods(state: DesignState): ProductionCutlistMethodsContext | undefined {
  if (!state.productionMethods?.methods.length) return undefined;
  return {
    methods: new Map(state.productionMethods.methods.map(method => [method.id, method])),
    typeDefaultIds: Object.fromEntries(state.productionMethods.typeDefaults.map(d => [d.moduleType, d.constructionMethodId])),
  };
}

export function collectModules(state: DesignState): Module[] {
  return collectRooms(state).flatMap(room => room.modules ?? []);
}

function collectModuleStyles(state: DesignState): ModuleStyle[] {
  return collectRooms(state).flatMap(room => room.moduleStyles ?? []);
}

function findRoomForModule(state: DesignState, moduleId: string): Space | undefined {
  return collectRooms(state).find(room => room.modules?.some(module => module.id === moduleId));
}

function moduleForRow(modules: Module[], row: CutlistRow): Module | undefined {
  const hit = modules.find((m) => m.id === row.moduleId) ?? modules.find((m) => row.panel.includes(m.id.slice(0, 8)));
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

function fittingPicks(rooms: Space[]) {
  const byModule = new Map<string, HardwarePickListItem[]>();
  for (const room of rooms) {
    for (const { moduleId, sku, qty } of roomFittingHardware(room)) {
      const picks = byModule.get(moduleId) ?? [];
      picks.push({ moduleId, sku, qty });
      byModule.set(moduleId, picks);
    }
  }
  return byModule;
}

function applyMethodsToRows(
  rows: CutlistRow[],
  modules: Module[],
  state: DesignState,
  ctx?: ProductionCutlistMethodsContext
): { rows: CutlistRow[]; hardwarePickList: HardwarePickListItem[] } {
  const fittings = fittingPicks(collectRooms(state));
  const explicitPicks = (mod: Module) => [...moduleAccessoryHardware(mod), ...(fittings.get(mod.id) ?? [])];
  if (!ctx?.methods?.size) return { rows, hardwarePickList: modules.flatMap(explicitPicks) };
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
    const accessories = explicitPicks(mod);
    if (!modRows?.length) { hardwarePickList.push(...accessories); continue; }
    const room = findRoomForModule(state, mod.id);
    const jobOverride = resolveJobOverride(room, state, ctx.methods);
    const method =
      resolveConstructionMethod(mod, room, state, typeDefaults, jobOverride) ??
      orgDefaultMethod(ctx.methods);
    const applied = applyConstructionMethod(modRows, method, mod);
    out.push(...applied.rows);
    const explicitSkus = new Set(accessories.map(item => item.sku.toLowerCase()));
    hardwarePickList.push(...applied.hardwarePickList.filter(item => !explicitSkus.has(item.sku.toLowerCase())), ...accessories);
  }
  return { rows: out, hardwarePickList };
}

export interface ProductionCutlistPackage {
  rows: EnrichedCutlistRow[];
  hardwarePickList: HardwarePickListItem[];
}

/** Full-design production rows (rooms + floors + sweeps). Honours active workscope. */
export function buildProductionRowsFromState(
  state: DesignState,
  methodsCtx?: ProductionCutlistMethodsContext
): EnrichedCutlistRow[] {
  return buildProductionPackageFromState(state, methodsCtx).rows;
}

export function buildProductionPackageFromState(
  state: DesignState,
  methodsCtx: ProductionCutlistMethodsContext | undefined = savedMethods(state),
  preserveOwners = false
): ProductionCutlistPackage {
  const modules = modulesInWorkscope(state, resolveActiveWorkscope(state));
  const applied = applyMethodsToRows(
    enrichRows(generateCutlistFromState(state, undefined, preserveOwners || !!methodsCtx?.methods.size || state.mfgRules?.some(rule => rule.enabled !== false)), modules, state),
    modules,
    state,
    methodsCtx
  );
  return { ...applied, rows: applySheetSchedule(applied.rows, state.stockSelections) };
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
  methodsCtx: ProductionCutlistMethodsContext | undefined = savedMethods(state)
): ProductionCutlistPackage {
  modules = modules.filter(mod => !mod.excludedFromProduction);
  const raw = applyMachineKeepOutsToRows(
    generateCutlist(modules, undefined, sweeps, { moduleStyles: collectModuleStyles(state), preserveOwners: !!methodsCtx?.methods.size || state.mfgRules?.some(rule => rule.enabled !== false) }),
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
  const applied = applyMethodsToRows(enriched, modules, state, methodsCtx);
  return { ...applied, rows: applySheetSchedule(applied.rows, state.stockSelections) };
}

/** Per-module rows and hardware. Panel names are shared across cabinets, so hardware is counted here, not on the aggregated sheet. */
export function buildModuleProductionPackage(
  mod: Module,
  state: DesignState,
  methodsCtx: ProductionCutlistMethodsContext | undefined = savedMethods(state)
): ProductionCutlistPackage {
  if (mod.excludedFromProduction) return { rows: [], hardwarePickList: [] };
  const room = findRoomForModule(state, mod.id);
  const raw = applyMachineKeepOutsToRows(room
    ? generateCutlistForRooms([room], undefined, true).filter(row => row.moduleId === mod.id)
    : moduleToCutlist(mod), state.machineProfiles);
  const ruleOpts = {
    moduleResolver: () => mod,
  };
  const enriched = applyMfgRuleScripts(
    applyMfgRules(raw, state.mfgRules ?? [], ruleOpts),
    state.mfgRules ?? [],
    ruleOpts
  );
  const accessories = [...moduleAccessoryHardware(mod), ...(room ? fittingPicks([room]).get(mod.id) ?? [] : [])];
  if (!methodsCtx?.methods?.size) return { rows: applySheetSchedule(enriched, state.stockSelections), hardwarePickList: accessories };
  const typeDefaults = resolveTypeDefaults(methodsCtx);
  const jobOverride = resolveJobOverride(room, state, methodsCtx.methods);
  const method =
    resolveConstructionMethod(mod, room, state, typeDefaults, jobOverride) ??
    orgDefaultMethod(methodsCtx.methods);
  const applied = applyConstructionMethod(enriched, method, mod);
  const explicitSkus = new Set(accessories.map(item => item.sku.toLowerCase()));
  return {
    rows: applySheetSchedule(applied.rows, state.stockSelections),
    hardwarePickList: [...applied.hardwarePickList.filter(item => !explicitSkus.has(item.sku.toLowerCase())), ...accessories],
  };
}

/** Per-module rows for live sync (one cabinet at a time). */
export function buildModuleProductionRows(
  mod: Module,
  state: DesignState,
  methodsCtx?: ProductionCutlistMethodsContext
): CutlistRow[] {
  return buildModuleProductionPackage(mod, state, methodsCtx).rows;
}
