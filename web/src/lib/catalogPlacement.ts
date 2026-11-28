import { catalogCommitBlock } from '@lamna/parametric';
import type { CatalogItem } from '@lamna/types';

/** Refusal shown before a designer places or links a catalogue variant. */
export function catalogPlacementRefusal(item: Pick<CatalogItem, 'name' | 'purchasingStatus'>): string | undefined {
  return catalogCommitBlock({ name: item.name, status: item.purchasingStatus });
}
