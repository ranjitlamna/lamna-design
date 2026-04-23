# Infurnia Capabilities — Reference Doc

> Living reference. Last scrape: **2026-04-20**.
> Sources: [`infurnia.com`](https://www.infurnia.com), [`help.infurnia.com`](https://help.infurnia.com), [`apidocs.infurnia.com`](https://apidocs.infurnia.com), Oculus store, LinkedIn posts, Krowdbase listing. YouTube footprint sparse (founder talk 2019, embedded help-center clips). Update whenever they ship.

Use this as the **canonical baseline** when planning Lamna parity work. Every row should answer: *what does Infurnia ship today, and what's the minimal Lamna equivalent.*

---

## 1. Product surface (4 portals, post Nov-2025)

| Portal | Audience | Scope | URL host (typical) |
|---|---|---|---|
| **Infurnia Design** | designer | 2D/3D, BIM, render, share. **No mfg outputs/settings** | `design.infurnia.com` |
| **Infurnia Production** | production designer | verify manufacturability — cutlist, layout, connector, rules previewable in UI (no download). Publishes to a Work Order | `production.infurnia.com` |
| **Infurnia MES** | factory operator | downloads everything: cutlist, board layout, CNC files, panel labels, packaging | `mes.infurnia.com` |
| **Infurnia Admin** | org admin | catalog, users, billing, sales channels, project hub | `admin.infurnia.com` |

Workflow: Designer finishes → creates **Production Design** (copy or shared) → Prod-designer verifies → Publishes to **Work Order** → MES sees it.

---

## 2. Hierarchy & file model

```
World
 └─ Building[]
     └─ Floor[]
         └─ Room[]
             └─ Walls / Doors / Windows / Modules / Decor / Lighting / Tiling / FalseCeiling
```

- **World level**: site-scale geo, multi-building plot
- **Building level**: rename, move, clone, delete
- **Floor level**: name, elevation, base shape, base thickness, base material, add/delete
- **Room level**: settings — finishes, dims, ceiling
- **Layer system**: layers (color/lineWidth/visible/locked), grouped into **Layer Sets** (clone/switch/delete). Default vs user-created layers.
- **Levels of view**: Plan / 3D / Elevation / Section
- **Project unit**: switchable (mm / cm / m / ft-in)

---

## 3. Design tools

### 2D draft (CAD-style)
- Line, polyline, trim, offset, annotate, dimension
- Tracing background (DWG / image upload, scale + units)
- Auto-dimension all walls + openings (1-click)
- Multi-select, isolate/quick-hide
- Layer + layer-set toggling

### 3D sketch (concept massing — "Sketch" tool)
- Pencil, shape makers (rect/circle), arc
- Push/pull on any 3D face
- Curve integration via arc tool

### Floor planning (BIM)
- Walls (straight only in plan editor)
- Doors / windows / columns / beams (parametric inserts)
- Mark room name + room type
- Auto round-trip 2D ↔ 3D ↔ elevation
- Snap: endpoint, midpoint, grid (no perp/par/extension/angle-lock)
- Measure tool

### Wall design & treatment
- Custom **false ceiling** shapes
- **Cove + ceiling lights** along false ceiling
- Custom **tiling patterns** (multi-pattern per room)
- Per-wall custom shapes + materials

### Modular design (kitchen / wardrobe / TV-unit / vanity)
- Drag-drop from default catalog (hundreds of cabinets)
- Customise + save to personal catalog
- **Component Designer**: full custom cabinet author
- **Global preferences** for kitchen+wardrobe (carcass core, back core, ext/int finish, edge banding, shutter, handle, countertop, skirting) — applied to newly-added units
- Smart placement: auto-rotation, collision avoidance
- Wardrobe internal config: shelves, hangers, drawers, dividers, mirrors, divisional shutters, ventilation grills, glass tints

### Levels & settings UX
- Building / floor / world-level setting panels
- Switch building / floor without losing context
- Room settings panel for per-room overrides
- Default property templates per category

### Versioning
- **Version saves** + version history
- Switch to older version
- Auto-save on cloud
- Lock / unlock design file
- Designs persist forever; downloadable as `.blend`

### Asset upload (custom catalog)
- 3D model fmts: `.blend`, `.obj`, `.skp` (SketchUp), `.gltf`, `.glb`
- Custom materials: jpg/png seamless textures
- Catalogs shared by product companies

### Interop
- **DWG**: import as tracing bg + export plan
- **Blender**: download design as `.blend`
- (No native Revit/IFC/Rhino as of doc)

---

## 4. Catalog & ecosystem

### Default catalog
- Hundreds of cabinets / wardrobes / TV units
- Furniture, furnishings, appliances, props
- Sales-channel-gated visibility & pricing per region

### Hardware vendor stores (subscribable inside app)
Live, vendor-maintained SKUs:
- **Hettich**
- **Blum**
- **Häfele**
- **Kessebohmer**
- **Salice**
- **Grass**
- (others added periodically)

### Custom org catalog
- Personal SKUs from upload
- Personal materials
- Per-user vs per-org scope

### Templates
- **Design templates** — start new design from template
- Manager authors templates for the org

---

## 5. Visualisation & render

### In-editor visualisation
- 3D walkthrough
- Multi-viewport (plan / 3D / elevation simultaneously)
- Bake view (precompute scene for VR)

### Cloud render service (credit-metered)
| Type | Resolution | Cost (credits) |
|---|---|---|
| HD render | 1280×720 | **free** |
| FHD render | 1920×1080 | 1 cr ($0.10) |
| 4K render | 3840×2160 | 5 cr ($0.50) |
| 4K 360° pano | — | 5 cr |
| 6K 360° pano | — | 12.5 cr |
| 8K 360° pano | — | 20 cr |
| 3D live render | 4K | 25 cr |
| VR | — | free (device required) |

- 100 free credits / user / month
- Multiple parallel renders (work on next design while previous renders)
- Compile pano scenes → **design tour**

### VR — "Infurnia ArchiVerse"
- Native **Oculus Quest 2 / 3** app on Oculus store
- Activation: email Customer Success Mgr → app entitlement
- "Bake view" link from design portal pasted into VR app
- Real-time design changes reflected in VR
- Required spec: Win PC w/ 16 GB RAM, i7-12gen, RTX 3070Ti 8 GB

### Sharing
- Web link share (interactive 3D in client browser/phone)
- No app install for client
- Generic share page (no per-org branding documented)

---

## 6. Documentation outputs

| Output | Notes |
|---|---|
| Working drawings | auto from 3D, dims included |
| Floor plans | auto, all floors |
| Elevations | auto per facing wall |
| Schedules | door / window / others |
| BOQ / BOM | one-click, real-time, includes panels + hardware + materials + appliances |
| Quotation | one-click, uses material rates |
| Presentations | client-facing |
| 2D PDF | drawings export |
| DWG export | floor plan |

---

## 7. Manufacturing (MES + Production Design)

### Production Design portal
- Verify manufacturability before WO
- Edit / preview rules + connectors + cutlist + layout
- Republish to existing or new WO

### Work order management
- Create from Production Design only (post Nov-2025)
- Real-time progress tracking
- Re-sync WO with design

### Cutlist generation
- Instant, optimised
- Descriptive previews per panel + finish
- Single-click

### Board layout (nesting)
- Per-panel optimised layout
- All board types / finishes / dims / panel #s in one view
- Unique board IDs linked to fulfilment tags
- Utilisation % shown

### CNC outputs (1-click download)
| Format | Machine |
|---|---|
| `.mpr` | Homag |
| `.cix` | Biesse |
| `.pgmx` | SCM |
| (native) | Felder |
| `.csv` | CNC + manual beam saws |
| Drilling + routing outputs | generic |

### Manufacturing Rules engine
- AND/OR predicate builder
- Conditions: component type, sub-unit (e.g. "Carcass excluding back panel"), property (width/height/no-cond), material tag (e.g. "BWR Ply")
- Actions: **pre-milling value** (e.g. 0.5 mm), connector spec, others
- Rules must be **activated** to take effect on output
- Lives in "Design Intelligence" section

### Panel labels
- Auto part identification + tracking
- Sawing-order timeline tracking
- Downloadable PDF panel-label sheet
- Customisable

### Packaging & shipment
- No-missing-panels guarantee + searchability
- **Exploded 3D view** for on-site assembly

### MES billing
- Separate from design seats
- Per-WO or per-panel billing model

---

## 8. Admin & ops

### Admin dashboard
- User mgmt + role/access
- Catalog mgmt (3D models, materials, hardware)
- Project Hub: real-time view of every designer's WIP
- Project status pipeline (designer marks stage → mgr sees in hub)
- Billing & subscription
- Settings + global prefs

### Sales channels
- Regional pricing frameworks
- Per-region product availability
- Per-region SKU visibility

### Locking
- Lock design file (prevent edit while reviewing/printing)

### Collaboration
- Co-design (real-time multi-user mentioned in marketing; not deeply documented)
- Web-link share

---

## 9. API & integrations

- Public REST API at [`apidocs.infurnia.com`](https://apidocs.infurnia.com)
- GitHub: [`infurnia/api_integration`](https://github.com/infurnia/api_integration)
- Auth: token-based
- Endpoints cover projects, designs, catalogs, work orders (limited public surface vs internal)
- No documented webhooks / push (email-only notifications)

---

## 10. Pricing model (public)

- **Individual / freelancer / student**: free (design)
- **Team plan**: paid (catalog mgmt, multi-user, custom cabinets)
- Listed price: **USD $125 / mo** start (per Krowdbase)
- Render credits: separate metered pool
- MES: separate billing
- Pause/suspend allowed; pro-rated monthly
- Free trial available, no credit card

---

## 11. System reqs

- **Browser**: 64-bit Chrome only
- **Min spec**: i5-9gen, 8 GB RAM, integrated GPU
- **VR spec**: i7-12gen, 16 GB RAM, RTX 3070Ti 8 GB, Quest 2/3
- Cloud-only (no offline / desktop install)

---

## 12. Known gaps in Infurnia (where Lamna can keep advantage)

1. Snap: endpoint/midpoint/grid only — no perpendicular/parallel/extension/angle-lock
2. Walls: straight only in plan editor — no arc, no partial-height
3. Constraints: snap-and-pray — no formal `parallel/perpendicular/equal/lockDim` solver
4. Stairs: wizard-driven straight + L (no parametric data primitive exposed)
5. Lighting: vendor pick — no first-class `LightFixture` w/ IES / Kelvin / lumens / beam-deg
6. Sections: built-in elevation only — no user-authored `SectionPlane`
7. Per-face finish: one material per cabinet (no per-face paint or per-edge band override)
8. Door/handle style: vendor list only (no enum + handle-SKU on every module)
9. Quote: cloud-only, paywalled, no rule DSL / no add-ons / no revisions / no diff
10. Stylepacks / decor: vendor curated, manual placement (no autoplace + decor schema)
11. Notifications: email only (no in-app feed + push hooks)
12. Realtime collab: not deeply public (marketing only; CRDT presence not documented)
13. WebXR / AR: only native Quest app — no in-browser AR for phones
14. Branded share page: generic only (no logo/color/tagline per org)
15. Cost: per-seat SaaS + render credits (no self-host / no OSS)
16. Stack: closed JS, vendor-locked, no public source for cabinet engine
17. Notification webhooks / push transports: absent
18. Multi-currency / e-sign / nested rule groups in quote: absent
19. Photometric report (lux/CRI): absent
20. Mobile native: VR-only (no iOS/Android measure-and-place app despite marketing claim)

### Lamna implementation delta (gate review — 2026-04-21)

*This block tracks Lamna progress against §12 “advantage” themes; it does not assert Infurnia shipped new features.*

| §12 # | Topic | Lamna status |
|------|--------|----------------|
| 11 | Notification webhooks / push | **Partial:** signed outbound webhooks + admin UI + `docs/webhooks.md`; `mes.usage.recorded` catalogued (producer TBD). |
| 17 | Photometric report | **Partial:** lux grid + summary in app; **PDF export** from Photometric panel (`web/src/services/photometric-report.ts`). |
| 19 | Mobile native | **Partial:** Expo app with native **tour** + **quote accept** (signature capture); WebView preview path retained. |

**Gate checklist:** run `npm run audit:playbook` from repo root for P0 signals; complete **pilot smoke** (design → WO → coverage/diff → CNC/labels → render retry) in staging before marking G1 fully closed.

---

## 13. Source map

| Topic | Primary URL |
|---|---|
| Marketing — interior | https://www.infurnia.com/interior-design-software |
| Marketing — architecture | https://www.infurnia.com/architecture-design-software |
| Marketing — kitchen | https://www.infurnia.com/kitchen-design-software |
| Marketing — render | https://www.infurnia.com/render |
| Marketing — MES | https://www.infurnia.com/infurnia-mes-manufacturing-execution-software |
| Pricing | https://www.infurnia.com/pricing |
| Help — Get Started (85 articles) | https://help.infurnia.com/en/collections/6276510-get-started |
| Help — Design | https://help.infurnia.com/en/collections/6276842-design |
| Help — Customise | https://help.infurnia.com/en/collections/6276843-customise |
| Help — Manufacture | https://help.infurnia.com/en/collections/6276845-manufacture |
| Help — MES Portal | https://help.infurnia.com/en/collections/9583982-mes-portal |
| Help — Updated WO workflow (Nov-2025) | https://help.infurnia.com/en/articles/12959895-updated-workflow-for-creating-work-orders |
| Help — VR setup | https://help.infurnia.com/en/articles/9240912-how-to-set-up-your-vr-with-infurnia |
| Help — DWG import | https://help.infurnia.com/en/articles/8468733-how-to-add-dwg-drawings-to-infurnia |
| Help — Pre-milling rule | https://help.infurnia.com/en/articles/9673660-how-to-add-pre-milling-value |
| Help — Global K&W prefs | https://help.infurnia.com/en/articles/8516599-how-to-set-global-preferences-of-your-kitchen-wardrobe |
| API docs | https://apidocs.infurnia.com |
| GitHub integration repo | https://github.com/infurnia/api_integration |

---

## 14. Update protocol

When Infurnia ships something new:
1. Add row to relevant section above with **date** in parentheses
2. If it closes a Lamna-advantage row in §12, move/strike it
3. Bump "Last scrape" date at top
4. Reflect new feature in the next dated `infurnia-YYYY-MM-DD.md` snapshot
