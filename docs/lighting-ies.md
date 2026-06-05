# Lighting · IES presets and catalog

## `LightFixture`

Fixtures carry `kind`, plan `x`/`y`, mounting height `z`, optional `iesPreset`, optional `iesUrl` (URL or small `data:` IES blob), plus `lumens`, `kelvin`, and `beamDeg`. Blender export uses `toBlenderLights()` in `@lamna/parametric`.

## Built-in catalog (BI-W2)

`LIGHTING_CATALOG` in `packages/parametric/src/lightingCatalog.ts` lists 30+ starter SKUs. The **Lighting** panel exposes them under **IES catalog** for one-click placement (`makeFixture` fills defaults from `LIGHT_DEFAULTS`).

## Lux heatmap / photometric preview

`computeLuxGrid()` accepts optional `candelaAt(fixture, angleDeg)`. When any merged fixture has `iesPreset` or `iesUrl`, the web preview and photometric report pass `catalogCandelaRatio` so the floor plane heatmap uses a beam-aware lobe instead of a pure cosine stub. This is **not** a full photometric parse of arbitrary IES files in the browser; production renders still substitute real IES in Blender when configured.
