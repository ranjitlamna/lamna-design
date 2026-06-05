# Lamna ▶ Infurnia Video-Parity Tracker

> **Purpose.** Convert every gap surfaced by scraping Infurnia's 330 public videos (`infurnia-video-inventory.md`) and mapping its workflow (`infurnia-workflow-map.md`) into a single prioritised, tickable list. This is the *workflow / UX* parity tracker — capability parity is in `lamna-beat-infurnia-tracker.md`, capability scoring in `lamna-infurnia-capability-audit-2026-04-25.md`.
>
> **Created.** 2026-04-25 · **Last update.** 2026-04-25 (IV-C4 + IV-Q3 landed; IV-Q1 + IV-Q2 earlier).
>
> **Status legend.** `[ ]` not started · `[~]` in progress · `[x]` done · `[!]` blocked.
> **Tier.** `S` small (≤ 1 eng-day, mostly UX wiring) · `M` medium (2–5 days) · `L` large (6–15 days).
> **Priority.** `P0` first-run blocker / contract violation · `P1` workflow inconsistency hit on first project · `P2` polish / depth.
> **Video ref.** Anchor letter+number from `infurnia-video-inventory.md` (e.g. `C1`, `D5`, `K1`).
>
> Cross-link to `lamna-ux-implementation-backlog.md` ticket IDs where they exist (`UX-G…`).

---

## 0. How to use

1. Pick the next `[ ]` row by **priority** then **ID**.
2. Read **Why** so the goal is the user behaviour from the videos, not the feature in the abstract.
3. Hit **Acceptance** exactly. If a row blows up, split (`IV-C5-a`, `IV-C5-b`, …) instead of widening.
4. Tick `[x]`, paste a one-line **Done note** with file/PR pointers.
5. New gaps go at the bottom of §3, never edited into older rows.

---

## 1. Phased view (one quarter)

| Phase | Theme | IDs in scope |
|---|---|---|
| **Sprint 0 (this batch)** | Stop lying to the user, unify panel openers | IV-X1, IV-X2, IV-X3, IV-X4, IV-X5 |
| **Sprint 1 P0** | Designer flow scaffolding + production handoff | ~~IV-S0~~, ~~IV-S1~~, ~~IV-C1~~, ~~IV-V0~~, ~~IV-Q1~~, ~~IV-Q2~~ |
| **Sprint 1 P1** | Stage curation + tray panels | IV-D1 (done), IV-C2 (done), IV-C3 (done), IV-V1 (done), IV-P1 (done), IV-Q3 (done) |
| **Sprint 2 P1** | Customize depth, output coverage | IV-C4 (done), IV-C5, IV-C6, IV-V2, IV-V3, IV-P2 |
| **Sprint 2 P2** | Polish, persona splits, learn-from-here | IV-Z1, IV-Z2, IV-Z3, IV-Z4 |

---

## 2. Tickets

### Sprint 0 — Cross-cutting (DONE this batch)

#### IV-X1 · K&W wizard escape paths · `S` · P0 · DONE
- **Why.** Infurnia never traps the designer in a setup modal; if defaults exist, work continues. (See `K1`, `K2` webinars — no setup modal blocks the demo.)
- **Acceptance.** Esc, header `×`, backdrop click, and viewport overflow all close the wizard with sane defaults applied; works at 600px viewport height.
- **Files.** `web/src/components/workspace/panels/KwDefaultsWizard.tsx`.
- **Cross-ref.** `UX-G19`.
- **Done note.** Esc handler + scroll cap + backdrop close + `×` button landed.

#### IV-X2 · Onboarding step 1 copy · `S` · P0 · DONE
- **Why.** Mismatch between tour copy and reality is a first-30-second trust break.
- **Acceptance.** Step 1 says letters switch tools; step 2 says numbers switch views.
- **Files.** `web/src/components/workspace/OnboardingTour.tsx`.
- **Cross-ref.** `UX-G20`.
- **Done note.** Copy aligned to actual key map.

