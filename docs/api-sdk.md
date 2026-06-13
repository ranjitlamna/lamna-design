# Lamna Design API SDK (Phase 4.1)

Public HTTP surface for integrators, mobile apps, and add-ins.

## Base URL

```
https://your-design-host/api/v1
```

Auth: `Authorization: Bearer <LamnaPlus JWT>` (same token as web app).

OpenAPI: `GET /api/openapi.json`

## Core flows

### Typed client (`createLamnaClient`)

```typescript
import { createLamnaClient, TRUESHAPE_ALGORITHM_ID } from '@lamna/api-client';

const client = createLamnaClient({ baseUrl: 'https://design.example.com/api/v1', bearerToken: token });

await client.nest({ rows, boards, machine: 'cnc-router', algorithm: TRUESHAPE_ALGORITHM_ID });
const queue = await client.listStationQueue('beam-saw');
await client.claimStationJob('beam-saw', queueItemId, version);
const manifest = await client.fetchAssetPackManifest('pack:vendor-kitchen-2026');
```

Legacy one-shot helpers (`listDesigns`, `listAssetPacks`, …) remain exported from the package root.

### Designs

```typescript
import { listDesigns, createShareToken, sharePreviewUrl } from '@lamna/api-client';

const { items } = await listDesigns(base, token);
const { token: shareToken } = await createShareToken(base, bearer, designId, { scope: 'preview' });
const url = sharePreviewUrl('https://design.example.com', designId, shareToken!);
```

### Share acceptance (mobile / client portal)

```typescript
import { postShareAcceptance } from '@lamna/api-client';

await postShareAcceptance(base, designId, shareToken, {
  signerName: 'Jane Client',
  signaturePng: base64Png,
  signatureSvg: svgString,
});
```

### Asset packs

See [asset-packs-sdk.md](./asset-packs-sdk.md).

### AI assist

```typescript
import { postAiAssist, getAiStatus } from '@lamna/api-client';

const status = await getAiStatus(base, token);
const { data } = await postAiAssist(base, token, {
  action: 'auto_layout_kitchen',
  designId,
});
// data.patches — optional module placements for canvas apply
```

### Pinned BIM exports (BI-X4)

| Format | URL |
|--------|-----|
| IFC4 | `GET /designs/:id/versions/:versionId/export.ifc` |
| GLB (baked) | `GET /designs/:id/versions/:versionId/export.glb` |

GLB requires a prior room bake (`POST /designs/:id/bake/:roomId`).

### Render jobs

```
GET /render?designId=<id>
POST /render  { designId, kind, engine?, lighting? }
```

When `RENDER_AI_ENHANCE=true`, completed jobs may include `payload.aiEnhance` with before/after URLs.

## Internal (server-to-server only)

| Path | Secret | Purpose |
|------|--------|---------|
| `POST /internal/estimator/designs` | `LAMNAPLUS_WEBHOOK_SECRET` | Plus estimator → auto-furnish design |

Plus counterpart: `POST /api/internal/lamna-design/ai/assist`, `/render/enhance`.

## Webhooks

See [webhooks.md](./webhooks.md) for HMAC-signed factory + render events.
