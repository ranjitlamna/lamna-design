# Lamna UX Redesign — Stages + Outputs Hub

> Source: `infurnia-workflow-map.md`, `lamna-ux-gap-matrix.md`.
> Goal: replace today's "feature sprawl across rails, palette, presets, dialogs" with a staged designer workflow that mirrors how Infurnia teaches the product, while keeping Lamna's existing leads (constraints, IFC/DXF, photometric, MES, webhooks).

## Design Principles

1. **Stage-first navigation.** A thin strip in the top ribbon names the six stages (`Site`, `Design`, `Customize`, `Visualize`, `Present`, `Produce`). The stage controls *which curated panels and tools are surfaced first*; everything else is still reachable via Cmd/Ctrl+K.
2. **One opener per panel.** All panel triggers (rail icon, palette item, preset, keyboard shortcut, deep link) call `useWorkspaceStore.openPanel(id)`. The action knows whether the panel renders as a wide dialog or a right-dock column. (Already landed in this batch.)
3. **Tray, not modal.** Wide dialogs occlude the canvas. Add a `tray` mode that renders the same panel body as a docked narrow column, and let the user choose per panel (default: tray for tools used continuously like Catalog and Materials; dialog for review-style panels like Cutlist and Quote).
4. **Outputs Hub.** A single Produce-stage page that links every artifact (BOQ, cutlist, sheets, render, photometric, WO, MES) so production handoff is one route, not seven.
5. **Designer-friendly production gate.** Production design verification is a *card* inside the Outputs Hub, not an admin-only screen.
6. **Honest hints.** Tooltips only show shortcuts that actually fire. Onboarding describes the input model accurately. (Already landed.)

## Stage Strip (TopRibbon)

```
[Site] [Design] [Customize] [Visualize] [Present] [Produce]
```

Each tab:
- Sets the `ToolRail` category default.
- Sets the `PanelRail` category default.
- Surfaces the curated panels for the stage in the rail (replaces today's hard-coded `PRIMARY/SECONDARY/COLLAB` columns).
- Loads a panel-visibility preset (does not overwrite user's last layout for that stage; persisted per stage in `workspace.store`).
- Updates the page title / breadcrumb.

### Stage Curation

| Stage | Default tools (ToolRail) | Default panels (PanelRail) | Headline action |
|---|---|---|---|
| Site | select, measure, sketcher | world-site, buildings, floors, rooms, tracing | "Import a base plan" |
| Design | select, wall, door, window, column, beam, draft-line, draft-polyline, hatch, offset, fillet, trim | structure, layers, inspector, rooms | "Draw walls then openings" |
| Customize | select, furnish, filler, worktop | catalog (tray), inspector, materials (tray), hardware, stylepacks, kw-prefs, component-designer, vendor-store, sales-channels, asset-packs | "Place modules and edit on-object" |
| Visualize | select, section, sketch-3d, massing | render, lighting, photometric, bake-views, design-tours | "Save views, render, tour" |
| Present | select | sheets, share, comments, design-tours | "Generate deck, share link" |
| Produce | select | cutlist, quote, mfg-rules, sheets, interop, **outputs-hub** (new) | "Verify production, publish WO" |

## Outputs Hub (new panel)

A single panel/route that renders cards summarizing every output of the current design and links to the dedicated panel for detail. Cards:

- Quote (status, totals, last revision) → opens `quote` panel/dialog.
- BOQ + Schedules (line counts) → opens `sheets`.
- Cutlist (panel count, last regen, board utilization) → opens `cutlist`.
- CNC bundles (formats checked, last export time) → opens `cutlist` w/ CNC tab.
- Render (queued/done/credits) → opens `render`.
- Photometric (lux/CRI summary) → opens `photometric`.
- Sheets / presentation deck (page count) → opens `sheets`.
- Production design verification (pass / fail rule list) → inline "Verify now" button → calls existing verify endpoint, surfaces blocks in card.
- Work-order publish (current draft, last published, drift flag) → "Publish WO" button.
- MES dashboard (per-panel events, last hour) → links to `routes/station.tsx`.

Implementation:
- New panel id `'outputs-hub'` registered in `panelRegistry`.
- Right-zone tray width ~28% on Produce preset; supports collapsing to a sidebar of cards.
- Reuses existing services (`presentationDeck.ts`, `quote.service`, cutlist hooks, mfg-rules verify route, work-orders route).
- Cards lazy-load summaries via existing API endpoints; no schema changes required initially.

## Tray vs Wide-Dialog

Add a per-panel preference `panelPresentation: 'tray' | 'dialog'` (persisted), default per panel:

| Panel | Default | Why |
|---|---|---|
| catalog | tray | Used continuously during placement |
| materials | tray | Drop-and-edit loop |
| hardware | tray | Attaches to object |
| cutlist | dialog | Reviewed in chunks |
| quote | dialog | Reviewed in chunks |
| floors | dialog | Wide cards |
| outputs-hub | tray (Produce) | Persistent reference |

Implementation: `WidePanelDialog.tsx` becomes `WidePanelHost.tsx` and renders either dialog or right-dock column based on the per-panel preference. The user can flip via a header button on the panel itself ("Dock as tray ⇄ Open as dialog"). `WIDE_PANEL_IDS` becomes the *capability* list; `panelPresentation[id]` is the active choice.

## Site Stage Onboarding

Replace today's first-run K&W wizard auto-pop with a Site-stage *welcome card*:
- Pinned at top of Site stage when project has no `kwPrefs` and no walls.
- Three buttons: "Import base plan" (opens Tracing tray), "Start from blank" (selects Wall tool), "Skip and use sane K&W defaults" (calls `applySkip` from wizard).
- The K&W wizard remains reachable from `kw-prefs` panel and from the welcome card "Customize K&W defaults" link, but no longer hijacks first-run.

## Stage Persistence

`workspace.store`:
```ts
type Stage = 'site' | 'design' | 'customize' | 'visualize' | 'present' | 'produce';
interface WorkspaceState {
  // ...existing
  stage: Stage;
  stageLayouts: Record<Stage, WorkspaceLayout>;
  panelPresentation: Partial<Record<PanelId, 'tray' | 'dialog'>>;
  setStage: (s: Stage) => void;
}
```

`setStage` saves the current layout into `stageLayouts[currentStage]`, then loads `stageLayouts[next]` (or curated default if missing).

## Migration Notes

- Existing `loadPreset('design'|'manufacture'|'present')` is kept as a power-user escape, hidden behind palette.
- `DESIGN_PRESET / MANUFACTURE_PRESET / PRESENT_PRESET` become seeds for `stageLayouts.{customize,produce,present}`.
- Persisted store version bump (`v10 → v11`) seeds `stage='customize'` (the most common starting point) and `stageLayouts` from the curated defaults table.

## Out of Scope for This Doc

- Real binary DWG round-trip (covered by `INF-LAG-11`).
- Render quality polish (`INF-LAG-12`).
- VR (`INF-LAG-01`).
- Wardrobe internal hardware depth (`INF-LAG-05`).

These are tracked separately in `lamna-infurnia-capability-audit-2026-04-25.md`.

-- end --
