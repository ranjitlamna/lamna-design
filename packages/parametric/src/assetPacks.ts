import type { CatalogItem } from '@lamna/types';
import { DECOR_SEED } from './decorCatalog.js';

/**
 * Asset-pack registry. Each pack bundles a set of `CatalogItem`s — usually
 * with a `modelUrl` pointing at a CC0 / org-owned GLB — that designers can
 * "subscribe" to from the Asset-packs panel.
 *
 * v1 ships as a local stub: subscribe is purely client-side (the items get
 * merged into the catalog hook's session-local override). v2 will hit a
 * `/v1/asset-packs` endpoint that mirrors the same shape, so the UI does
 * not need to change when the server side lands.
 */
export interface AssetPack {
  id: string;
  name: string;
  vendor: string;
  description: string;
  category: 'decor' | 'kitchen' | 'wardrobe' | 'lighting' | 'misc';
  /** Items the subscriber gets, ready to be merged into the catalog. */
  items: CatalogItem[];
  /** Bytes the pack is expected to add (UI hint, not enforced). */
  approxSizeMb?: number;
}

export const ASSET_PACKS: AssetPack[] = [
  {
    id: 'pack:lamna-essentials',
    name: 'Lamna · Essentials',
    vendor: 'Lamna',
    description:
      'Sofas, dining tables, beds, plants, art frames and major appliances. Procedural placeholders — no GLB downloads.',
    category: 'decor',
    items: DECOR_SEED,
    approxSizeMb: 0,
  },
  {
    id: 'pack:lamna-kitchen-glb-stub',
    name: 'Lamna · Kitchen GLB pack (stub)',
    vendor: 'Lamna',
    description:
      'Stub for the upcoming GLB kitchen pack (modular base + wall units, sink, hob, hood). When the server lands, subscribing pulls real .glb assets.',
    category: 'kitchen',
    items: [],
    approxSizeMb: 32,
  },
  {
    id: 'pack:lamna-wardrobe-glb-stub',
    name: 'Lamna · Wardrobe GLB pack (stub)',
    vendor: 'Lamna',
    description:
      'Stub for hinged + sliding wardrobe systems with hardware-accurate hinges and runners.',
    category: 'wardrobe',
    items: [],
    approxSizeMb: 24,
  },
];

export function findAssetPack(id: string): AssetPack | undefined {
  return ASSET_PACKS.find((p) => p.id === id);
}
