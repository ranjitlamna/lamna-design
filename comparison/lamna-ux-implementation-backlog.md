# Lamna UX Implementation Backlog (from Infurnia audit)

> Source: `lamna-ux-gap-matrix.md` + `lamna-ux-redesign.md`.
> Each ticket lists files, risk, and verification plan. Tickets that already landed in this audit batch are marked **DONE**.

## P0 — First-run / contract / blocker

### UX-G19 · K&W wizard escape paths · DONE
- Files: `web/src/components/workspace/panels/KwDefaultsWizard.tsx`
- Change: Esc handler that applies sane defaults; visible `×` close button in header; outer container is `overflow-y-auto` with inner `max-h-[calc(100vh-32px)] overflow-y-auto`; backdrop click closes by applying defaults.
- Verify: open at 600px viewport height, Esc closes; clicking backdrop closes; X button closes; Save and Skip both still work; no `kwPrefs` is mutated unintentionally on backdrop close (the close path explicitly calls `applySkip` which writes sane defaults — by design, so cabinets render with defaults).

### UX-G20 · Onboarding step 1 copy · DONE
- Files: `web/src/components/workspace/OnboardingTour.tsx`
- Change: step 1 says letters switch tools; step 2 says numbers switch views.
- Verify: read updated tour text; ensure `?` shortcut hint is mentioned for full list.

### UX-G21 · Shortcut conflicts (C / I / L) · DONE
- Files: `web/src/components/workspace/PanelRail.tsx`, `web/src/hooks/useKeyboardShortcuts.ts`
- Change: rail labels switched to `Shift+I` / `Shift+C` / `Shift+L`; `useKeyboardShortcuts` implements those panel toggles via `openPanel`; `SHORTCUTS` array updated; dead `L → toggleWidePanel('floors')` branch removed (was unreachable because `TOOL_KEYS.l='filler'` returned first).
- Verify: pressing C still activates Column tool; Shift+C toggles Catalog wide-dialog; pressing I activates CAD-Line; Shift+I toggles Inspector; pressing L activates Filler tool; Shift+L toggles Floors wide-dialog. Shortcuts dialog (`?`) lists the new shifts.

### UX-G22 · Unified `openPanel` action · DONE
- Files: `web/src/stores/workspace.store.ts` (new `openPanel`, exported `WIDE_PANEL_IDS`), `web/src/components/workspace/PanelRail.tsx`, `web/src/components/workspace/CommandPalette.tsx`, `web/src/components/workspace/WidePanelDialog.tsx`, `web/src/hooks/useKeyboardShortcuts.ts`
- Change: single store action `openPanel(id, opts)` honours wide-by-policy panels, moves dock panels to right zone, and enforces single-active right-zone behavior. Rail, palette and shortcut hooks all delegate.
- Verify: `npx vitest run src/stores/__tests__/workspace-snapshot.test.ts` passes; opening Catalog from rail vs palette vs Shift+C all open the same wide dialog; opening Inspector from any source places it in right zone and hides any other right-zone panel.

### UX-G23 · Palette panel coverage · DONE (expanded earlier in this session)
- Files: `web/src/components/workspace/CommandPalette.tsx`
- Change: every `PanelId` from the registry is reachable from the palette, with stage-coloured labels and keyword aliases.
- Verify: type "photometric", "mfg", "vendor", "site" — each lands on the correct panel.

### UX-G30 · Outputs Hub panel
- Files (new): `web/src/components/workspace/panels/OutputsHubPanel.tsx`, `web/src/components/workspace/dock/panels.tsx` (register `outputs-hub`), `web/src/stores/workspace.store.ts` (add `'outputs-hub'` to `PanelId`)
- Change: aggregate cards for Quote, BOQ/Schedules, Cutlist, CNC, Render, Photometric, Sheets, Production verify, WO publish, MES events. Each card uses an existing API; clicking opens the dedicated panel.
- Risk: medium — touches many services; isolate to one panel file with thin adapters; don't change underlying services.
- Verify: open panel; each card shows live data or a "no data yet" hint; "Verify production" call returns rule pass/fail list; "Publish WO" uses existing route and surfaces returned bundle URLs; smoke test extends to a render+verify flow.

### UX-G31 · Production verification card (designer-facing)
- Files: reuses existing verify endpoint via Outputs Hub card (no new server route).
- Change: surface rule pass/fail with friendly copy ("3 manufacturing rules need attention before publishing"); link to `mfg-rules` panel for fixes.
- Verify: pilot smoke test extended to assert card renders blocked rules.

## P1 — Workflow inconsistency

