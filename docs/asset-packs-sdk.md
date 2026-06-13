# Asset packs SDK (Phase 3.4)

Org-scoped marketplace subscriptions for curated catalog bundles, plus a
**third-party pack ingest pipeline** for org admins loading decor / module packs
without engineering involvement.

## Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/v1/asset-packs` | Bearer JWT | List built-in + remote registry packs with `subscribed` flag |
| GET | `/api/v1/asset-packs/subscriptions` | Bearer JWT | Org subscription ids only |
| POST | `/api/v1/asset-packs/:id/subscribe` | Designer+ | Subscribe org to pack |
| DELETE | `/api/v1/asset-packs/:id/subscribe` | Designer+ | Unsubscribe |

Subscriptions persist in `Org.orgSettings.subscribedAssetPackIds`.

## Remote registry

Set `ASSET_PACK_REGISTRY_URL` to a JSON manifest:

```json
{
  "schemaVersion": 1,
  "packs": [
    {
      "id": "pack:vendor-kitchen-2026",
      "name": "Vendor Kitchen 2026",
      "vendor": "Acme",
      "description": "Signed remote pack stub",
      "category": "kitchen",
      "itemCount": 0,
      "approxSizeMb": 48,
      "manifestUrl": "https://cdn.example.com/packs/kitchen-2026.json"
    }
  ]
}
```

Built-in packs from `@lamna/parametric` (`ASSET_PACKS`) always merge first; registry entries add discoverability before item payloads ship.

## Pack manifest (third-party ingest)

Org admins (or vendors) publish a **pack manifest** at `manifestUrl`. Lamna Design
does not execute arbitrary scripts — only JSON + static asset URLs.

```json
{
  "schemaVersion": 1,
  "packId": "pack:vendor-kitchen-2026",
  "name": "Vendor Kitchen 2026",
  "vendor": "Acme Corp",
  "updatedAt": "2026-06-12T00:00:00Z",
  "items": [
    {
      "skuCode": "acme-base-600",
      "name": "Acme Base 600",
      "type": "base",
      "domain": "module",
      "category": "base-cabinet",
      "defaultWidth": 600,
      "defaultHeight": 720,
      "defaultDepth": 580,
      "defaultThick": 18,
      "modelUrl": "https://cdn.example.com/packs/kitchen-2026/models/acme-base-600.glb",
      "thumbnailUrl": "https://cdn.example.com/packs/kitchen-2026/thumbs/acme-base-600.png",
      "placementDefaults": {
        "defaultFaceFinish": { "front": "laminate-walnut" },
        "defaultEdgeBands": { "front": "pvc-2mm" }
      }
    }
  ]
}
```

### Ingest flow (org admin)

1. **Subscribe** to the pack in **Asset packs** panel (`AssetPacksPanel` → `POST /asset-packs/:id/subscribe`).
2. **Sync** pulls `manifestUrl` server-side (future: `POST /asset-packs/:id/sync`) or admin uses **Catalog → Bulk GLTF zip** for a vendor-supplied archive.
3. **Dedupe** by `skuCode` then normalized `name` — duplicates are skipped with a per-file report (`CatalogBulkImport.tsx`).
4. **Thumbnails**: if `thumbnailUrl` is absent, the designer shows procedural `CatalogThumb` SVG (type/category glyph). Optional server render can be enabled later.
5. **Publish**: imported items land as org catalog rows; designers place them like any GLTF SKU.

### Bulk zip (no manifest server)

For ad-hoc vendor drops, use **Catalog panel → Bulk GLTF zip**:

- Accept `.zip` containing `.glb` / `.gltf` / `.obj`
- One catalog item per file (name = filename stem, sku = stem)
- Default dimensions 600×720×580 mm until overridden in catalog editor
- Per-file success / skip / failure report in-panel

Supports 50+ models in one zip without manual single-file uploads.

## Client (`@lamna/api-client`)

```typescript
import {
  listAssetPacks,
  subscribeAssetPack,
  unsubscribeAssetPack,
  postAiAssist,
} from '@lamna/api-client';

const packs = await listAssetPacks('https://design.example.com/api/v1', token);
await subscribeAssetPack(base, token, 'pack:lamna-essentials');
```

Web designer panel (`AssetPacksPanel`) calls the same routes via `syncAssetPacksFromServer()`.

## AI assist (related)

`POST /api/v1/ai/assist` with `action: auto_layout_kitchen` returns `patches[]` for one-step canvas apply (undo via zundo).

## Versioning

- `schemaVersion: 1` — initial manifest (items array, static URLs only).
- Breaking changes bump `schemaVersion`; Design ignores unknown versions with a toast.

## Security

- Manifest URLs must be HTTPS.
- Model URLs are fetched server-side on sync (not arbitrary user paste in production).
- Max zip size follows catalog upload limits (`CATALOG_MODEL_MAX_MB` per file after unzip).
