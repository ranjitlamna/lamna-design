import { designApi } from './api';
import { catalogCommitBlock } from '@lamna/parametric';
import type { CatalogItem } from '@lamna/types';

/** Refusal shown before a designer places or links a catalogue variant. */
export function catalogPlacementRefusal(item: Pick<CatalogItem, 'name' | 'purchasingStatus'>): string | undefined {
  return catalogCommitBlock({ name: item.name, status: item.purchasingStatus });
}

export async function moduleCopyRefusal(catalogItemId: string): Promise<string | undefined> {
  try {
    const result = await designApi.get<{ items: CatalogItem[] }>("/catalog", { params: { domain: "module" } });
    return catalogPlacementRefusal(result.data.items.find(item => item.id === catalogItemId) ?? { name: catalogItemId });
  } catch {
    return "Catalog status could not be checked. The copy was not made.";
  }
}
