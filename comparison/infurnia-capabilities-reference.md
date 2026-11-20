# Infurnia Capabilities — Reference Doc

> Living reference of **Infurnia’s** public surface. Last full Lamna comparison: **2026-10-26** ([`infurnia-2026-10-26.md`](./infurnia-2026-10-26.md)). Prior delta: [`infurnia-2026-09-13.md`](./infurnia-2026-09-13.md) (its Lamna status column is stale). Baseline scrape: 2026-04-20.
> Sources: [`infurnia.com`](https://www.infurnia.com), [`help.infurnia.com`](https://help.infurnia.com), [`apidocs.infurnia.com`](https://apidocs.infurnia.com) (422 on 2026-09-13 — unverified), Oculus store, LinkedIn posts, Krowdbase listing. YouTube footprint sparse (founder talk 2019, embedded help-center clips). Update whenever they ship.
> Rows tagged **(YYYY-MM)** were added or confirmed after the April baseline.

Use this as the **canonical baseline** when planning Lamna parity work. Every row should answer: *what does Infurnia ship today, and what's the minimal Lamna equivalent.*

**2026-10-26 check.** Help center has no dated article after [Sweep](https://help.infurnia.com/en/articles/14431754-sweep-tool) (2 Apr 2026). India price cards unchanged (Business ₹34,000 / Enterprise ₹2,20,000, ₹2 per panel). Global page contradicts that card ($0.05 vs ₹2, panorama credit labels, MES Lite/Pro add-ons still in the FAQ). **Belmetio** (announced 9 Sep 2026, press 30 Sep 2026) is a Bengaluru managed-manufacturing pilot, not a help-center feature. First project took 19 days against a 7-day target. Infurnia Sales, AI co-designer, and Warehouse still have no help article. Quest doc is still 24 Apr 2024 (baked viewer, CSM-gated). Honest Lamna score is in the 2026-10-26 file, not in the September delta.

---

## 1. Product surface (5 portals marketed, 2026-09; 4 + Admin operationally)

| Portal | Audience | Scope | URL host (typical) |
|---|---|---|---|
| **Infurnia Sales** (2026-04) | sales team, Enterprise only | integrated order mgmt · auto floor-plan import from image/PDF · **AI co-designer** (rapid option generation) · automatic first estimate + proposal. Launched IKC 2026-04-10 | — |
| **Infurnia Design** | designer | 2D/3D, BIM, render, share, **Auto Presentation** (2026-03), **Workscopes** (2025-12). **No mfg outputs/settings** | `design.infurnia.com` |
| **Infurnia Production** | production designer | verify manufacturability — cutlist, layout, connector, rules previewable in UI (no download). Publishes to a Work Order; one WO per workscope allowed | `production.infurnia.com` |
| **Infurnia MES** | factory operator | downloads everything: cutlist (+ **custom station formats**, 2025-10), board layout (+ **multi board sizes / offcuts**, 2025-09), CNC files, panel labels, packaging; mobile interface | `mes.infurnia.com` |
| **Infurnia Warehouse** (named 2026-03) | catalogue admin | central catalogue ("Add from Warehouse" in Admin; now branded as a portal) | via Admin |
| **Infurnia Admin** | org admin | catalog, users, billing, sales channels, project hub, core-material board sizes | `admin.infurnia.com` |

Workflow: Designer finishes → (optional **Workscope** per room/floor) → creates **Production Design** (copy or shared) → Prod-designer verifies → Publishes to **Work Order** (one per workscope if desired) → MES sees it. **₹2 per processed panel** charged at publish (2026-09 pricing).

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
- **Sweep tool (2026-04):** parametric sweep on a *shutter panel* (Panel → Construction → Edit Panel Design → Sweep; path + editable profile; classical mouldings) and on a *wall* (Tiling & Cutting → Sweep; cornice / moulding / panelling). Scoped to panels + walls, not a general solid tool.
- **Custom Shutter design (2024-11):** tiling-and-cutting sketch on a panel face; "change and apply" sets finish=none / material=self.
- **AI Floor Plan Importer (Business tier, 2026):** upload plan image → walls / doors / windows / slabs generated in one click. PDF input claimed for Sales portal.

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
- **Shutter System Configuration (2024-05):** pick a catalogue shutter system per partition (cabinet vs wardrobe sets)
- **Order quantity (2025-06):** Property → Customise → Order quantity = N → MES emits N copies (`C1.P2_1`, `_2`…) without duplicating in design
- **AI Generated 3D Design (Enterprise, 2026):** AI co-designer produces design options for iteration; billed from the 1000-credit pool. Output quality unverified.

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
- **Ozone** (2026-06; free on every tier incl. individual)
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
| **AI Enhanced render** (2025-09) | HD only | 2 cr |
| VR | — | free (device required) |

- Free credits: **200 / user / month** on Business (2026-09; was 100), **1000 / user / month** on Enterprise (pool also funds AI design). Extra credit ₹4 (India) / $0.10 (global)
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
| Presentations | client-facing; sheet templates from Infurnia defaults or org catalogue |
| **Auto Presentation** (2026-03) | one click → complete sign-off doc: cover, floor plans, elevations, dimensions, schedules; fully editable; **live-linked** to model ("edit once, update everywhere"). Business = Infurnia template; Enterprise = custom flow / template / brand. Community complaint (2026-08): weak auto-dimensioning |
| **Workscopes** (2025-12) | every output (quote, cutlist, layout…) scoped to a named subset — room / floor / whole design. Replaces the old level-selector; unified across outputs |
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
- **Custom Cutlist (2025-10):** MES → Published WO → Cutlist → Custom lists. Station-specific formats + machine configs (panel saw / beam saw / QC); "fields grouped by" (e.g. cut L×W → qty); custom columns

### Board layout (nesting)
- Per-panel optimised layout
- All board types / finishes / dims / panel #s in one view
- Unique board IDs linked to fulfilment tags
- Utilisation % shown
- **Multiple board sizes per core material (2025-09):** Admin → Hardware → Core material → Board size; per-WO sheet quantities (Design or MES → Layout → Settings → Add size + qty); **offcut reuse** by declaring size + qty under the material
- KDT `.NC` download from layout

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

### Machine constraints (2026-02, "experiment")
- **Clamping Restrictions:** per machine, declare ≥1 keep-out rectangles as `(startX, endX, startY, endY)` in terms of *final workpiece* `length` / `width` (e.g. `0.7*length → 1*length, 0 → 100`). If any operation (drill, route, L-trim) falls inside, panel is auto-rotated so the rectangle is clear
- Stacks on an existing **max-Y rotation** rule; `length/width` are post-rotation workpiece dims, not raw panel dims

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
- **₹2 per processed panel** (2026-09 pricing page), counted at publish-to-production. Earlier docs: per-WO or per-panel
- Onboarding: Business ₹60,000 (2-day factory visit by Production Systems Engineer); Enterprise ₹2,00,000 (5-day)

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

### Enterprise org model (2026-09 pricing page)
- Multiple branches / franchises under one account
- Projects, teams, catalogue segregated by **business unit** (`business_unit_id` also appears in the public API)
- Presentation flow / template / brand per org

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
- GitHub sample repo marked **no longer maintained**; APIs renamed (`sku_category/create`), `business_unit_id` now required on inventory / SKU calls; SKU 3D via GLB or OBJ+MTL
- **Enterprise-gated (2026-09):** "manage catalog, pricing, users via API", "integrate with CRM / ERP"
- No documented webhooks / push (email-only notifications)
- `apidocs.infurnia.com` returned 422 on 2026-09-13 — surface unverified

---

## 10. Pricing model (public)

### India page, 2026-09 (supersedes the April "Team plan" rows)

| Tier | Monthly | Seats incl. | Extra seat | Credits | Gated features |
|---|---|---|---|---|---|
| **Business** | ₹34,000 | 4 | ₹6,000 | 200 render / user / mo | AI floor-plan import · AI-enhanced render · unlimited HD · auto plans + elevations · one-click presentation (Infurnia template) · raw-material + panel pricing · cutlist + board optimisation · CNC outputs · MES QR tracking |
| **Enterprise** | ₹2,20,000 | 20 | ₹10,000 | 1000 / user / mo (render + AI design) | Infurnia Sales · AI Generated 3D Design · auto quotation · presentation on **own template** · API (catalog / pricing / users) · CRM / ERP integration · multi-branch / franchise · BU-segregated projects / teams / catalogue |

- **+ ₹2 per processed panel** at publish-to-production
- **Onboarding fee:** ₹60,000 (Business) / ₹2,00,000 (Enterprise) incl. factory visit
- Credit = ₹4 (India) / $0.10 (global); postpaid card or prepaid credit balance; one login per licence at a time
- **Individual / freelancer / student**: still free (design)
- Company signals (LinkedIn/Krowdbase, 2026-08): ~36 staff (−2.7 % YoY), est. $6 M revenue, $4.9 M total funding. Home banner "plans to file for IPO" — 2022 BSE-Startup IPO was withdrawn; current filing unverified

### Older rows (April baseline)
- Listed price: USD $125 / mo start (per Krowdbase, global)
- Render credits: separate metered pool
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

*Added 2026-09-13:*

21. **Auto Presentation lacks auto-dimensioning** on generated sheets (public user complaint, 2026-08). Lamna has `autoDimensionWall/Room`; extending to elevations flips this.
22. **AI features are Enterprise-gated** (₹2.2 L/mo): AI 3D design, own-template presentation, API, CRM/ERP, multi-branch. Lamna ships AI assist, branded share, webhooks/API on every tier and self-hosts.
23. **₹2 per processed panel + ₹60 k–2 L onboarding** — MES monetisation the factory feels every job. LamnaPlus pricing can be flat.
24. **Sweep is panel + wall only**, no general solid sweep / lathe. Lamna `SweepSolid` + `sweep.ts` (lathe, revolve, builtin profiles) is broader but unbound to panels — see BI-INF-A7.
25. **Clamping restrictions are an "experiment"** with fraction-of-workpiece rectangles and no per-machine profile library. Lamna can model machine profiles + keep-outs as first-class data in `cncFormats`.
26. **Workscopes are output filters, not release units with identity** — WOs per room share one Production Design but no cross-room revision pin or nest sharing is documented.
27. **Sales portal is a separate product** for large firms; dealers on Business tier get none of the proposal automation.

*Rows partially closed by Infurnia since April:* none of 1–20 struck. #10 (stylepacks / manual decor) untouched by AI co-designer as far as public evidence shows.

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
| Help — Workscopes (2025-12) | https://help.infurnia.com/en/articles/12959940-workscopes |
| Help — Clamping Restrictions (2026-02) | https://help.infurnia.com/en/articles/13684656-clamping-restrictions-in-machines |
| Help — Custom Cutlist (2025-10) | https://help.infurnia.com/en/articles/12638508-custom-cutlist |
| Help — Multiple board sizes (2025-09) | https://help.infurnia.com/en/articles/12441505-multiple-board-sizes-for-board-layout |
| Help — Order quantity (2025-06) | https://help.infurnia.com/en/articles/11667222-send-multiple-copies-of-the-same-design-for-production |
| Help — Sweep tool (2026-04) | https://help.infurnia.com/en/articles/14431754-sweep-tool |
| Help — Custom Shutter design (2024-11) | https://help.infurnia.com/en/articles/10063299-custom-shutter-design |
| Help — MES user roles (2025-03) | https://help.infurnia.com/en/articles/10717623-mes-user-access-guide |
| Help — Render charges | https://help.infurnia.com/en/articles/8548162-how-rendering-charges-are-calculated |
| Pricing — global | https://www.infurnia.com/global-pricing |
| LinkedIn — Infurnia Sales announce (2026-03-05) | https://www.linkedin.com/posts/nikhil-kumar-47707aa_large-interior-design-build-firms-20-activity-7435205854255099904-pLHT |
| LinkedIn — Auto Presentation (2026-03-12) | https://www.linkedin.com/posts/infurnia_activity-7437736981289144320-xYRa |
| LinkedIn — AI Floor Plan Importer teaser | https://www.linkedin.com/posts/infurnia_activity-7439983990167511041-ZPM2 |
| LinkedIn — Ozone catalogue (2026-06-11) | https://www.linkedin.com/posts/infurnia_infurnia-ozonehardware-interiordesign-activity-7470726459142135811-SzEk |
| LinkedIn — Auto Presentation re-promo + dimensioning complaint (2026-08-11) | https://www.linkedin.com/posts/infurnia_auto-presentation-feature-activity-7492948134994587648-tj3b |
| API docs | https://apidocs.infurnia.com |
| GitHub integration repo (unmaintained) | https://github.com/infurnia/api_integration |

---

## 14. Update protocol

When Infurnia ships something new:
1. Add row to relevant section above with **date** in parentheses
2. If it closes a Lamna-advantage row in §12, move/strike it
3. Bump "Last scrape" date at top
4. Reflect new feature in the next dated `infurnia-YYYY-MM-DD.md` snapshot
