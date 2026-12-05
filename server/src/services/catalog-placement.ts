import { collectFloorRollouts, catalogCommitBlock } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest } from '../errors.js';
import { addedPersonalModels } from '../lib/personal-model.js';

function moduleCatalogIds(state: DesignState | null | undefined): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  if (!state) return out;
  for (const floor of collectFloorRollouts(state)) {
    for (const room of floor.rooms) {
      for (const mod of room.modules ?? []) out.set(mod.id, mod.catalogItemId);
    }
  }
  return out;
}

/** Catalog ids introduced by this save. A module that already carried the same id stays. */
export function newlyPlacedCatalogIds(previous: DesignState | null | undefined, next: DesignState): string[] {
  const prior = moduleCatalogIds(previous);
  const ids = new Set<string>();
  for (const [id, catalogItemId] of moduleCatalogIds(next)) {
    if (!catalogItemId) continue;
    if (prior.get(id) === catalogItemId) continue;
    ids.add(catalogItemId);
  }
  return [...ids];
}

function purchasingStatusOf(raw: string | null): 'qualified' | 'unresolved' | 'retired' | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { purchasingStatus?: unknown };
    const status = parsed.purchasingStatus;
    if (status === 'qualified' || status === 'unresolved' || status === 'retired') return status;
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Place, duplicate, and array all create a module id or change its catalog id.
 * Historical modules keep their id and stay. Restore of an old revision does not call this.
 */
export async function assertCatalogPlacementsAllowed(
  orgId: string,
  previous: DesignState | null | undefined,
  next: DesignState,
  actorId: string,
): Promise<void> {
  const placed = addedPersonalModels(previous, next);
  if (placed.length) {
    const available = await prisma.catalogItem.findMany({where:{orgId, id:{in:placed.map(item => item.id)},
      OR:[{ownerUserId:actorId},{promotedToOrgCatalog:true}]}, select:{id:true, modelUrl:true}});
    const urls = new Map(available.map(row => [row.id,row.modelUrl]));
    for (const {url,id} of placed) {
      if (urls.get(id) !== url) throw BadRequest('This personal model is unavailable for a new design.');
    }
  }
  const ids = newlyPlacedCatalogIds(previous, next);
  if (!ids.length) return;
  const items = await prisma.catalogItem.findMany({
    where: { id: { in: ids }, OR: [{ orgId }, { orgId: null }] },
    select: { name: true, placementDefaults: true },
  });
  for (const item of items) {
    const reason = catalogCommitBlock({ name: item.name, status: purchasingStatusOf(item.placementDefaults) });
    if (reason) throw BadRequest(reason);
  }
}
