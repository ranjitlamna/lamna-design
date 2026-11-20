# EXP-2026-11-10-001 — Blank design is a 4 m × 3 m room named Kitchen

| Field | Value |
|---|---|
| Bug ID | EXP-2026-11-10-001 |
| Feature / workflow | A. Project management, B. Room design. Junior interior designer, new client room. |
| Severity | Medium |
| Frequency | 1/1. Every blank design created in this session. |
| Project fixture | Smoke Project `smkmppl3fok` (LamnaPlus id 24). Design `QA junior living 2026-11-10`, id `cmwawuawy000115d01hcqhm3g`. |
| Browser | Cursor embedded browser, `http://localhost:5176`, logged-in designer session. |

## Reproduction

1. Open Projects. Enable **Show E2E / smoke jobs**. Select **Smoke Project smkmppl3fok**.
2. Click **+ New design**.
3. Leave **Blank design** selected. The card reads: "Empty 5m × 4m room — build everything from scratch."
4. Click **Continue**. The name step repeats: "The empty floor plan starts at 5m × 4m."
5. Name the design `QA junior living 2026-11-10`. Click **Create design**.
6. Open Entity Info for the room. Read the plan dimensions.

## Expected

A blank room 5000 mm × 4000 mm, with a neutral name, matching the dialog on both steps.

## Actual

Entity Info shows room name **Kitchen**, size **4000 × 3000 × 2700 mm**. The plan labels the same edges **4000 mm** and **3000 mm**. Saved state (`GET /api/v1/designs/cmwawuawy000115d01hcqhm3g`, revision 2 and still revision 6 after reload) has four walls:

- `(0,0) → (4000,0)`
- `(4000,0) → (4000,3000)`
- `(4000,3000) → (0,3000)`
- `(0,3000) → (0,0)`

Height 2700 mm, thickness 150 mm. Category combobox is `(none)`. The room name stored on the design is `Kitchen`.

A designer who trusts the dialog starts a paid room 1 m short on both axes and with a kitchen label on the BOQ.

## Evidence

- `qa/bug-reports/_shots/cdp-full.png` — plan with 4000 mm and 3000 mm labels.
- `qa/bug-reports/_shots/junior-3d.jpg` — same box in 3D after reload of the saved design.
- Dialog copy is in `web/src/components/projects/NewDesignDialog.tsx` ("5m × 4m"). The created state comes from `getDefaultDesign()` / `getDefaultSpace('Kitchen')` in `web/src/services/mock-data.ts` (4000 × 3000).

## Console

No `console.error` or page error was captured on this page after the console hook was installed (hook installed on the projects page, then the design route loaded).

## Network

`POST /api/v1/designs` succeeded (navigated to the new design). Later `GET` and `PUT /api/v1/designs/cmwawuawy000115d01hcqhm3g` returned 200. No 4xx/5xx on this flow.

## Suspected root cause (hypothesis)

The new-design dialog text was updated to 5 m × 4 m and was not wired to `getDefaultDesign()`, which still builds a 4000 × 3000 room named Kitchen.

## Resolution

Status: fixed. 2026-11-10. Independent audit classification: confirmed bug, S3, P2.

`getDefaultDesign()` now builds a room named `Room` with a 5000 × 4000 plan, height 2700, thickness 150. `NewDesignDialog` prints `blankRoomPlanLabel()` from those constants on both steps. Existing saved designs are not rewritten. Verified live on Smoke Project: design `QA blank 5x4 2026-11-10` (`cmway40oi001915d07taawjb5`) stored and showed Entity Info `Room`, `5000 × 4000 × 2700 mm`, category `(none)`. Prior design `cmwawuawy000115d01hcqhm3g` stayed Kitchen at 4000 mm.

Regression: `web/src/components/projects/NewDesignDialog.blank-room.test.tsx`. Log: `qa/fix-log.md`.
