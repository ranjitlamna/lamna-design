# Lamna Design — SketchUp extension

One-way import: pull a pinned IFC export from Lamna Design into the active SketchUp model.

> **Scope:** Design → SketchUp only. SketchUp → Lamna uses GLTF catalog upload in the web app (see **Catalog → Upload**). Freeform meshes respect `importMeshSmoothAngleDeg` on the module after placement (F5.2).

## Install (development)

### RBZ package (recommended)

From the repo root:

```bash
npm run package:sketchup-rbz
```

Install the generated `dist/lamna_import-v1.2.0.rbz` via **Window → Extension Manager → Install Extension…**

### Manual copy

1. Copy this folder to your SketchUp Plugins directory, e.g.  
   `%AppData%\SketchUp\SketchUp 2026\SketchUp\Plugins\lamna_import\`
2. Restart SketchUp — **Extensions → Lamna Import** appears in the menu.

## Configure

**Extensions → Lamna Import → Settings…**

| Field | Example |
|-------|---------|
| API base URL | `https://design.example.com` |
| Design ID | `clx…` |
| Version ID | `clx…` (optional — latest saved revision if blank) |
| Bearer token | paste from Lamna Design → Settings → API |

**Extensions → Lamna Import → Pin version…** lists saved design versions from `GET /api/v1/designs/{id}/versions` and stores the chosen version id for pinned IFC export.

Settings persist in `%AppData%\SketchUp\SketchUp *\SketchUp\Plugins\lamna_import\config.json`.

## Import

**Extensions → Lamna Import → Import design IFC…**

1. Confirms design id + optional version/revision in a dialog.
2. Downloads `GET /api/v1/designs/{designId}/export.ifc` (or `/versions/{versionId}/export.ifc`) with `Authorization: Bearer <token>`.
3. Validates `Content-Type` is STEP/IFC or octet-stream before writing temp file.
4. Runs SketchUp's native IFC importer (`Sketchup.active_model.import`).

## Round-trip walkthrough

| Step | Tool | Notes |
|------|------|-------|
| 1. Design in Lamna | Web canvas | Modular cabinets + freeform sweeps |
| 2. Export IFC | Outputs hub → **Download .ifc** | IFC4 walls, slab, modules |
| 3. Import to SketchUp | This extension | Native IFC geometry |
| 4. SketchUp chair → Lamna | Export GLTF from SketchUp | Upload in Catalog (admin) |
| 5. Place in design | Catalog browser | Set scale in Module Inspector if needed |
| 6. Smooth shading | Module Inspector slider | `importMeshSmoothAngleDeg` — no mesh rewrite |

## Limits

- **Mesh size:** Very large IFC files may exceed SketchUp importer limits — simplify in Lamna or export room-by-room.
- **Materials:** IFC carries basic surface names; PBR finishes may need reassignment in SketchUp.
- **Smoothing groups:** Imported GLTF smooth angle is applied at render time in Lamna, not baked into the file.

## Files

| File | Role |
|------|------|
| `lamna_import.rb` | Loader — registers extension |
| `lamna_import/extension.rb` | Menu, settings dialog, HTTP download + import |

Same IFC contract as the Revit add-in (`addins/revit/README.md`).
