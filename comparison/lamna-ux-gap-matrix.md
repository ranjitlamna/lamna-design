# Lamna UX Gap Matrix vs Infurnia Workflow

> Built from `infurnia-workflow-map.md` and a code scan of `web/src/components/workspace/*`, `web/src/hooks/useKeyboardShortcuts.ts`, `web/src/stores/workspace.store.ts`, and the dock/panel registry.
> Each row pairs an Infurnia workflow expectation with the Lamna code surface that currently serves it (or fails to). Severity is the priority for the implementation backlog.

## Severity Key

| Sev | Meaning |
|---|---|
| P0 | First-run blocker, broken contract, or silent data-trap. Fix this batch. |
| P1 | Workflow inconsistency that real users hit within their first project. |
| P2 | Polish / depth gap; ship after P0+P1. |

## Stage 1 · Site

| # | Infurnia teaches | Lamna exposes today | Flaw / inconsistency | Sev | Recommended fix |
|---|---|---|---|---|---|
| S1.1 | Project hub → land in workspace already scoped to a building/floor/room. | `routes/projects.tsx` → `routes/design.tsx`; `world-site`, `buildings`, `floors`, `rooms` panels exist. | `world-site` is unreachable from the right rail; `floors` is on left rail but its `L` shortcut never fires (filler tool wins). | P0 | Add stage tab "Site"; expose `world-site`, `buildings`, `floors`, `rooms`, `tracing` together. Fix `L` shortcut. |
| S1.2 | Tracing image / DWG import is step 1. | `tracing` panel registered, on right rail under "Edit". | OK presence, but discovery is poor — never surfaced in onboarding. | P1 | Add to Site stage; add onboarding step. |

## Stage 2 · Design

| # | Infurnia teaches | Lamna exposes today | Flaw / inconsistency | Sev | Recommended fix |
|---|---|---|---|---|---|
| D2.1 | Walls / doors / windows in chained tutorial. | `ToolRail` "Layout" + "Fit-out" categories include wall/door/window. | OK. Onboarding still says "1-9 = tools" which is wrong — numbers switch *views*, letters switch tools. | P0 | Rewrite onboarding step 1 copy. |
| D2.2 | False ceiling / cove / soffit primary. | `falseCeiling` schema + lighting fixtures; `lighting` panel exists. | `lighting` panel only reachable via palette; no rail entry. | P1 | Add to PanelRail under "Edit". |
| D2.3 | Multi-storey + slab/beam/column same lesson as walls. | `column`, `beam` tools (`C`, `Q`); `structure` panel registered. | `structure` not on rail; `C` shortcut conflicts with PanelRail's "C → Catalog" tooltip. | P0 | Drop wrong "C" shortcut from PanelRail tooltip; add `structure` panel to rail. |

## Stage 3 · Customize (Catalog + Cabinet + Material)

| # | Infurnia teaches | Lamna exposes today | Flaw / inconsistency | Sev | Recommended fix |
|---|---|---|---|---|---|
| C3.1 | Catalog browser as a left-side tray that stays open during drag. | `CatalogPanel` opens as a *centered wide dialog* (`WIDE_PANEL_IDS`) that occludes plan + 3D. | Dialog blocks canvas — opposite of "tray that stays open". | P1 | Add a "tray" mode for catalog (left/right docked narrow column variant), keep wide dialog as alt. |
| C3.2 | Sales-channel chip + price chip on catalog tile. | `catalogChannel` + `catalogRegion` in store; admin sales-channels exists. | `sales-channels` panel never visible to designer; price chip rendering depends on channel selector hidden in TopRibbon. | P1 | Surface channel chip in catalog header; persist last-used. |
| C3.3 | Org / personal / vendor scope chips inline with catalog. | Catalog panel implementation has scope chips. | OK; just need to verify they survive the wide-dialog vs tray refactor. | P2 | Test both presentations. |
| C3.4 | Object-first inspector adjacent to 3D, both update live. | `Inspector` panel on right zone. | Rail tooltip claims `I` shortcut for Inspector; `TOOL_KEYS.i = 'draft-line'` so pressing I activates Line tool, not Inspector. | P0 | Drop wrong `I` shortcut label, or remap line tool. |
| C3.5 | Wardrobe internals first-class tab on inspector. | `WardrobeInternal` schema + inspector tab. | OK presence. Depth is a separate roadmap item (`INF-LAG-05`). | P2 | Track via roadmap. |
| C3.6 | Per-leaf material + per-edge banding on the clicked object. | `faceFinish`, `edgeBands` types; inspector supports. | OK. | — | — |
| C3.7 | Component Designer as a designer task, not dev tool. | `component-designer` panel registered. | Not on rail; only via palette. | P1 | Add to PanelRail under a new "Customize" group, plus stage launcher. |
| C3.8 | Material library as a tray. | `materials` panel is a wide dialog. | Same blocker as C3.1. | P1 | Tray mode. |
| C3.9 | Kitchen & wardrobe defaults set once, optional. | `KwDefaultsWizard` opens on first design open if no `kwPrefs`. | **Wizard has no Esc handler, no close X, no inner scroll cap; on small viewports the Save/Skip buttons can sit below the visible area with no way out.** | P0 | Add Esc, X button, `max-h-[90vh] overflow-y-auto`, focus trap with safe close. Persist "do not show this design" without forcing pref write. |

## Stage 4 · Visualize

