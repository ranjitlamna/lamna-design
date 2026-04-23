# Coordinate System & Units

## Units

**All linear dimensions are millimetres (mm).** All angles are degrees unless noted otherwise. Areas are mm^2, volumes mm^3.

The Zod schemas in `@lamna/types` enforce a hard ceiling of 100,000 mm (= 100 m) on any dimension to catch obvious unit-confusion bugs.

## World axes

- `+x` -> right
- `+y` -> forward (away from the viewer in top view)
- `+z` -> up

This matches Three.js right-handed convention. Konva uses screen coordinates (`+y` down) - the camera in `useFloorPlanCamera` flips `y` for the top view.

## Floor-plan storage

Walls are stored as straight segments with `start` and `end` `Point2D` (mm). A room is the closed graph of its walls. Polygon containment uses the actual ordered ring of vertices (see `roomPolygon` in `web/src/lib/geometry.ts`).

## Elevation views

For non-top view modes the camera projects onto the wall closest to the viewer. The wall picker is graph-based: it picks the wall whose normal is most parallel to the view direction. This handles L-shaped and angled rooms correctly.

| view  | look direction | up    |
|-------|----------------|-------|
| top   | -z             | +y    |
| front | -y             | +z    |
| back  | +y             | +z    |
| left  | +x             | +z    |
| right | -x             | +z    |
| bottom| +z             | +y    |

## IDs

Use `crypto.randomUUID()` everywhere. `Date.now()`-based ids are forbidden (they collide on undo/redo and re-import).

## Edge-banding notation

`<face>*<thickness>*<height>`, e.g. `C1*0.8*22`. Stored as a free string in `CutlistRow.f|b|l|r`. Aggregation in `@lamna/parametric` keys on these fields - panels with different edges never merge.
