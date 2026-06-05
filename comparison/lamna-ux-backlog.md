# Lamna UX Implementation Backlog

> Source: `lamna-ux-gap-matrix.md` + `lamna-ux-redesign.md` + `infurnia-workflow-map.md`.
> Each ticket: severity, scope, files, change, risk, verification.
> Items marked DONE landed during the audit cycle (commit context: 2026-04-25).

## Legend
- **Sev**: P0 blocks new user, P1 slows expert, P2 polish.
- **Risk**: Low (additive), Med (state shape change), High (touches design data).

## Done in audit cycle

| ID | Sev | Title | Files |
|---|---|---|---|
| UX-001 | P0 | KwDefaultsWizard viewport trap fix (Esc + scroll) | `web/src/components/workspace/panels/KwDefaultsWizard.tsx` |
| UX-002 | P0 | Onboarding tour copy: tools = letters, views = numbers | `web/src/components/workspace/OnboardingTour.tsx` |
| UX-003 | P0 | Shortcut conflict resolution: panels move to `Shift+letter` | `web/src/hooks/useKeyboardShortcuts.ts`, `web/src/components/workspace/PanelRail.tsx`, `web/src/components/workspace/ToolRail.tsx` |
| UX-004 | P0 | CommandPalette registers all 38 PanelIds | `web/src/components/workspace/CommandPalette.tsx` |
| UX-005 | P1 | StageBar visible in TopRibbon + `activeStage` in workspace store | `web/src/components/workspace/StageBar.tsx`, `web/src/components/workspace/TopRibbon.tsx`, `web/src/stores/workspace.store.ts` |

## Sprint 1 — Stage scaffolding (Low risk)

| ID | Sev | Title | Files | Change | Risk | Verify |
|---|---|---|---|---|---|---|
| UX-010 | P0 | `panelRegistry.ts` single source of truth | new `web/src/components/workspace/panelRegistry.ts`, refactor `PanelRail.tsx` + `CommandPalette.tsx` to consume it | One record per PanelId: `{ id, label, icon, openMode: 'dock'|'wide', stage, shortcut? }`. | Low | Snapshot rail + palette match registry; unit test enumerates every PanelId. |
| UX-011 | P1 | StageBar drives default panel set per stage | `StageBar.tsx`, `PanelRail.tsx` | When `activeStage` changes, auto-select the matching PanelRail category and surface that stage's primary panel. Existing layout preset logic untouched. | Low | Cypress: click each stage chip → expected panel becomes active. |
| UX-012 | P1 | Help cards in stage 1 link to in-design setup | new `WorkspaceWelcomeCards.tsx` shown in stage `site` when no rooms exist | Cards open `world-site`, `kw-prefs`, `tracing`, not the admin route. | Low | Visual review only. |
| UX-013 | P2 | Persist `activeStage` per design id | `workspace.store.ts` persist config | Add `activeStage` to `partialize`. | Low | Reload preserves stage. |

## Sprint 2 — Outputs Hub (Med risk)

| ID | Sev | Title | Files | Change | Risk | Verify |
|---|---|---|---|---|---|---|
| UX-020 | P0 | Add `outputs-hub` to `PanelId` union | `web/src/stores/workspace.store.ts`, registry | New panel id, default visible in stage `produce`. | Low | Type-check + persist migration: existing slots map gains a default slot. |
| UX-021 | P0 | `OutputsHubPanel.tsx` skeleton w/ 6 rows | new `web/src/components/workspace/panels/OutputsHubPanel.tsx` | Rows: Quote, Cutlist+Nesting, Sheets, Deck, Renders, WO Pack. Each row = status badge + last artifact + actions (Regenerate / Download / Share). Wraps existing services, no new endpoints. | Med | Unit test: stub services, ensure each row triggers correct hook. |
| UX-022 | P0 | Header: verified production design id + Verify CTA | `OutputsHubPanel.tsx` | Reads `useProductionDesign` (existing). On drift, show banner with "Verify". | Low | Manual: with drift → banner shows; after verify → green. |
| UX-023 | P1 | Hub row "Open underlying panel" deep-link | `OutputsHubPanel.tsx` | Each row has a kebab → opens the original panel for advanced edits. | Low | Click → corresponding wide / dock panel opens. |
| UX-024 | P1 | Telemetry counter `outputs_hub_regenerated_total` | `web/src/lib/metrics.ts`, `OutputsHubPanel.tsx` | Increment on every action. | Low | Unit test on metrics increment. |

