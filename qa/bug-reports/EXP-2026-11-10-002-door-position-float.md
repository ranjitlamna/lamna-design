# EXP-2026-11-10-002 — Placed door position is an unrounded float

| Field | Value |
|---|---|
| Bug ID | EXP-2026-11-10-002 |
| Feature / workflow | B. Room design, H. Technical documentation. Door on a wall. |
| Severity | High |
| Frequency | 1/1 door placements in this session. The same float survived six saves and a reload. |
| Project fixture | Smoke Project `smkmppl3fok`. Design `QA junior living 2026-11-10` (`cmwawuawy000115d01hcqhm3g`). |
| Browser | Cursor embedded browser, `http://localhost:5176`. |

## Reproduction

1. Open the blank design from EXP-2026-11-10-001. Zoom extents so the 4000 × 3000 room is on screen.
2. Click the **Door** tool.
3. Click the right-hand wall (the wall from `(4000,0)` to `(4000,3000)`).
4. Open Entity Info. The selection is **Door on wall w-8658**.
5. Read **Position mm**. Save. Reload the design. Read the saved door.

## Expected

Position snaps to a whole millimetre (the field step is 50 mm). A drawing set can quote that number to site and to the factory.

## Actual

Entity Info showed:

`108.92116182572613`

Saved door (revision 2, and still revision 6 after reload):

```json
{
  "id": "door-04041794-66ac-4fca-8e69-dab9b664364a",
  "wallId": "w-8658a367-8f55-4ee9-868f-3a9560cb58df",
  "position": 108.92116182572613,
  "width": 900,
  "height": 2100,
  "thickness": 40,
  "swingDirection": "in"
}
```

Width, height, and thickness are whole millimetres. Only the click-derived position is a raw float. The 3D view shows that door tight against the corner, which matches ~109 mm, not a clean module offset.

## Evidence

- First Entity Info snapshot, before any typed edit, value `108.92116182572613`.
- `qa/bug-reports/_shots/after-door.jpg` — door leaf on the right wall, close to the top corner, with a dashed line leaving the wall to the right.
- `qa/bug-reports/_shots/junior-3d.jpg` — brown door on the same corner in 3D.
- `PUT /api/v1/designs/cmwawuawy000115d01hcqhm3g` request body contained `"position":108.92116182572613` (XHR hook, three saves, all HTTP 200).

## Console

No page error. After switching to 3D, one warning:

`THREE.WebGLProgram: Program Info Log: ... warning X4122: sum of 0.996094 and -2.98545e-017 cannot be represented accurately in double precision`

The 3D view still drew the room and the door. That warning is not treated as a separate defect.

## Network

`PUT` 200. No failed request on this placement.

## Suspected root cause (hypothesis)

The door tool writes the raw hit distance along the wall into `door.position` and never rounds to the millimetre. Entity Info prints that number with `String(value)`.

## Resolution

Status: display defect fixed. 2026-11-10. Independent audit: the High geometry / 50 mm snap / 2D-3D claim is an incorrect test assumption. The confirmed defect is S4: Entity Info printed the raw float.

Door and window millimetre fields now use `NumberField` `precision={0}`. The idle value and a commit round to the nearest millimetre. `step={50}` still applies only to the spinner and label-scrub. Click placement is still the raw projection, so a stored offset can stay a float until that field is committed. IBL intensity and other fields that omit `precision` are unchanged.

Regression: `web/src/components/workspace/inspector/DoorInspector.float.test.tsx`. It failed on `108.92116182572613` before the prop existed, then passed (display `109`, typed `1234` stored as `1234`). Log: `qa/fix-log.md`.
