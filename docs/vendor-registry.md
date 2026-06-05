# Vendor hardware registry (BI-C2)

Lamna can load **signed** vendor pack manifests from HTTPS URLs instead of shipping every catalog change in git. The server verifies an **Ed25519** signature on a canonical JSON manifest, caches the result in `VendorRegistryManifestCache`, and org admins **pull** a version into `VendorPackVersion` (active row) so designers see it via `GET /vendor-hardware/flat`.

## Manifest envelope

HTTP response body (JSON):

```json
{
  "manifest": {
    "schemaVersion": 1,
    "vendor": "hettich",
    "packFile": "hettich.json",
    "version": "2026.04.1",
    "updated": "2026-04-24",
    "items": [
      { "sku": "9259347", "name": "Quadro V6+ runner 450 mm", "category": "runners" }
    ]
  },
  "signature": "<base64 64-byte Ed25519 signature>"
}
```

- **Signed bytes** are UTF-8 `JSON.stringify(manifest)` with keys in this order: `schemaVersion`, `vendor`, `packFile`, `version`, optional `updated`, `items`. Signers must produce the same ordering (see `canonicalManifestUtf8` in `server/src/services/vendor-registry-manifest.service.ts`).
- **`packFile`** must match the filename under `integrations/vendor-hardware/` (e.g. `hettich.json`).
- **`signature`** is the raw 64-byte Ed25519 signature, base64-encoded.

## Environment (API host)

| Variable | Purpose |
|----------|---------|
| `VENDOR_REGISTRY_URL` | Base URL; manifest for `hettich.json` is fetched from `{base}/{hettich.json}` (URL-encoded as needed). |
| `VENDOR_REGISTRY_PACK_URLS` | JSON object mapping `packFile` → absolute URL (overrides base URL per file). |
| `VENDOR_REGISTRY_ED25519_PUBLIC_KEY` | Default vendor public key: **32 bytes** as standard base64, or **64 hex chars** (raw public key). |
| `VENDOR_REGISTRY_PUBLIC_KEYS` | JSON object `packFile` → public key string (overrides default key for that pack). |
| `VENDOR_REGISTRY_SYNC_INTERVAL_MS` | Background refresh interval (default 6h, min 2m, max 24h). |

Org JSON (`orgSettings`): optional `vendorRegistryPackUrls` (same shape as `VENDOR_REGISTRY_PACK_URLS`) is merged when an admin runs **Fetch registry (cache)** so a tenant can point at a private mirror.

## Worked example: Hettich

1. **Generate a key pair** (one-time, keep the secret key off the Lamna server). From the `server/` workspace (has `@noble/ed25519`):

   ```bash
   npx tsx -e "import * as ed from '@noble/ed25519'; const sk=ed.utils.randomPrivateKey(); const pk=await ed.getPublicKeyAsync(sk); console.log('VENDOR_SECRET_B64',Buffer.from(sk).toString('base64')); console.log('VENDOR_PUBLIC_B64',Buffer.from(pk).toString('base64'));"
   ```

2. **Publish** `https://registry.example.com/hettich.json` returning the signed envelope above. Bump `manifest.version` whenever the catalogue changes.

3. **Configure Lamna API**:

   ```env
   VENDOR_REGISTRY_URL=https://registry.example.com
   VENDOR_REGISTRY_ED25519_PUBLIC_KEY=<PUBLIC_B64>
   ```

4. **Ops**: `npm run vendor-pack-registry:sync` (in `server/`) or rely on the API process background interval. Admin UI → **Admin** → **Catalog & pricing** → **Fetch registry (cache)**.

5. **Tenant admin**: same screen → **Pull update** on `hettich.json` to activate that payload for the org. Audit actions: `vendor_registry.sync_cache`, `vendor_registry.pull`.

## Designer UX

The workspace **Vendor hardware store** panel calls `GET /vendor-hardware/store-summary`. When the cached remote version differs from the org’s active applied version, packs show an **Update available** badge (admins must still pull from Admin unless you automate pulls later).