#### IV-X3 · Shortcut conflicts (C / I / L) · `S` · P0 · DONE
- **Why.** Tooltips advertised C / I / L but the tool map always won; the panels never opened. Infurnia's videos consistently show one shortcut → one outcome.
- **Acceptance.** `Shift+I` opens Inspector; `Shift+C` opens Catalog; `Shift+L` opens Floors. Single-key C/I/L still trigger their tools. `?` cheatsheet lists the new shifts.
- **Files.** `web/src/hooks/useKeyboardShortcuts.ts`, `web/src/components/workspace/PanelRail.tsx`, `web/src/components/workspace/ToolRail.tsx`.
- **Cross-ref.** `UX-G21`.
- **Done note.** Shift+letter panel keys wired through `openPanel`; SHORTCUTS array updated.

#### IV-X4 · Unified `openPanel` opener · `S` · P0 · DONE
- **Why.** Infurnia's videos always show the same surface for a given concept regardless of how it was opened (rail click, search, shortcut). Lamna had three different behaviours per panel.
- **Acceptance.** Catalog opened from rail / palette / Shift+C all produce the same wide-dialog surface; Inspector opened the same way produces the same right-dock column.
- **Files.** `web/src/stores/workspace.store.ts` (new `openPanel`, exported `WIDE_PANEL_IDS`), `web/src/components/workspace/PanelRail.tsx`, `web/src/components/workspace/CommandPalette.tsx`, `web/src/components/workspace/WidePanelDialog.tsx`, `web/src/hooks/useKeyboardShortcuts.ts`.
- **Cross-ref.** `UX-G22`.
- **Done note.** Single store action, all three callers route through it; `workspace-snapshot.test.ts` 5/5 pass.

#### IV-X5 · Palette panel coverage · `S` · P0 · DONE
- **Why.** Infurnia surfaces every product surface either in the rail or in the search; Lamna palette listed only 7 of 32 panels.
- **Acceptance.** Every registered `PanelId` (except `tool-rail`) is searchable from the palette with sensible keywords.
- **Files.** `web/src/components/workspace/CommandPalette.tsx`.
- **Cross-ref.** `UX-G23`.
- **Done note.** Panels list expanded to all 32.

---

### Sprint 1 — Designer-flow scaffolding (P0)

#### IV-S0 · Stage strip in TopRibbon · `M` · P0 · DONE
- **Why.** Every Infurnia tutorial walks the user left-to-right through Site → Design → Customize → Visualize → Present → Produce. Lamna has no "where am I?" indicator; presets are hidden in the palette.
- **Video ref.** All `K1`–`K4` end-to-end webinars. Site shown in `A1`–`A4`.
- **Acceptance.**
  - `[x]` Six tabs render in the top ribbon (`StageBar` in `TopRibbon`).
  - `[x]` Switching a stage saves the outgoing `layout` under `stageLayouts[stage]` and loads the incoming stage snapshot or a curated default (`buildCuratedStageLayout` per `lamna-ux-redesign.md`).
  - `[x]` `activeStage` + `stageLayouts` persist locally (persist v11 migrate seeds active bucket from current layout).
  - `[x]` `?stage=` query sync: `StageBar` writes on tab click; `routes/design.tsx` applies valid deep link on load.
- **Files.** `web/src/stores/workspace.store.ts`, `web/src/components/workspace/StageBar.tsx`, `web/src/routes/design.tsx`, `web/src/components/workspace/ToolRail.tsx`, `web/src/components/workspace/PanelRail.tsx`.
- **Cross-ref.** `UX-G32`.
- **Done note.** `setActiveStage` + `stageLayouts` + v11 migrate; URL `?stage=`; rail category sync on stage change; Present mode restores layout via `layoutBeforePresent` (avoids clobbering stage snapshots with `PRESENT_PRESET`).

#### IV-S1 · Site stage welcome card replacing K&W auto-pop · `S` · P0 · DONE
- **Why.** Infurnia's first-project flow starts with "import or draw", not a settings modal (`A1`, `A2`).
- **Acceptance.**
  - `[x]` On Site stage, with no walls and no `kwPrefs`, render a welcome card (`SiteWelcomeCard` in `CenterStage`).
  - `[x]` Three buttons: "Import base plan" (`openPanel('tracing')`), "Start from blank" (`setActiveStage('design')` + `setTool('wall')`), "Apply sane K&W defaults" (same `SANE_KW_PREFS_DEFAULTS` loop as wizard skip).
  - `[x]` K&W wizard no longer auto-opens on first design load (`design.tsx` effect removed).
  - `[x]` Wizard reachable from `kw-prefs` panel (unchanged) + card links ("Full K&W wizard" → `lamna-open-kw-wizard` event, "K&W preferences panel" → `openPanel('kw-prefs')`).
