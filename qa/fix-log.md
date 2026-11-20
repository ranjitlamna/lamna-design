# Fix log

Fixes for defects confirmed in `qa/independent-audit.md`. One logical issue per entry. Rejected findings are not fixed here.

## EXP-2026-11-10-001 — blank design was a 4 m × 3 m kitchen

| Field | Value |
|---|---|
| Status | Fixed and verified |
| Severity | S3 Moderate (audit). Exploratory label was Medium. |
| Priority | P2 |

**Root cause.** `NewDesignDialog` promised an empty 5 m × 4 m room. `getDefaultDesign()` / `getDefaultSpace()` still built a room named Kitchen from walls at 4000 × 3000. The blank path in `projects.tsx` sends that seed as the create payload. Saved designs were internally consistent; the contract was not.

**Change.** Blank-room width, depth, height, thickness, and name live on constants in `web/src/services/mock-data.ts`. The dialog renders `blankRoomPlanLabel()` from those constants. Height 2700 and thickness 150 are unchanged. Already-saved designs are not migrated.

**Files.**

- `web/src/services/mock-data.ts`
- `web/src/components/projects/NewDesignDialog.tsx`
- `web/src/components/projects/NewDesignDialog.blank-room.test.tsx`

**Tests.** `npm -w web test -- src/components/projects/NewDesignDialog.blank-room.test.tsx`. Failed before the seed change (`Kitchen`, dialog looked up `4m × 3m` while the card said `5m × 4m`). Passed after (2/2). No Playwright spec creates a blank room; `e2e/app.spec.ts` only checks that New design enables after a mocked project click.

**Browser.** Logged-in session on `http://localhost:5176`, Smoke Project `smkmppl3fok` only. Dialog step 1: "Empty 5m × 4m room". Step 2: "The empty floor plan starts at 5m × 4m". Created `QA blank 5x4 2026-11-10` (`cmway40oi001915d07taawjb5`). GET and Entity Info: name `Room`, walls `(0,0)–(5000,0)–(5000,4000)–(0,4000)`, height 2700, thickness 150, modules 0, category `(none)`. Old design `cmwawuawy000115d01hcqhm3g` still named Kitchen with a 4000 mm first wall.

## EXP-2026-11-10-002 — Entity Info printed a click float

| Field | Value |
|---|---|
| Status | Display defect fixed and verified. Geometry claim not changed. |
| Severity | S4 Minor (audit). Exploratory label High is rejected. |
| Priority | P3 |

**Root cause.** `openingPositionFromWorld` stores the unrounded click offset. That matches the plan and the 3D view. `NumberField` then showed `String(value)`, so Entity Info printed `108.92116182572613`. The field `step` of 50 mm applies to the spinner and to label-scrub, not to placement.

**Change.** Optional `precision` on `NumberField`. Omitted, the raw value stays (IBL intensity uses step 0.1). Door and window position, size, sill, and thickness pass `precision={0}`, so the idle text and a commit use the nearest millimetre. Commit does not snap to `step`. Already-saved floats stay in the model until that field is committed.

**Files.**

- `web/src/components/workspace/inspector/Field.tsx`
- `web/src/components/workspace/inspector/DoorInspector.tsx`
- `web/src/components/workspace/inspector/WindowInspector.tsx`
- `web/src/components/workspace/inspector/DoorInspector.float.test.tsx`

**Tests.** `npm -w web test -- src/components/workspace/inspector/DoorInspector.float.test.tsx`. Failed before (`toHaveValue` received `108.92116182572613`). Passed after, including typed `1234` stored as `1234` and an unscoped `1.25` left alone. No Playwright spec covers this inspector field.

**Browser.** Smoke design `cmway40oi001915d07taawjb5`. A door click stored position `3100` (this click landed on a whole millimetre). Entity Info showed Position `3100`, Width `900`, Height `2100`, Thickness `40`. IBL intensity still showed `1`. The fractional display case is the unit test, not this click.

