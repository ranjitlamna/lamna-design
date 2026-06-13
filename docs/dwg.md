# DWG / DXF interop

Lamna always ships **ASCII DXF** export (`GET /api/v1/designs/:id/dxf`) from `@lamna/dwg` — no proprietary binaries for the geometry path.

## DXF layer conventions (BI-D3)

Query (and Interop panel) optional **`layerConvention`**:

| Value | Meaning |
|-------|---------|
| `lamna` (default) | `LMN_WALLS`, `LMN_OPENINGS`, `LMN_CABINETS`, `LMN_DIMS`, `LMN_NOTES` |
| `aia` | `A-WALL`, `A-DOOR`, `A-GLAZ`, `A-FURN`, `A-DIMS`, `A-ANNO`, `A-ROOM` (room name TEXT at plan centroid) |

Imports (`parseDxf` / DXF room append) treat **`A-WALL`** like walls and **`A-FURN`** like cabinet footprints, same as the Lamna layers.

**Automated check:** `npm run test:dwg-roundtrip` runs `@lamna/dwg` Vitest (emit → parse round-trip), then `scripts/dwg-oda-roundtrip.mjs`. The Node script **skips** when `DWG_EXPORT_ODA_CMD` is unset; when set, it writes a minimal DXF and asserts the converter produces a non-trivial `.dwg` (same `{inDxf}` / `{outDwg}` placeholders as the server).

## Host CAD matrix (manual)

| Output | LibreCAD | AutoCAD 2024 | Notes |
|--------|----------|----------------|-------|
| ASCII DXF (`lamna` / `aia`) | Recommended smoke | Recommended smoke | Geometry + layers; verify layer table in **Layer Properties**. |
| Binary DWG | Via ODA/LibreCAD import of converted file | Native | Only when `DWG_EXPORT_ODA_CMD` is set; converter quality depends on vendor. |

## Native DWG export (optional)

Binary **DWG** (`GET /api/v1/designs/:id/dwg`) is **optional**. When the host is not configured, the API returns **503** JSON and the **Interop** panel downloads DXF with an amber banner (T-W9b).

## Native DWG geometry import

`POST /api/v1/designs/:id/dwg-import` (multipart `file` = `.dwg`) opens the drawing on the server via `@node-projects/acad-ts`, converts to ASCII DXF, and appends a **new room** with walls/modules/dimensions/hatches — same merge rules as `POST …/dxf-import`.

- **Interop panel:** second file picker when the design is saved (`data-testid="interop-dwg-import"`).
- **Tracing underlay:** `POST /tracing/dwg` remains for SVG reference only — it does not mutate design geometry.
- **Fallback:** if the server cannot read the DWG, save as ASCII DXF and use DXF import.

## Self-host setup

1. Install a Teigha-compatible **File → DWG** converter that can run headless (many teams use ODA File Converter or a licensed ODA Drawings SDK build).
2. Set **`DWG_EXPORT_ODA_CMD`** in the server environment to a shell command that reads `{inDxf}` and writes `{outDwg}`.

Example (pseudo — adjust paths and flags to your converter):

```bash
DWG_EXPORT_ODA_CMD="\"C:/ODA/ODAFileConverter.exe\" \"{inDxf}\" \"{outDwg}\" ACAD2018 DWG 0 1"
```

- `{inDxf}` — absolute path to a temporary ASCII DXF emitted by Lamna.
- `{outDwg}` — absolute path where the converter must write the `.dwg` file.

3. Restart the API. The **Interop → Download DWG from server** button should then return `application/acad`.

## Security

Treat `DWG_EXPORT_ODA_CMD` like any shell hook: only trusted operators should set it; avoid interpolating untrusted request data into the command beyond the two placeholders managed by Lamna.
