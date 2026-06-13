# IFC import / export

## Export

`GET /api/v1/designs/:id/export.ifc` — full STEP IFC4 from `@lamna/parametric` (`designToIfc`).

Pinned version export: `GET /api/v1/designs/:id/versions/:versionId/export.ifc`.

## Import (live)

`POST /api/v1/designs/:id/ifc-import` merges parsed geometry into the design's first room.

- Parser: `packages/parametric/src/ifcImport.ts` (regex STEP parser — walls, doors, windows, modules, slabs, storeys)
- Stable package path: `@lamna/ifc-import` (re-exports `importIfc`)
- Dry-run preview: `POST /api/v1/designs/:id/ifc-import?dryRun=1`

Unsupported or partial mappings are listed in the response `warnings[]` array.

## Export audit (IFC4)

Automated audit: `packages/parametric/src/ifcExport.test.ts` runs `auditIfc4Export()` on `designToIfc()` output.

| Check | Pass criteria |
|-------|----------------|
| Schema | `FILE_SCHEMA(('IFC4'))` |
| Spatial tree | `IFCPROJECT`, `IFCSITE`, `IFCBUILDING`, `IFCBUILDINGSTOREY` |
| Shell | `IFCWALLSTANDARDCASE`, `IFCSLAB` |
| Openings / furniture | `IFCDOOR`, `IFCWINDOW`, `IFCFURNISHINGELEMENT` when present in design |
| Stable GUIDs | Same design → identical wall GUIDs across exports |
| Trailer | `END-ISO-10303-21` |

We do **not** ship `web-ifc` in the export path — output is hand-authored STEP text from `@lamna/parametric`. Import validation uses the regex parser in `ifcImport.ts`; full BIM round-trip (Revit GUID map) remains a follow-on.

## SketchUp / Revit feeder

Use the IFC export URL with a bearer token — see `addins/sketchup/README.md` and `addins/revit/README.md`.
