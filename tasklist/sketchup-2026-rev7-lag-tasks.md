# SketchUp 2026 gap — improvement tasks (rev 7 audit)

> Created from unsugared comparison rev 7 (`comparison/sketchup-2026-vs-lamna-core-design.md`).
> Mark `[x]` only when pass criteria met. Parent plan: `tasklist/lamna-lag-closure.md` Tracks 7–12.

---

## P0 — Designer parity blockers (still lag SketchUp live flow)

### R7-P0.1 Unify factory handoff verbs

**Lag:** Live audit — “Send to Production” vs Job tree “Release to factory” same intent, two APIs.

- [x] Single **“Publish to factory”** action in Outputs hub runs pin snapshot + Plus label mint in one flow (or documented single path).
- [x] SketchUp **Outputs** flyout exposes same path; Job tree uses same hook.
- [x] Update `e2e/walkthrough-retest` to use unified path.

**Pass:** Designer completes handoff from Outputs only; no Job tree archaeology.

### R7-P0.2 Render path default-on for demos

**Lag:** Category E — SketchUp AI Render works in-app; Lamna live FAIL when worker offline.

- [x] `npm run dev:full` starts render worker alongside web+API; inline Blender fallback when worker offline but `BLENDER_PATH` set.
- [x] RenderPanel: preset chips queue still without env-var editing.

**Pass:** Fresh clone → queue render → PNG completes OR clear “cloud queue” path with no silent fail.

### R7-P0.3 Collaboration MVP verification (Track 7 close-out)

**Lag:** Category F was 2/10; code shipped but pass criteria open.

- [x] Playwright: mint share link → incognito `/view/:id` → tape measure returns mm.
- [x] Server tests green: `share-revoke.test.ts`, `comments.test.ts` (CI Postgres).
- [x] E2E: two tabs same design → peer badge within 500ms (mock WS relay).

**Pass:** Track 7.1–7.4 checkboxes in `lamna-lag-closure.md` marked [x].

---

## P1 — Modular designer delight (SketchUp easier today)

### R7-P1.1 Cabinet run placement solver (Track 8.1)

**Lag:** Category A — drop 3 bases on wall still manual nudge vs SketchUp infer.

- [x] `packages/parametric/src/runPlacement.ts` — wall snap, equal gaps, corner flush.
- [x] Catalog drop uses run solver by default.
- [x] Unit + Playwright on walkthrough kitchen.

**Pass:** 3600mm wall → 3 bases equal gaps without manual move.

### R7-P1.2 K&W + hardware wizard (complete Track 10 slice)

**Lag:** Live audit — Finishes tabs exist; `KwRunApplyDialog` partial only.

- [x] Wizard: shutter style → hinge brand → laminate per run (selected modules).
- [x] Writes through construction method + face overrides; cutlist reflects changes.

**Pass:** Select wall run → wizard → hinge SKU visible in hardware schedule CSV.

### R7-P1.3 BOQ pricing when Plus linked

**Lag:** Live 25.5 m² mdf-18 @ ₹0.00 when project unlinked or materials empty.

- [x] Manufacturing + Outputs show Plus BOQ total when `lamnaPlusProjectId` set.
- [x] Clear CTA when unlinked (“Link project for priced BOQ”).

**Pass:** Linked Keya Lake project → non-zero ₹ on material sheet.

### R7-P1.4 Factory comment → station tablet (Track 7.3)

**Lag:** SketchUp has no factory anchor; Lamna ahead on concept but station UI missing.

- [x] Plus poll/webhook: comment with `anchorCutlistPanel` on released WO → station queue chip.
- [x] Design bell notification for factory replies.

**Pass:** Comment on “Side Panel L” → station tablet shows chip on matching queued panel.

---

## P2 — LayOut + content (SketchUp ecosystem scale)

### R7-P2.1 One-click A3 drawing set (Track 9.1)

**Lag:** Category D — Generate sheet set + CSVs ≠ LayOut coordinated PDF.

- [x] Outputs **“Publish drawing set”** → merged PDF (cover + index + plan + 4 elev + schedule).
- [x] &lt;60s on walkthrough design; Playwright 200 + content-type.

### R7-P2.2 Sheet scrapbook symbols (Track 9.2)

**Lag:** LayOut north arrow, door swings, scale bar drag-drop.

- [x] Built-in SVG symbols in Sheets edit mode; export in PDF.

### R7-P2.3 Factory-ready asset packs (Track 10.1)

**Lag:** Category Content 3/10 vs 3D Warehouse 10/10.

- [x] 3 seed packs (kitchen bases, wardrobe internals, jaali motifs) + validate CLI.
- [x] AssetPacksPanel subscribe → drop → cutlist correct.

### R7-P2.4 Render preset gallery (Track 11.1)

**Lag:** SketchUp AI Render presets vs env-var render pipeline.

- [x] RenderPanel chips: Interior Day, Kitchen Showcase, etc.
- [x] Factory-aware material injection in enhance prompt (T11.3).

---

## P3 — Defer unless customer-funded

### R7-P3.1 IFC4 import round-trip (Track 12.1)

### R7-P3.2 Point cloud / Scan Essentials parity doc only (Track 12.4)

### R7-P3.3 Ruby-style scripting / Extension Warehouse (Track 12 — mfg rules script editor only)

### R7-P3.4 Large-model perf benchmark vs SketchUp (Track 8.2)

---

## Closed since rev 6 (do not re-open)

| Item | Evidence |
|------|----------|
| Production pack in Outputs hub | `web/src/services/productionPack.ts` |
| Board layout PDF | `web/src/services/boardLayoutPdf.ts` |
| Wall-band plan placement | `web/src/lib/planElevationBand.ts` |
| Share viewer + revoke | `web/src/routes/view.tsx`, `server/src/routes/v1/share.ts` |
| 3D comments + camera restore | `CommentsPanel`, `CommentPinsLayer`, Prisma Comment extensions |
| Live co-view camera follow | `PresenceCameraPublisher`, `PresenceBadge` |
| Manufacturing factory comments | `web/src/routes/manufacturing.tsx` |

---

## Suggested sprint order

| Sprint | Tasks | Outcome |
|--------|-------|---------|
| **R7-S1** | P0.3 + P0.1 | Collaboration verified + single handoff |
| **R7-S2** | P1.1 + P2.1 | Run placement + drawing set PDF |
| **R7-S3** | P1.2 + P1.3 + P1.4 | K&W wizard + priced BOQ + station chip |
| **R7-S4** | P0.2 + P2.4 | Render demos + preset gallery |
| **R7-S5** | P2.3 | Content packs seed |
