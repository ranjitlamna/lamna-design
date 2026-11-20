# Lamna portals — routes and API surface (BI-P1)

Lamna ships four **product portals** in the web app. Each portal is a named shell with its own route prefix and role gate. Operators switch portals from the **Portal switcher** in the top bar.

| Portal | Route prefix | Minimum role (app route) | Primary API groups |
|--------|----------------|---------------------------|---------------------|
| **Designer** | `/projects`, `/design/:id`, `/manufacturing/:id`, `/component-designer` | Authenticated | `GET/PUT/PATCH/DELETE /designs/*`, `GET/POST /design-templates`, `GET /materials`, `GET /catalog-items`, `POST /designs/:id/send-to-production`, `GET/POST /comments`, `GET/POST /stylepacks/*`, `GET /quotes`, tracing / IFC / DXF / imports as used by the canvas |
| **Production** | `/production` | `production` | `GET /production-designs` (optional `?status=pending|verified`), `POST /production-designs/:id/verify-publish`, `GET /work-orders`, `GET /work-orders/:id`, `GET /work-orders/:id/coverage`, `PATCH /work-orders/:id/transition`, `POST /work-orders/:id/resync`, CNC bundle attach endpoints on work orders |
| **MES (Station)** | `/station`, `/station/:workOrderId` | Authenticated (shop floor) | Same work-order **read** and **transition** endpoints as Production; station UI is optimized for QR / tablet use |
| **Admin** | `/admin`, `/admin/project-hub`, `/admin/api-keys` | `admin` | `GET/PATCH /admin/*` (overview, users, audit, org settings, project hub, webhooks, **API keys**, catalog admin, LamnaPlus sync, render credits) |

## Notes

- **Auth** — tabled API calls (except public share) sit behind `authMiddleware` and are scoped by `orgId` from the Plus JWT **or** an org API key (`Bearer lmk_…`).
- **Publish to factory (BI-P2, unified handoff)** — Designers use **Publish to factory** in the Outputs hub (SketchUp **Outputs** flyout). Under the hood this chains `POST /api/v1/designs/:id/send-to-production` (pins a **pending** `ProductionDesign` snapshot) with the Plus release flow (cutlist, labels, work order). Body for handoff alone: `{ "mode": "shared" | "cloned" }` (default `shared`). Manufacturing rules still gate final publish when Production calls `POST /production-designs/:id/verify-publish`.
- **REQUIRE_PRODUCTION_DESIGN_FOR_WO** — when `REQUIRE_PRODUCTION_DESIGN_FOR_WO=1`, `POST /api/v1/work-orders` is rejected; work orders may only be created via `verify-publish` after a handoff.
- **LamnaPlus** — org and project metadata still originate from LamnaPlus; portal split is **Lamna Design** navigation and permissions only.
