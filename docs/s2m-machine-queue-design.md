# S2M Machine Queue — design + implementation (Phase B4)

> Shop-floor stations pull jobs from a shared queue after **Release to factory**.

## Goal

Shop-floor stations (beam saw, panel saw, CNC, edgebander) pull the next job from a shared queue instead of operators hunting PDFs in email.

## Schema (`MachineQueue`)

| Column | Type | Notes |
|--------|------|-------|
| `id` | cuid | |
| `orgId` | string | tenant scope |
| `workOrderId` | string | FK → Design `WorkOrder` |
| `stationKind` | enum | `beam-saw` \| `panel-saw` \| `cnc` \| `edgeband` |
| `priority` | int | lower = sooner |
| `status` | enum | `queued` \| `claimed` \| `in_progress` \| `done` \| `cancelled` |
| `claimedByUserId` | string? | operator lock |
| `claimedAt` | datetime? | |
| `payloadJson` | json | `{ layoutRunId?, artifactUrls[], factoryJobId }` |
| `version` | int | optimistic lock (If-Match) |
| `createdAt` | datetime | |

Indexes: `(orgId, stationKind, status, priority)`, `(workOrderId)`.

## API (Design server)

```
GET  /v1/stations/:kind/queue?limit=20     — list queued jobs for station tablet
POST /v1/stations/:kind/queue/:id/claim    — optimistic lock (If-Match / version)
POST /v1/stations/:kind/queue/:id/complete — mark done, emit MES event
```

Auth: `production` role.

Web UI: `/station/queue/:kind` (tablet-friendly pull list).

## Data flow

1. **Release to factory** enqueues rows per station kind from layout run + edgeband need.
2. Station UI polls `GET …/queue` or opens `/station/queue/beam-saw`.
3. **Claim** → operator opens work order; **complete** records MES `queue.completed`.

## Status

**IMPLEMENTED** (2026-06-13) — Prisma migration `20260613160000_machine_queue`, `machine-queue.service.ts`, `routes/v1/stations.ts`, release hook, station queue UI.

## Open questions

- Single queue in Design vs LamnaPlus as SoR for shop floor?
- How do manual Plus cutlist rows interact with queue items?
- Offline station tablets — need idempotent claim tokens?
