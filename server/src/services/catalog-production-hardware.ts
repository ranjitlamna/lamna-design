import { accessoryHardwareSku, modulesInWorkscope, resolveActiveWorkscope } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
import { requireIssuedMethods } from './production-method-snapshot.js';
import { prisma } from '../db.js';
import { BadRequest } from '../errors.js';

/** Resolve pre-snapshot catalog links on this request's private copy of the saved design. */
export async function resolveLegacyHardware(state: DesignState, orgId: string): Promise<void> {
  requireIssuedMethods(state);
  const refs = modulesInWorkscope(state, resolveActiveWorkscope(state))
    .flatMap(mod => mod.catalogAccessoryRefs ?? [])
    .filter(ref => !accessoryHardwareSku(ref) && !ref.catalogItemId.startsWith('built-in:'));
  if (!refs.length) return;
  const items = await prisma.catalogItem.findMany({
    where: { id: { in: [...new Set(refs.map(ref => ref.catalogItemId))] }, OR: [{ orgId }, { orgId: null }] },
    select: { id: true, domain: true, skuCode: true, name: true },
  });
  const byId = new Map(items.map(item => [item.id, item]));
  for (const ref of refs) {
    const item = byId.get(ref.catalogItemId);
    if (!item) throw BadRequest('Linked catalog item is unavailable. Replace or remove it before release: ' + ref.catalogItemId);
    if (item.domain !== 'hardware') continue;
    if (!item.skuCode?.trim()) throw BadRequest('Add a vendor SKU to the linked hardware before release: ' + item.name);
    ref.hardwareSku = item.skuCode.trim();
  }
}