### UX-G32 · Stage strip in TopRibbon
- Files: `web/src/components/workspace/TopRibbon.tsx` (new `StageTabs`), `web/src/stores/workspace.store.ts` (add `stage`, `stageLayouts`, `setStage`, persist version bump)
- Change: six stage tabs that switch curated tool/panel rail defaults and load per-stage `WorkspaceLayout`.
- Risk: persisted store migration (v10 → v11). Keep migrate function additive, default `stage='customize'` for existing users so their current panel layout is preserved.
- Verify: switch stages; tools and panels reshape per the curation table in `lamna-ux-redesign.md`; reload preserves the active stage; old persisted state still loads.

### UX-G33 · Tray vs Dialog presentation per panel
- Files: `web/src/components/workspace/WidePanelDialog.tsx` (split into host that renders dialog or right-dock column), `web/src/stores/workspace.store.ts` (add `panelPresentation`)
- Change: Catalog, Materials, Hardware default to tray on Customize stage; Cutlist/Quote/Floors default to dialog. Add header toggle on each wide panel.
- Verify: Catalog tray persists open during drag/drop without occluding canvas; toggling to dialog reopens centered.

### UX-G34 · Surface stage-relevant panels in PanelRail
- Files: `web/src/components/workspace/PanelRail.tsx`
- Change: PanelRail items are derived from the active stage curation table instead of the hardcoded PRIMARY/SECONDARY/COLLAB; expose previously-unreachable panels (sheets, lighting, photometric, structure, mfg-rules, vendor-store, sales-channels, world-site, kw-prefs, design-templates, bake-views, design-tours, ai-assist, outputs-hub).
- Verify: every registered `PanelId` (except `tool-rail` and `minimap`) appears in at least one stage's PanelRail.

### UX-G35 · Site-stage welcome card replacing K&W auto-pop
- Files: `web/src/routes/design.tsx` (replace `setKwWizardOpen(true)` first-run trigger), new `SiteWelcomeCard.tsx`
- Change: Site stage shows welcome card with "Import base plan / Start blank / Apply sane K&W defaults" buttons; K&W wizard remains reachable from `kw-prefs` panel and the welcome card.
- Verify: new design no longer auto-opens K&W wizard; welcome card only shows on Site stage with empty design; dismissing it persists per design.

## P2 — Polish

### UX-G36 · Panel header "open in tray / dialog" toggle
- Files: `web/src/components/workspace/dock/PanelHost.tsx`
- Change: add a small swap-icon button to wide-capable panels.
- Verify: toggling persists choice in `panelPresentation`; default surface respected on next open.

### UX-G37 · Stage-aware command palette grouping
- Files: `web/src/components/workspace/CommandPalette.tsx`
- Change: when palette opens, sort the active stage's panels first; show stage chip on each panel item.
- Verify: open palette inside Produce stage — Cutlist/Quote/MFG-rules/Outputs Hub are at the top.

### UX-G38 · Cross-link MES dashboard from Outputs Hub
- Files: `web/src/components/workspace/panels/OutputsHubPanel.tsx`
- Change: card links to `routes/station.tsx?designId=…`.
- Verify: link navigates and station view scopes by query.

### UX-G39 · Replace Floors-only `L` shortcut hint in tooltips
- Files: `web/src/components/workspace/ToolRail.tsx` (already updated to `Shift+L`).
- Verify: tooltip and hint text consistent with `useKeyboardShortcuts.SHORTCUTS`.

## Out-of-Scope (tracked elsewhere)

| ID | Reason |
|---|---|
| INF-LAG-01 (VR) | Roadmap revenue gate. |
| INF-LAG-02 (Billing) | Separate workstream. |
| INF-LAG-03 (3D push-pull) | CAD depth, not UX scaffolding. |
| INF-LAG-05 (Wardrobe internals depth) | Schema work. |
| INF-LAG-11 (Native DWG/blocks) | Interop work. |
| INF-LAG-12 (Render polish) | Worker infra. |

## Verification Matrix

| Ticket | Manual | Automated | Pilot smoke |
|---|---|---|---|
| UX-G19 | viewport 600px Esc/X/backdrop | wizard component test (add: keydown Escape closes) | n/a |
| UX-G20 | tour open, read text | snapshot the STEPS array | n/a |
| UX-G21 | press C/I/L and Shift+ variants | shortcut handler unit test | n/a |
| UX-G22 | open Catalog from 3 paths | workspace store action test | n/a |
| UX-G23 | type-search 5 panel names | palette items array test | n/a |
| UX-G30 | open Outputs Hub | hub panel renders without error | yes — extend `test:pilot-smoke` |
| UX-G31 | trigger verify with failing rule | verify card test | yes |
| UX-G32 | switch stage, reload | stage migration test | n/a |
| UX-G33 | tray Catalog during drag | presentation toggle test | n/a |
| UX-G34 | every panel via rail | rail items derived test | n/a |
| UX-G35 | new design, no auto-pop | design route mount test | n/a |

-- end --
