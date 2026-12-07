import type { CabinetFaceKey } from '../stores/workspace.store';
import { useDesignStore } from '../stores/design.store';
import { isFinishableWardrobeInsert, namedBoardCore, panelFinishKey, panelsOf } from '@lamna/parametric';
import type { StockCore } from '@lamna/types';

function catalogueFinish(name: string, id?: number | null) {
  return id && Number.isSafeInteger(id) && id > 0 ? { id, name } : undefined;
}

export function applyMaterialToModule(roomId: string, moduleId: string, material: string, stockCore?: StockCore,
  laminateMasterId?: number | null, localMaterialId?: string) {
  const outerLaminate = catalogueFinish(material, laminateMasterId);
  useDesignStore.getState().updateModule(roomId, moduleId, {
    material, outerLaminate, localMaterialId, ...(!outerLaminate && stockCore && { stockCore }),
  });
}

export function applyMaterialToFront(roomId: string, moduleId: string, id: string, material: string, stockCore?: StockCore,
  laminateMasterId?: number | null, localMaterialId?: string): boolean {
  const ds = useDesignStore.getState();
  const room = ds.state.rooms.find(r => r.id === roomId);
  const mod = room?.modules.find(m => m.id === moduleId);
  if (!mod) return false;
  const style = room?.moduleStyles?.find(s => s.moduleId === moduleId);
  const fronts = panelsOf(mod, undefined, { style }).filter(s => s.frontKey);
  const part = /^\d+$/.test(id) ? fronts[Number(id)] : fronts.find(s => s.frontKey === id);
  if (!part?.frontKey) return false;
  const key = panelFinishKey(part);
  const outer = catalogueFinish(material, laminateMasterId);
  if (outer) {
    ds.updateModule(roomId, moduleId, {
      panelMaterials: { ...mod.panelMaterials, [key]: { ...mod.panelMaterials?.[key], outer } },
    });
    return true;
  }
  const panelFinish = mod.panelFinishes?.[key];
  const prior = panelFinish ?? mod.frontFinishes?.[part.frontKey];
  const core = stockCore ?? namedBoardCore(material) ?? prior?.stockCore;
  const current = mod.panelMaterials?.[key];
  if (prior?.material === material && prior.stockCore === core && prior.localMaterialId === localMaterialId && !current?.outer) return true;
  const finish = { material, localMaterialId, ...(core && { stockCore: core }) };
  ds.updateModule(roomId, moduleId, {
    ...(panelFinish ? { panelFinishes: { ...mod.panelFinishes, [key]: finish } }
      : { frontFinishes: { ...mod.frontFinishes, [part.frontKey]: finish } }),
    ...(current?.outer && { panelMaterials: { ...mod.panelMaterials, [key]: { ...current, outer: null } } }),
  });
  return true;
}

export function applyMaterialToPanel(roomId: string, moduleId: string, id: string, material: string, stockCore?: StockCore,
  laminateMasterId?: number | null, localMaterialId?: string): boolean {
  const ds = useDesignStore.getState();
  const room = ds.state.rooms.find(r => r.id === roomId);
  const mod = room?.modules.find(m => m.id === moduleId);
  if (!mod) return false;
  const style = room?.moduleStyles?.find(s => s.moduleId === moduleId);
  const panel = panelsOf(mod, undefined, { style }).find(s => s.id === id);
  if (!panel) return false;
  if (panel.frontKey) return applyMaterialToFront(roomId, moduleId, panel.frontKey, material, stockCore, laminateMasterId, localMaterialId);
  const key = panelFinishKey(panel);
  const outer = catalogueFinish(material, laminateMasterId);
  if (outer) {
    ds.updateModule(roomId, moduleId, {
      panelMaterials: { ...mod.panelMaterials, [key]: { ...mod.panelMaterials?.[key], outer } },
    });
    return true;
  }
  const prior = mod.panelFinishes?.[key];
  const core = stockCore ?? namedBoardCore(material) ?? prior?.stockCore;
  const current = mod.panelMaterials?.[key];
  if (prior?.material === material && prior.stockCore === core && prior.localMaterialId === localMaterialId && !current?.outer) return true;
  ds.updateModule(roomId, moduleId, {
    panelFinishes: { ...mod.panelFinishes, [key]: { material, localMaterialId, ...(core && { stockCore: core }) } },
    ...(current?.outer && { panelMaterials: { ...mod.panelMaterials, [key]: { ...current, outer: null } } }),
  });
  return true;
}

export function applyMaterialToInsert(roomId: string, id: string, material: string, core?: StockCore): boolean {
  const ds = useDesignStore.getState();
  const insert = ds.state.rooms.find(r => r.id === roomId)?.wardrobeInternals?.find(w => w.id === id);
  if (!insert || !isFinishableWardrobeInsert(insert.kind)) return false;
  const stockCore = core ?? namedBoardCore(material) ?? insert.stockCore ?? namedBoardCore(insert.insertMaterial ?? '');
  if (insert.insertMaterial === material && insert.stockCore === stockCore) return true;
  ds.updateWardrobeInternal(roomId, id, { insertMaterial: material, stockCore });
  return true;
}

/** Apply a material slug to one carcass face on a module (undoable via design store). */
export function applyMaterialToModuleFace(
  roomId: string,
  moduleId: string,
  face: CabinetFaceKey,
  materialName: string,
  laminateMasterId?: number | null,
  localMaterialId?: string,
): void {
  const ds = useDesignStore.getState();
  const mod = ds.state.rooms.find((r) => r.id === roomId)?.modules.find((m) => m.id === moduleId);
  if (!mod) return;
  const faceLocalMaterialIds = { ...mod.faceLocalMaterialIds };
  if (localMaterialId) faceLocalMaterialIds[face] = localMaterialId;
  else delete faceLocalMaterialIds[face];
  ds.updateModule(roomId, moduleId, {
    faceLocalMaterialIds,
    faceFinish: {
      ...(mod.faceFinish ?? {}),
      [face]: materialName,
    },
    faceLaminate: { ...mod.faceLaminate, [face]: catalogueFinish(materialName, laminateMasterId) },
  });
}

/** Resolve panel name → carcass face for cutlist material override. */
export function panelNameToFaceKey(panel: string): CabinetFaceKey | null {
  const lower = panel.toLowerCase();
  if (lower.includes('drawer front')) return 'front';
  if (lower.includes('left panel')) return 'left';
  if (lower.includes('right panel')) return 'right';
  if (lower.includes('top panel')) return 'top';
  if (lower.includes('bottom panel')) return 'bottom';
  if (lower.includes('back panel')) return 'back';
  return null;
}