| # | Infurnia teaches | Lamna exposes today | Flaw / inconsistency | Sev | Recommended fix |
|---|---|---|---|---|---|
| V4.1 | One ribbon control switches Plan/3D/Elevation/Section/Render. | `TopRibbon` + view-mode buttons. | OK; numeric shortcuts already work (1..8, 0). | — | — |
| V4.2 | Saved views feed deck, tour, render. | `bake-views`, `design-tours`, `render` panels registered. | Two of the three (`bake-views`, `design-tours`) are unreachable from rail. | P1 | Add Visualize stage with `render`, `bake-views`, `design-tours`, `photometric`, `lighting`. |
| V4.3 | Photometric report inside same workspace. | `photometric` panel exists. | Not on rail. | P1 | Add to Visualize stage. |

## Stage 5 · Present

| # | Infurnia teaches | Lamna exposes today | Flaw / inconsistency | Sev | Recommended fix |
|---|---|---|---|---|---|
| P5.1 | Presentation deck from saved views, one button. | `presentationDeck.ts`, `SheetsPanel`. | `sheets` panel never on rail; only via palette typing. | P1 | Add `sheets` to Present stage. |
| P5.2 | Public share inherits org branding implicitly. | `share` panel + `PublicShareShell`. | OK; rail entry exists. | — | — |
| P5.3 | Comments approval next to design. | `comments` panel; quote acceptance route. | OK. | — | — |

## Stage 6 · Produce

| # | Infurnia teaches | Lamna exposes today | Flaw / inconsistency | Sev | Recommended fix |
|---|---|---|---|---|---|
| Q6.1 | Quote opens same side panel, never a modal. | `QuotePanel` opens as a *wide dialog*. | Same blocker as catalog/materials — dialog occludes canvas. | P1 | Tray mode for quote; keep wide as preset. |
| Q6.2 | Cutlist + BOQ + schedule as one report set. | `cutlist`, schedules in `sheets`. | They live in 3 different panels with no unifying surface. | P0 | New "Outputs Hub" route or stage that links cutlist + sheets + quote + render + WO + photometric. |
| Q6.3 | Production design verification framed as designer review. | `ProductionDesign` API; `mfg-rules` panel; verify-publish route. | `mfg-rules` not on rail; no designer-facing "ready for production?" flow. | P0 | Add Produce stage with `mfg-rules`, `cutlist`, `quote`, `sheets`, plus a "Verify production" checklist card. |
| Q6.4 | WO publish = one panel + one button + bundle. | server route + admin page. | No designer-side panel; user must leave workspace to admin. | P1 | Add WO publish card inside Produce stage's Outputs Hub. |
| Q6.5 | MES dashboard separate operator view. | `routes/station.tsx` + admin MES usage. | OK; just needs cross-link from Produce stage. | P2 | Add link, not blocking. |
| Q6.6 | Board nesting next to cutlist. | nesting in cutlist panel. | OK. | — | — |
| Q6.7 | CNC format dropdown. | `CNC_EXPORT_FORMATS`. | OK. | — | — |

## Cross-Cutting Workspace Flaws

| # | Issue | Evidence | Sev | Fix |
|---|---|---|---|---|
| X1 | K&W wizard trap | `KwDefaultsWizard.tsx` has no Esc / X / inner scroll | P0 | See C3.9. |
| X2 | Onboarding step 1 lies | `OnboardingTour.STEPS[0].body` says "Press the keys 1-9… to switch tools"; numbers actually switch views | P0 | Rewrite copy; mention letter keys + show shortcuts dialog link. |
| X3 | `C` shortcut conflict | `PanelRail.PRIMARY` labels Catalog "C"; `TOOL_KEYS.c='column'` always wins | P0 | Drop `shortcut: 'C'` from rail tooltip; or remap column to `Shift+C`. |
| X4 | `I` shortcut conflict | Same pattern; `TOOL_KEYS.i='draft-line'` | P0 | Drop `shortcut: 'I'` from Inspector tile, or remap. |
| X5 | `L` shortcut conflict | `useKeyboardShortcuts` checks `TOOL_KEYS.l='filler'` first → returns; the `L → toggleWidePanel('floors')` branch is dead code | P0 | Reorder: panel-toggle keys before tool keys, OR remap filler to `Shift+L` (rail label says L). |
| X6 | Palette ≠ rail behavior | `CommandPalette.panels[].onSelect` calls `togglePanelVisible` only — does not honor `WIDE_PANEL_IDS`, does not move panel to right zone, does not auto-close other right-zone panels | P0 | Extract a shared `openPanel(id)` helper in workspace store; have rail + palette both call it. |
| X7 | 18+ registered panels missing from rail and palette | PanelRail lists ~14, palette lists 7; registry has ~32 | P1 | Either expose them via stage launchers (Site/Design/Customize/Visualize/Present/Produce groups in the rail) or add to palette + rail with explicit "More panels…" submenu. |
| X8 | Wide-dialog occlusion | All "data-dense" panels block canvas | P1 | Add a "tray" presentation that is a docked narrow column (like Figma's right inspector). User picks per panel. |
| X9 | Stage tabs missing | No "where am I?" indicator; presets (`design`/`manufacture`/`present`) are hidden behind a palette command | P1 | Add a `StageTabs` strip to TopRibbon; map each stage to a curated panel preset + recommended tools. |
| X10 | Production handoff fragmented | `mfg-rules`, `cutlist`, server WO route, admin pages | P0 | Outputs Hub card with verification checklist (see Q6.3). |

-- end --
