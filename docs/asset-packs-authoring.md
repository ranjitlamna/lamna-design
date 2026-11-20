# Asset pack authoring (T10.1)

Factory-ready catalog packs ship as JSON manifests plus optional GLB assets. Built-in seed packs live in `@lamna/parametric` (`ASSET_PACKS`); remote packs use `integrations/asset-packs/builtin-registry.json` as the registry template.

## Built-in seed packs

| Pack id | Contents |
|---------|----------|
| `pack:lamna-kitchen-glb-stub` | 15 kitchen base/wall/tall modules from `defaultCabinetLibrary` |
| `pack:lamna-wardrobe-glb-stub` | 12 wardrobe carcass SKUs |
| `pack:lamna-jaali-motifs` | 3 jaali panel presets |

Subscribe in **Asset packs** panel → items merge into catalog session.

## Validate

```bash
npm run validate:asset-packs
```

Checks every built-in pack: id prefix, unique item ids, positive dimensions.

## Remote registry

Set `ASSET_PACK_REGISTRY_URL` to a JSON URL matching `integrations/asset-packs/builtin-registry.json` shape. Optional `ASSET_PACK_REGISTRY_ED25519_PUBLIC_KEY` requires signed manifests.

## Authoring a new pack

1. Add parametric catalog items (or GLB + cutlist rules) under `integrations/asset-packs/<vendor>/`.
2. Manifest shape:

```json
{
  "schemaVersion": 1,
  "packId": "pack:acme-kitchen-v1",
  "name": "Acme kitchen v1",
  "vendor": "Acme",
  "items": [
    {
      "id": "pack:acme-base-600",
      "name": "Base 600",
      "type": "base",
      "defaultWidth": 600,
      "defaultHeight": 720,
      "defaultDepth": 580,
      "defaultThick": 18,
      "defaultShelves": 1,
      "defaultDrawers": 0
    }
  ]
}
```

3. Run `npm run validate:asset-packs`.
4. Register in registry JSON with `manifestUrl` or `signedManifestUrl`.

See also `docs/asset-packs-sdk.md` for API routes.