- **Files.** `web/src/routes/design.tsx`, `web/src/components/workspace/CenterStage.tsx`, `web/src/components/workspace/panels/SiteWelcomeCard.tsx`.
- **Cross-ref.** `UX-G35`.
- **Done note.** Welcome card gated on `activeStage === 'site'` + `wallCount === 0` + empty `kwPrefs`; wizard only via explicit open / prefs / card.

#### IV-C1 · Catalog as a tray during placement · `M` · P0 · DONE
- **Why.** `C1`, `C2` and the 66-video cabinet corpus all show the catalog as a left-side tray that stays visible while you drag/drop. Today Lamna opens Catalog as a centered wide dialog that occludes plan + 3D.
- **Acceptance.**
  - `[x]` Catalog can render as a docked narrow column on the right (or left).
  - `[x]` User can flip presentation per panel; preference persists.
  - `[x]` While tray is open and a module drag is in flight, the canvas remains interactive.
  - `[x]` Default presentation table from `lamna-ux-redesign.md` is honoured (Catalog/Materials/Hardware → tray).
- **Files.** `web/src/stores/workspace.store.ts` (`widePanelPresentation`, `resolveWidePanelPresentation`, `openPanel` tray vs dialog), `web/src/components/workspace/WidePanelDialog.tsx`, `web/src/components/workspace/dock/PanelHost.tsx`, `web/src/components/workspace/PanelRail.tsx`, `web/src/components/workspace/ToolRail.tsx`.
- **Cross-ref.** `UX-G33`.
- **Done note.** Tray = exclusive right dock + optional width bump; dialog = centered sheet; `setWidePanelPresentation` + header controls; persist v12; `workspace-snapshot.test.ts` covers default catalog tray.

#### IV-V0 · Outputs Hub panel · `L` · P0 · DONE
- **Why.** Infurnia's H/I/J video corpora teach Quote, BOQ, Cutlist, CNC, MES as one report set (`H3`). Lamna scatters them across 7 panels and an admin route.
- **Acceptance.**
  - `[x]` New panel `outputs-hub` registered.
  - `[x]` Cards for Quote, BOQ/Schedules, Cutlist, CNC bundles, Render, Photometric, Sheets, Production verify, WO publish, MES events.
  - `[x]` Each card pulls a 1-line summary from existing services; "open" links to the dedicated panel.
  - `[x]` "Verify production" button calls existing route, lists rule pass/fail inline.
  - `[x]` "Publish WO" button uses existing endpoint, surfaces returned bundle URLs.
  - `[x]` Pilot smoke test extended to mount the hub and assert at least three cards render.
- **Files.** `web/src/components/workspace/panels/OutputsHubPanel.tsx`, `web/src/components/workspace/panels/OutputsHubPanel.test.tsx`, `web/src/components/workspace/dock/panels.tsx`, `web/src/stores/workspace.store.ts`, `web/src/components/workspace/PanelRail.tsx`, `web/src/components/workspace/CommandPalette.tsx`, `web/src/hooks/useProductionDesigns.ts`, `server/test/pilot-smoke.test.ts`.
- **Cross-ref.** `UX-G30`.
- **Done note.** Hub cards + production verify (`verify-publish`) + handoff (`send-to-production`) + WO artifact links + MES/WO list; `GET /production-designs` asserted in server pilot smoke; web `OutputsHubPanel.test.tsx` asserts ≥3 cards.

#### IV-Q1 · Designer-facing production verification card · `S` · P0 · DONE
- **Why.** `I1`, `K4` show production verification as a designer-friendly review, not an admin gate.
- **Acceptance.**
  - `[x]` Verify card on Outputs Hub renders rule pass/fail with friendly copy.
  - `[x]` "Fix in Manufacturing rules" link opens `mfg-rules` panel scoped to failing rule.
  - `[x]` Status badge ("Ready to publish" / "3 rules need attention") shows on the Produce stage tab.
- **Files.** `OutputsHubPanel.tsx`, `useCutlistRuleHealth.ts`, `MfgRulesPanel.tsx`, `workspace.store.ts` (`mfgRulesHighlightRuleId`), `StageBar.tsx`, `TopRibbon.tsx` (comment).
- **Cross-ref.** `UX-G31`.
- **Done note.** Design-side check + chips; `setMfgRulesHighlightRuleId` + scroll/highlight in Mfg Rules; Produce tab pill via `useCutlistRuleHealth`.

