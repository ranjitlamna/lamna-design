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
| `design.stage.changed` | Project hub pipeline stage changed (where emitted) |
| `quote.saved` | Quote revision persisted |
| `quote.revision.sent` | Quote revision sent / published (where emitted) |
| `work_order.updated` | WO created, transitioned, resynced, artifacts attached |
| `render.done` / `render.failed` | Render or conversion job finalization |
| `mes.usage.recorded` | MES usage ledger write (`server/src/services/mes-usage.service.ts`) — WO create/transition, render jobs, and future shop-floor usage producers |

Admin: **Platform → Webhooks** to register HTTPS URLs, comma-separated event ids, and inspect the last 50 deliveries with **Replay** for dead rows (`web/src/routes/admin-webhooks-page.tsx` → `WebhooksManager`).

Notes:

- Lamna currently uses `work_order.updated` for work-order lifecycle events rather than a separate `wo.*` namespace.
- Public share acceptance is stored through the share APIs; there is no `share.*` webhook producer yet, so it is intentionally not listed as a subscribable event.
- The MES ledger supports `panel.cut`, but there is no shop-floor per-panel transition endpoint in the API yet. Per-panel usage should not be claimed complete until that route exists and calls `recordMesUsage({ kind: 'panel.cut', ... })`.

## Example receivers (BI-X2)

- `examples/webhook-receiver-node` — Express + `crypto` HMAC check.
- `examples/webhook-receiver-python` — stdlib HTTP + HMAC check.

Use the same `X-Lamna-Signature` scheme as above; reject older than e.g. 5 minutes on `t` in production.

## Retries

Deliveries are stored in `WebhookDelivery` with exponential backoff; failures keep `pending` until `maxAttempts` then move to dead state (see `webhook-delivery.service.ts`).
