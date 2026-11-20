# EXP-2026-11-10-003 — Door position and width edits display, then save the old geometry

| Field | Value |
|---|---|
| Bug ID | EXP-2026-11-10-003 |
| Feature / workflow | B. Room design, H. Technical documentation, I. Reliability. Change a placed door, save, reopen. |
| Severity | High |
| Frequency | 3/3 saves after a typed edit. Position tried as 900, then 1200, then 1500. Width tried as 1000. |
| Project fixture | Smoke Project `smkmppl3fok`. Design `QA junior living 2026-11-10` (`cmwawuawy000115d01hcqhm3g`). |
| Browser | Cursor embedded browser, `http://localhost:5176`. |

## Reproduction

1. Place a door as in EXP-2026-11-10-002. Entity Info is open on that door. Position reads `108.92116182572613`. Width reads `900`.
2. Click **Position mm**. Clear it. Type `1500`. Press Enter.
3. Click **Width mm**. Clear it. Type `1000`. Press Enter. Click **Height mm** so the width field blurs.
4. Click **Save**. Wait until the button leaves "Saving…".
5. `GET /api/v1/designs/cmwawuawy000115d01hcqhm3g` (cache bypassed). Reload the design URL.

The same miss happened earlier with position `900` (fill + Enter + Save) and position `1200` (type + Enter + Save) before the 1500/1000 attempt.

## Expected

Saved door position is 1500 mm and width is 1000 mm. Reload and the 3D door both show the door moved along the wall and widened. The plan and the 3D view match the numbers in Entity Info.

## Actual

Entity Info kept showing Position `1500` and Width `1000` after Save. The button entered "Saving…" and returned to "Save". Revision moved from 2 to 6 across the saves.

The document on the server did not change the door:

| Revision after the save attempts | position | width |
|---|---|---|
| 2 (just after the click-place) | 108.92116182572613 | 900 |
| 3, 4, 6 | 108.92116182572613 | 900 |

An XHR hook on `XMLHttpRequest.send` recorded three `PUT /api/v1/designs/cmwawuawy000115d01hcqhm3g` calls, each HTTP 200, each body still containing `"position":108.92116182572613`. Body length 863 bytes. Width in the reloaded design stayed 900.

The 3D view (`qa/bug-reports/_shots/junior-3d.jpg`) still shows the door against the corner. That matches the stored ~109 mm, not the 1500 mm on screen.

Reload of `http://localhost:5176/design/cmwawuawy000115d01hcqhm3g?lp=24` brought the design back at revision 6 with the original float and width 900. The room name was still Kitchen.

## Evidence

- Entity Info snapshots after each type: values `900`, then `1200`, then `1500` and width `1000`, while the GET body stayed on the original door.
- `qa/bug-reports/_shots/junior-3d.jpg` — door still at the corner after the edits and the saves.
- XHR log (in-page, this session only): three PUTs, status 200, position field in the JSON body `108.92116182572613`.

## Console

No `console.error`, unhandled rejection, or page error was recorded by the hook during these saves.

## Network

`PUT /api/v1/designs/cmwawuawy000115d01hcqhm3g` → 200. The failure is the body, not the status. No 4xx/5xx.

## Suspected root cause (hypothesis)

`NumberField` keeps a draft string and commits only in `onBlur`. The draft on screen became 1500 / 1000 and stayed there across Save re-renders, so the field was not snapping back to the store. The PUT body was still the pre-edit door. Either `commit()` never called `updateDoor`, or a stale `hydrateFromServer` from `designQ.data` (the effect in `web/src/routes/design.tsx`) wrote the last server state back over the edit before Save read the store. This session did not distinguish those two. It did confirm the saved document and the 3D view ignore the numbers the designer just typed.

## Disposition

Not fixed. Independent audit (`qa/independent-audit.md`) classified this as an incorrect test assumption. The embedded page had no document focus, so clicks moved `activeElement` without a `blur` event. A delivered `onBlur` commits, and Save then persists that value. No product change.
