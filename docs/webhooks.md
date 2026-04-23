# Lamna signed webhooks

Subscribers receive `POST` requests with JSON body:

```json
{
  "event": "design.updated",
  "ts": "2026-04-21T12:00:00.000Z",
  "data": { "designId": "…", "revision": 12, "scope": "world" }
}
```

Header `X-Lamna-Signature: t=<unixMs>,v1=<hex>` where `v1` is HMAC-SHA256 of `${t}.${rawBody}` using the subscription secret.

## Event IDs (`WebhookEventId`)

| Event | When |
|-------|------|
| `design.updated` | Design saved, world patched, revision created |
| `quote.saved` | Quote revision persisted |
| `work_order.updated` | WO created, transitioned, resynced, artifacts attached |
| `mes.usage.recorded` | *(planned — WS-P2-20)* MES billing meter tick after shop-floor event |

Admin: **Platform → Webhooks** (`WebhooksManager` in `web/src/components/admin/PlatformExtras.tsx`) to register HTTPS URLs and comma-separated event ids.

## Retries

Deliveries are stored in `WebhookDelivery` with exponential backoff; failures keep `pending` until `maxAttempts` then move to dead state (see `webhook-delivery.service.ts`).