#### IV-Q2 · WO publish button inside the workspace · `M` · P0 · DONE
- **Why.** `I2` shows WO publish as a one-click bundle download from inside the design view. Today Lamna requires a hop to admin.
- **Acceptance.**
  - `[x]` Card on Outputs Hub: shows current draft, last published time, drift flag.
  - `[x]` Publish button calls existing route, returns artifact URLs and a manifest link.
  - `[x]` Hard rule failures block publish with reason chips.
- **Files.** `OutputsHubPanel.tsx`, `workOrders.ts` (`workOrderFocusUrl`), `useCutlistRuleHealth.ts`.
- **Cross-ref.** `UX-G30` (subset).
- **Done note.** WO publish card: draft rev + unsaved hint, last verify time, drift; publish disabled when cutlist rows block; duplicate block chips; deep links to Production `?wo=`; server handoff response unchanged (artifacts still post-verify).

---

### Sprint 1 — Stage curation + tray panels (P1)

#### IV-D1 · Stage-curated PanelRail items · `M` · P1 · **DONE**
- **Why.** Today's hard-coded PRIMARY/SECONDARY/COLLAB columns hide 18+ registered panels. Infurnia rails show stage-relevant tools only.
- **Acceptance.**
  - `[x]` PanelRail items derive from active stage curation (table in `lamna-ux-redesign.md`).
  - `[x]` Every registered `PanelId` (except `tool-rail`/`minimap`) appears in at least one stage rail.
  - `[x]` Switching stage swaps rail content and remembers per-stage user choices.
- **Files.** `web/src/components/workspace/panelRailConfig.ts`, `web/src/components/workspace/PanelRail.tsx`, `web/src/stores/workspace.store.ts` (persist `panelRailTabByStage`, migrate v13).
- **Cross-ref.** `UX-G34`.
- **Done note.** `STAGE_RAIL_ORDER` + `panelCategoriesForStage` drive the rail; `panelRailTabByStage` restores last tab per stage; opening a panel still jumps to its column; tab clicks persist without snapping back while the same panel stays open.

#### IV-C2 · Materials tray + on-object editor · `M` · P1 · **DONE**
- **Why.** `E1`, `E2` show the material library as a tray; the editor docks beside the swatch — no modal hop.
- **Acceptance.**
  - `[x]` Materials defaults to tray on Customize stage.
  - `[x]` Clicking a swatch opens the inline editor; it never overlays the swatch.
  - `[x]` Drag-from-tray-onto-object works without the panel closing.
- **Files.** `web/src/lib/materialDisplay.ts`, `web/src/stores/workspace.store.ts` (`resolveWidePanelPresentation` + stage), `web/src/components/workspace/panels/MaterialsPanel.tsx`, `web/src/components/floor-plan/FloorPlan.tsx` (material drop), `WidePanelDialog.tsx`, `ToolRail.tsx`.
- **Done note.** Customize + `materials` always resolves to tray; swatch grid + right column editor / inline “New” form; `application/x-lamna-design-material` drop on plan hits module (rotated bbox) or wall (segment proximity) else selection; click-after-drag suppressed.

#### IV-C3 · Catalog scope chip + sales-channel price chip · `S` · P1 · **DONE**
- **Why.** `C3`, `C4` show org / personal / vendor scope and live channel price on every catalog card.
- **Acceptance.**
  - `[x]` Scope chip row is in the catalog header at all viewport sizes.
  - `[x]` Each tile shows a price chip when a channel is active.
  - `[x]` Last-used channel persists across sessions.
- **Files.** `web/src/components/workspace/panels/CatalogPanel.tsx`, `web/src/stores/workspace.store.ts`, `web/src/hooks/useCatalog.ts`.
- **Done note.** Scope chips live in the top catalog header (stack on narrow viewports); `catalogSalesChannelId` persisted (v14) + `GET /catalog?salesChannelId=`; tiles show formatted list price or `—` when a channel is selected.