## Sprint 3 — Inspector consolidation (Med risk)

| ID | Sev | Title | Files | Change | Risk | Verify |
|---|---|---|---|---|---|---|
| UX-030 | P1 | One Inspector shell with type-routed tabs | `web/src/components/workspace/inspector/Inspector.tsx`, type-specific sub-components | Single component reads `ws.selection.kind` and renders the matching tab set: module → layout/shutters/internals/hardware/material/pricing; wall → geometry/finish/openings; etc. | Med | Existing inspector tests must still pass; add tab-switch tests. |
| UX-031 | P1 | Promote Wardrobe Internals to a tab | inspector module variant | Tab visible whenever a wardrobe-class module is selected. | Low | Selection of wardrobe → Internals tab present. |
| UX-032 | P2 | Inline lights / comments inspector tabs | inspector | Light selection → photometric tab; comment selection → reply tab. | Low | Manual. |

## Sprint 4 — Catalog + materials placement UX (Med risk)

| ID | Sev | Title | Files | Change | Risk | Verify |
|---|---|---|---|---|---|---|
| UX-040 | P0 | Catalog defaults to right-rail dock during stage 3 | `WIDE_PANEL_ID_LIST`, `panelRegistry.ts`, `PanelRail.tsx` | Remove `catalog` from wide-only list; keep "Manage catalog" wide entry. | Med | Snapshot: stage `customize` opens catalog as a docked panel; existing wide pin still works. |
| UX-041 | P1 | Materials swatch strip under canvas in stage 3 | new `MaterialsTray.tsx`, `CenterStage.tsx` | Thin strip with recent + favorite materials, drag to apply. | Med | Drag-drop e2e; falls back to MaterialsPanel when collapsed. |
| UX-042 | P1 | Smart-place from catalog tile shows pricing | `CatalogPanel.tsx` | Each tile shows price under current sales channel. | Low | Visual. |

## Sprint 5 — Designer→Producer handoff (Low risk, high value)

| ID | Sev | Title | Files | Change | Risk | Verify |
|---|---|---|---|---|---|---|
| UX-050 | P0 | Stage 6 default opens Production Design panel | `StageBar.tsx`, registry | Switching to `produce` opens `production-design` panel. | Low | E2E: switch stage → panel visible. |
| UX-051 | P1 | Verify success toast → CTA "Open Outputs Hub" | `production-design.service` callsite | After verify, toast.success with action button. | Low | Manual. |
| UX-052 | P1 | MES status tile in Outputs Hub links to `/station/:id` | `OutputsHubPanel.tsx` | Tile shows last 5 panel events + link. | Low | Manual w/ seeded events. |

## Sprint 6 — Polish & docs

| ID | Sev | Title | Files |
|---|---|---|---|
| UX-060 | P2 | Update screenshots in `docs/screenshots/` to reflect StageBar |
| UX-061 | P2 | Update `docs/keyboard-shortcuts.md` with `Shift+letter` panel toggles |
| UX-062 | P2 | Update onboarding to include a stage walkthrough step |
| UX-063 | P2 | Update README "Workflow" section to mention 6 stages |

## Rollout & Risk Notes
- All Sprint 1-2 changes are additive: existing localStorage layouts continue to load. Persist migration: when `activeStage` is missing, derive it from current visible panels.
- UX-040 (catalog dock) is the only behavioural change visible to existing users; ship behind a feature flag `lamna.workspace.catalogDock = true` for one release.
- All deletions of "wide-only" enforcement should keep the wide variant available via right-click "Open as wide" so muscle memory survives.
- Tests: add a `web/test/ux-stages.test.tsx` covering StageBar interaction + OutputsHubPanel rendering with mocked services.

## Acceptance for "UX redesign complete"
1. New user opens a fresh design → lands on stage 1, sees a welcome card, completes setup without opening admin.
2. Webinar K1 workflow (kitchen E2E) is reproducible in Lamna without leaving the workspace.
3. Every PanelId is reachable from rail OR palette OR stage default.
4. No keyboard shortcut is wired to two different surfaces.
5. WO publish from Outputs Hub uses verified production design id (no silent drift).

-- end --
