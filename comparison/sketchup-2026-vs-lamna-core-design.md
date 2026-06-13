# SketchUp 2026 vs Lamna Core Design — comparison (rev 7)

> Source: rev 6 + **code audit** (13 Jun 2026 PM) — Track 7 partial, live-audit P0/P1 fixes.
> Canvas: `canvases/sketchup-2026-vs-lamna-core-design.canvas.tsx` (rev 7).
> Prior: `comparison/live-kitchen-audit-2026-06-13.md` (WebBridge live flow).

## No-sugar headline

**Lamna wins** modular interior + Indian factory workflows (cutlist → nest → CNC → labels → station queue).
**SketchUp wins** general modeling trust, LayOut DTP depth, 3D Warehouse scale, Scan Essentials, and turnkey AI Render credits.

**Rev 7 shift:** Designer export path and collaboration moved from “missing” to **partial**. Factory backend was never the bottleneck — discoverability and Trimble-scale co-editing still are.

---

## Category scorecard (0–10 subjective)

| Category | SketchUp 2026 | Lamna rev 7 | Verdict | Δ rev 6 |
|----------|---------------|-------------|---------|---------|
| Modeling UX | 9 | 6 | **SketchUp ahead** | +1 (wall-band on plan) |
| Modular / manufacturing | 6 | 9 | **Lamna ahead** | — |
| Jaali workflow | 7 | 7 | **Mixed** | — |
| Drawings | 9 | 6 | **SketchUp ahead** | +1 (production pack + board PDF in design) |
| Render + AI viz | 8 | 5 | **SketchUp ahead** | — |
| Collaboration | 9 | 5 | **SketchUp ahead** | +3 (share viewer, comments, co-view partial) |
| Content ecosystem | 10 | 3 | **SketchUp ahead** | — |
| Design→factory | 2 | 10 | **Lamna ahead** | UX path improved |
| Interop | 8 | 7 | **Mixed** | — |

**Category wins:** Lamna **2** · SketchUp **5** · Mixed **2** (Modular, Design→factory | Modeling, Drawings, Render, Collaboration, Content | Jaali, Interop).

---

## Rev 7 deltas (since rev 6 live audit)

| Live-audit / rev 6 gap | Rev 7 status | Evidence |
|------------------------|--------------|----------|
| Production pack not in design Outputs | **Fixed** | `productionPack.ts` + Outputs hub zip (cutlist, board PDF, cut sheets, labels) |
| Board layout PDF missing | **Fixed** | `boardLayoutPdf.ts` in pack + Manufacturing download |
| Wall-band overlap on plan | **Fixed** | `planElevationBand.ts` + catalog drop band routing |
| K&W / hardware happy path | **Partial** | `KwRunApplyDialog.tsx` on selected run; no full shutter+Hettich wizard |
| Real-time collaboration | **Partial** | `/view/:id?t=`, share revoke, 3D comments + camera restore, presence follow |
| Two handoff verbs | **Open** | Send to Production vs Release to factory still separate |
| Render worker offline | **Open** | Dev still needs `render:worker`; banner honest |
| BOQ ₹0.00 unlinked | **Open** | Plus BOQ when linked; preview fallback rates only |
| Station tablet comment chip | **Open** | Manufacturing shows anchored comments; no station UI |
| LayOut one-click drawing set | **Open** | Track 9.1 not started |
| 3D Warehouse / content scale | **Open** | Track 10 |

---

## Where we still lag (ranked)

1. **Content firehose** — 3D Warehouse + Generate Object vs org catalog + asset packs.
2. **LayOut-grade docs** — Trim/Extend/Fillet/Chamfer, scrapbooks, fast vector viewports.
3. **Modeling trust / run solver** — inference depth + cabinet run placement (T8.1 open).
4. **Collaboration polish** — Trimble Connect scale; Lamna has MVP but no Playwright proof, no station notifications.
5. **AI product UX** — credit-based inpaint presets vs engineer-wired Plus proxy + offline render.
6. **Handoff mental model** — two production verbs confuse designers.
7. **Point clouds** — Scan Essentials vs sketch→walls only.
8. **Scripting economy** — Ruby + Extension Warehouse vs RBZ import only.
9. **IFC4 import round-trip** — export audited; import open.

---

## Moat (do not over-invest chasing SketchUp)

- Parametric cutlist + construction methods
- True-shape nesting + rotation optimization
- Homag / Biesse / SCM postprocessors + jaali inner contours
- Release-to-factory + Plus labels/scans/BOQ
- MachineQueue shop-floor pull API
- Jaali wizard → holesMm → nest → PGMX
- **Factory-linked comments** (SketchUp has no cutlist/WO anchor path)

---

## Build-next (post rev 7)

1. Finish Track 7 pass criteria (Playwright share viewer, comment tests, station chip)
2. Unify Send to Production + Release to factory (single Outputs action)
3. Track 8.1 cabinet run placement solver
4. Track 9.1 one-click A3 drawing set
5. Track 10 seed asset packs + in-app browser
6. Track 11 render presets + dev bootstrap for worker
7. Track 12 MES progress in design status bar

---

## Evidence

- `tasklist/sketchup-2026-rev7-lag-tasks.md` — open improvement tasks
- `tasklist/lamna-lag-closure.md` — Tracks 0–6 [x]; Track 7 partial
- `web/src/services/productionPack.ts`, `web/src/routes/view.tsx`
- `web/src/components/share/PublicDesignViewer.tsx`
- `server/prisma/migrations/20260613170000_track7_collaboration/`
- SketchUp 2026.0/2026.1 release notes (Collaboration Bar, AI Render, LayOut drafting tools)
