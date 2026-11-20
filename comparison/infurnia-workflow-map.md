# Infurnia Workflow Map (Designer → Production)

> Built from `comparison/infurnia-video-inventory.md` (330 public videos), Infurnia public help/marketing pages, and end-to-end webinar viewing notes.
> Purpose: capture *how* Infurnia teaches the workflow, not *what* features it has. Live product: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md). Open gaps: [`docs/BACKLOG.md`](../docs/BACKLOG.md).

## Master Flow

```mermaid
flowchart LR
  A["1. Site<br/>project · plot · base"] --> B["2. Design<br/>walls · openings · ceiling"]
  B --> C["3. Customize<br/>catalog · cabinet · finish"]
  C --> D["4. Visualize<br/>2D · 3D · elevation · render"]
  D --> E["5. Present<br/>deck · share · approve"]
  C --> F["6. Produce<br/>quote · cutlist · CNC · WO · MES"]
  E --> F
```

Six named stages. Every Infurnia tutorial / webinar lives in exactly one stage, and every webinar walks the user **left to right** without backtracking through dialogs. The product UI mirrors the stages — top of screen has stage tabs, the rest of the chrome reshapes per stage.

## Stage Detail

### 1. Site (videos: A1–A4, ~10 in inventory)
- Project hub is a *route*, not a panel. New project → choose template → land in workspace already scoped to a building/floor/room.
- Tracing image / DWG import is taught as **step 1**, never as step 8.
- Plot / outdoor base is the same product surface; no separate "landscape" SKU.
- Building → Floor → Room hierarchy is sold as a feature, with its own first-class manager (not buried in a tree node).

### 2. Design (videos: B1–B4 + 34 architecture videos)
- Walls / doors / windows in a single chained tutorial (no "context switch" between tools).
- False ceiling + cove + soffit treated as primary architecture, not afterthought.
- Multi-storey is taught with a real project, not a settings page.
- Slabs, beams, columns share the same lesson as walls.

### 3. Customize (videos: C1–C4, D1–D6, E1–E4 + 66 cabinet videos + 61 catalog videos = ~135 videos, the corpus)
- Catalog browser is a left-side **tray** that stays open while you drag/drop. Drop snaps to walls instantly.
- Smart-place fills a kitchen run in one click. Feels native, not a wizard.
- Sales-channel pricing is shown **inside** the catalog tile (price chip on the card).
- Org / personal / vendor scope is a chip row on the catalog header — same browser, no separate route.
- Cabinet inspector is **adjacent** to the 3D, both update live; clicking a panel face highlights the corresponding inspector row.
- Wardrobe internals (hangers, dividers, lights) is a first-class tab on the inspector, not a hidden checkbox.
- Per-leaf material + per-edge banding happens on the *object you clicked* — no modal hop.
- Door style + handle SKU is side-aware; the inspector shows L/R chips that swap independently.
- Component Designer is taught as a *designer* task (not "developer mode"). Publish-to-org is one inspector button.
- Material library is a tray; material editor docks next to the swatch.

### 4. Visualize (videos: F1–F4 + 26 render videos + 8 lighting videos)
- View switch (Plan / 3D / Elevation / Section / Render) lives in **one** ribbon control on the top bar. No menu hunt.
- Saved views become slides in the deck (single source of truth).
- Cloud render queue is a side panel inside the same workspace, not a separate app.
- Lighting (ceiling, cove, spot, electrical) is taught here, alongside materials, never in admin.
- Pano / 360 tour authoring is continuous with view saving (same "save view" button → tour entry).

### 5. Present (videos: G1–G3, plus deck-to-client clips)
- Presentation deck is generated from the same saved views — single button, no setup.
- Public share link inherits org branding implicitly.
- Client comments + approval live next to the design, not in email.

### 6. Produce (videos: H1–H4, I1–I4, J1–J4 = 100+ videos)
- Quote opens the same right side panel — never a modal.
- Cutlist + BOQ + schedule taught as *one* report set.
- Production design verification is framed as a designer-friendly review, not an admin gate.
- Work-order publish = one panel + one button + one downloadable bundle.
- MES dashboard is explicitly an *operator* view, separate from designer view.
- Per-panel events (panel.cut / panel.sawn) bridge cutlist and billing.
- Board nesting view sits next to cutlist, not as a separate route.
- CNC format choice is a single dropdown; never a workflow.
- Labels include version + barcode by default.
- Sawing order is a reviewable schedule before publish.

## Cross-Cutting Patterns

| Pattern | Where it shows | Why it works |
|---|---|---|
| Object-first inspector | Cabinet, wardrobe, material, light, room | The thing you clicked drives the chrome. No mode menus. |
| Trays not modals | Catalog, materials, vendor, scope chips | Continuous flow — drop, edit, drop again, never lose canvas. |
| Saved view = single source | View, deck, tour, render | One save serves render, deck, tour. No re-pick. |
| Stage ribbon | Site / Design / Customize / Visualize / Present / Produce | Beginners always know where they are; pros use shortcuts. |
| Same panel = same surface | Quote, cutlist, sheets reachable from multiple paths but always render the same UI | No "where did I see this?" frustration. |
| Designer-friendly production gate | Production verification labeled as review, not as admin | Designers self-serve handoff; reduces back-and-forth. |
| Operator vs designer split | MES dashboard separate route | Each persona sees only their work. |

## Anti-Patterns Lamna Currently Has

These are surfaces in Lamna that violate the patterns above and should be on the redesign list:

1. Multiple paths to the same surface (rail / palette / preset / wide dialog) render different chrome, sometimes different state.
2. Output panels (sheets, photometric, mfg-rules, vendor-store, design-tours) are reachable only via palette typing or a preset, not via the rail.
3. Quote / cutlist / sheets each open their own modality; no unified "Outputs" stage.
4. Production handoff (production design verify, WO publish, MES) is scattered across `mfg-rules`, `cutlist`, server-only routes, and admin pages — no guided journey.
5. K&W wizard treats first-run setup as a blocking modal with no escape, instead of a tray you can defer.
6. Onboarding tour describes the tool model wrong (number keys vs letter keys).

-- end --