#### IV-V1 · Visualize stage panels reachable from the rail · `S` · P1 · **DONE**
- **Why.** Lighting, photometric, bake-views, design-tours are unreachable from the rail today; the Visualize stage corpus (`F`, `E3`, `E4`) presents them as siblings to render.
- **Acceptance.**
  - `[x]` Visualize stage rail lists render, sheets (deck), lighting, photometric, bake-views, design-tours (`panelRailConfig` § Visualize).
  - `[x]` "Save view" surfaces in render, sheets, and design-tours panels — shared `SaveViewButton` + `previewCameraBookmark` bridge (same persistence as the 3D overlay control).
- **Files.** `web/src/components/workspace/panelRailConfig.ts`, `SaveViewButton.tsx`, `previewCameraBookmark.ts`, `preview3d/Preview3D.tsx`, `RenderPanel.tsx`, `panels/SheetsPanel.tsx`, `panels/DesignToursPanel.tsx`.

#### IV-P1 · Sheets panel surfaced on Present stage · `S` · P1 · **DONE**
- **Why.** `G1` shows "deck from saved views, one button"; today Lamna's `sheets` panel is reachable only via palette.
- **Acceptance.**
  - `[x]` Sheets in Present stage rail (`panelRailConfig` § Present; curated layout opens `sheets`).
  - `[x]` "Generate deck" primary control in the Sheets panel header — same `downloadPresentationDeckPdf` / `presentationDeck.ts` path as before.
- **Files.** `web/src/components/workspace/panels/SheetsPanel.tsx`, `web/src/components/workspace/panelRailConfig.ts`, `web/src/stores/workspace.store.ts` (`buildCuratedStageLayout`).

#### IV-Q3 · Cutlist + nesting + CNC tabs in one panel · `M` · P1 · **DONE**
- **Why.** `H2`, `J1`, `J2` show cutlist, nesting, CNC together — three tabs on one surface.
- **Acceptance.**
  - `[x]` Cutlist panel has three tabs: Lines, Nesting, CNC.
  - `[x]` CNC tab shows the format dropdown and a single "Export bundle" button.
  - `[x]` All tabs share the same revision badge so the user never exports stale data.
- **Files.** `web/src/components/workspace/CutlistPanel.tsx`, `web/src/hooks/useNesting.ts`.
- **Done note.** Tab strip + shared `RevisionBadge` in header; Lines keeps CSV/labels/quote/assembly exports; Nesting uses `useNesting` + board previews; CNC consolidates TSV (machine), vendor formats, and server CAM bundle behind one export control.

---

### Sprint 2 — Customize depth & output coverage (P1)

#### IV-C4 · On-object inspector for cabinet/wardrobe · `M` · P1 · **DONE**
- **Why.** `D1`, `D3`, `D4` show clicking a panel face / leaf / handle highlights the matching inspector row and vice versa.
- **Acceptance.**
  - `[x]` Clicking a face in Preview3D scrolls the inspector to the corresponding row and pulses it.
  - `[x]` Hovering an inspector row highlights the face in 3D.
  - `[x]` Side-aware handle chips (L/R) work for double-leaf doors.
- **Files.** `web/src/stores/workspace.store.ts`, `web/src/components/preview3d/Preview3D.tsx`, `web/src/components/workspace/inspector/ModuleInspector.tsx`, `web/src/components/workspace/inspector/Inspector.tsx`, `web/src/components/floor-plan/FloorPlan.tsx`, `web/src/hooks/useKeyboardShortcuts.ts`, `web/src/components/workspace/panels/MaterialsPanel.tsx`, `web/src/components/workspace/panels/CommentsPanel.tsx`.
- **Done note.** New selections `module-face` / `module-door-leaf` + `modulePartHover`; carcass raycast (box normal) + per-panel exploded picks; door leaves pickable with emissive sync; inspector per-face rows + double-door hinge **L/R** chips with hover → 3D leaf highlight; plan presence + multi-select sync fixed for sub-module picks. GLB catalog shells still select as whole module only (no face split).

#### IV-C5 · Component Designer "publish to org" one-click · `S` · P1 · `[ ]`
- **Why.** `D5`, `D6` make publishing a custom module a single click from the inspector.
- **Acceptance.**
  - `[ ]` Inspector shows "Save as catalog module" → opens Component Designer with current geometry pre-loaded.
  - `[ ]` "Publish to org" writes through to org catalog and surfaces a toast with a link to the catalog tile.
- **Files.** `web/src/routes/component-designer.tsx`, inspector header.

