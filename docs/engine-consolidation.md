# Engine Consolidation (Phase 0) — pointer

Canonical specs live in the **lamnaplus** repo (it owns the consolidated engines):

- `lamnaplus/docs/architecture/engine-consolidation/adr-0001-systems-of-record.md` — ownership matrix; what is shared vs intentionally duplicated
- `lamnaplus/docs/architecture/engine-consolidation/cutlist-data-contract.md` — canonical `CutlistRow`, machining DSL, field mapping to Plus `Cutlist`/`Panel`, optimizer interchange
- `lamnaplus/docs/architecture/engine-consolidation/label-qr-payload-spec.md` — unified QR payload v1, scanner rules, migration

Summary of decisions affecting this repo:

| Concern | Decision |
|---|---|
| Cutlist engine | Single codebase `@lamna/cutlist-engine` in lamnaplus repo; consumed here at **build time**; `@lamna/parametric` re-exports it (API stable) |
| Optimizer | lamnaplus runtime API; `server/src/routes/v1/nesting.ts` becomes a proxy |
| Label/QR | lamnaplus runtime API; Design renders PDF from Plus-minted v1 payloads (`web/src/services/labels.ts`). Local `rowsToLabels` deprecated |
| Production BOQ | lamnaplus `GET /boq-sections/project/:id`; Design proxies via `/lamnaplus/projects/:id/boq-sections` |
| Quote engine | Kept here (design-time); reconciliation map to Plus `Quotation` |
| Parametric modules | Kept here (`CustomModule`); must emit canonical cutlist rows |
| Manual Plus cutlist | Additive — Design `cutlist.replace` deletes only row ids it previously pushed (`LamnaPlusCutlistLink.lpCutlistIds`); manual rows on same space-item are preserved |

Task tracking: `TASKS.md` (repo root), Phase 0.