#### IV-C6 · Wardrobe internal hardware tab on inspector · `M` · P1 · `[ ]`
- **Why.** `D2` shows hangers / dividers / internal lights as a first-class tab.
- **Acceptance.**
  - `[ ]` Wardrobe inspector has a "Internals" tab listing hangers, dividers, drawer-pairs, internal-lights, ventilation grills with add/remove.
  - `[ ]` Each row links to a 3D handle in Preview3D.
- **Files.** `web/src/components/workspace/inspector/WardrobeInspector.tsx`, `packages/types/src/design.ts` if extra fields needed.
- **Cross-ref.** Capability lag `INF-LAG-05`.

#### IV-V2 · Saved views as single source for deck/tour/render · `M` · P1 · `[ ]`
- **Why.** `F2` makes saving a view feed three downstreams.
- **Acceptance.**
  - `[ ]` "Save current view" button in 3D toolbar; entry appears in deck, tour, and render panels.
  - `[ ]` Deletion in one place removes from all three (with confirmation).
- **Files.** `web/src/services/savedViews.ts` (new thin module), render/deck/tour panels.

#### IV-V3 · Photometric report card on Visualize stage · `S` · P1 · `[ ]`
- **Why.** `E3`, `E4` group lighting + report.
- **Acceptance.**
  - `[ ]` Photometric panel on rail under Visualize.
  - `[ ]` "Compute now" button uses existing route; results render inline with floor heatmap toggle.
- **Files.** `PhotometricPanel.tsx`, `PanelRail.tsx`.

#### IV-P2 · Public share branded card on Present stage · `S` · P1 · `[ ]`
- **Why.** `G2` shows org branding inherited implicitly.
- **Acceptance.**
  - `[ ]` Share card in Present stage shows preview of branded shell.
  - `[ ]` "Copy link" + "Open share" buttons; "Customize branding" deep-links to admin.
- **Files.** `SharePanel.tsx`, admin link.

---

### Sprint 2 — Polish & differentiators (P2)

#### IV-Z1 · Operator (MES) view as separate persona route · `M` · P2 · `[ ]`
- **Why.** `I3`, `I4` keep the operator workflow visually distinct from the designer.
- **Acceptance.**
  - `[ ]` `routes/station.tsx` lands without designer chrome.
  - `[ ]` Outputs Hub MES card links to it scoped by design.
  - `[ ]` Persona toggle in user menu remembers last view.
- **Files.** `web/src/routes/station.tsx`, top user menu.

#### IV-Z2 · Per-panel sawn events from station UI · `M` · P2 · `[ ]`
- **Why.** `I4` bridges cutlist and billing via panel-sawn events.
- **Acceptance.**
  - `[ ]` Station view scans / clicks emit `panel.cut` / `panel.sawn` MES events.
  - `[ ]` Outputs Hub MES card shows last-hour throughput.
- **Files.** `routes/station.tsx`, `server/src/routes/v1/work-orders.ts`, `mes-usage.service.ts`.
- **Cross-ref.** Capability lag `INF-LAG-07`.

#### IV-Z3 · Object-first contextual help · `M` · P2 · `[ ]`
- **Why.** Infurnia's object-first teaching means each inspector has a "Learn this" button.
- **Acceptance.**
  - `[ ]` Inspector header has a help affordance that opens a side panel with a 30-second how-to (text + screenshot).
  - `[ ]` Help content driven by JSON in `web/src/help/`; first 5 entries: Wall, Door, Module, Material, Quote.
- **Files.** `web/src/components/workspace/help/*` (new).

#### IV-Z4 · End-to-end webinar smoke flow · `M` · P2 · `[ ]`
- **Why.** `K1`, `K2`, `K4` are the canonical 60-min walkthroughs. Lamna should have a scripted smoke run that touches the same surfaces.
- **Acceptance.**
  - `[ ]` `npm run test:webinar-smoke` walks: new project → import tracing → walls → catalog drop → material → render → save view → deck → quote → cutlist → verify → WO publish.
  - `[ ]` Run completes in < 4 minutes; failure surfaces the broken stage.
- **Files.** new `web/test/webinar-smoke.spec.ts`, leverages existing pilot-smoke harness.

---

## 3. New gaps (append-only)

(Add new findings below this line as they surface; do not edit older rows.)

-- end --
