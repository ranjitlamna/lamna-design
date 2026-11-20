# Independent audit of the 2026-11-10 exploratory reports

Reviewer role: principal QA. This review did not discover the original findings and did not implement the application. No application source was changed.

Scope: the three reports under `qa/bug-reports/` and the summary in `qa/exploratory-testing-report.md`. Live checks used the already-open designer session on `http://localhost:5176`, design `QA junior living 2026-11-10` (`cmwawuawy000115d01hcqhm3g`), Smoke Project `smkmppl3fok` (LamnaPlus id 24). No other project was opened.

Severity below uses `qa/bug-severity-guidelines.md`. The exploratory reports used their own Medium/High labels. Those labels are not adopted unless the evidence supports them.

## Prioritized defects for the fixing phase

Only confirmed defects are listed. Do not schedule EXP-2026-11-10-003.

| Order | ID | Classification | Actual severity | Priority | Fix |
|---|---|---|---|---|---|
| 1 | EXP-2026-11-10-001 | Confirmed bug | S3 Moderate | P2 | Make the blank-design dialog and `getDefaultDesign()` describe the same room. |
| 2 | EXP-2026-11-10-002, display only | Confirmed bug, narrowed | S4 Minor | P3 | Show a rounded millimetre in Entity Info. Do not snap click placement to 50 mm. |

Rejected for the fixing phase:

| ID | Classification | Why it is not a fix |
|---|---|---|
| EXP-2026-11-10-002, geometry / 2D-3D / step-50 claim | Incorrect test assumption | The stored offset is the click projection. Plan, 3D, and the saved JSON agree. |
| EXP-2026-11-10-003 | Incorrect test assumption | Typed numbers stayed in the field draft. Blur never reached the page, so the model was never updated. A delivered blur commits, and save then persists that value. |

## Side effect of this review on the smoke design

The audit drove the same smoke design. After a synthetic `focusout` (see EXP-003), autosave wrote the door. `GET` at the end of the review returned revision 10, room name `Kitchen`, walls still 4000 × 3000 × 2700, door `door-04041794-66ac-4fca-8e69-dab9b664364a` at position `2100`, width `900`, height `2100`. That `2100` is not the click-placed value. The click-placed value recorded by the exploratory session was `108.92116182572613`. Do not treat revision 10 as evidence of a spontaneous geometry change.

---

## EXP-2026-11-10-001 — Blank design is 4 m × 3 m and named Kitchen

**Original claim.** Blank design dialog promises an empty 5 m × 4 m room. The created room is named Kitchen and measures 4000 × 3000 × 2700 mm. Filed severity: Medium.

**Classification.** Confirmed bug.

**Actual severity.** S3 Moderate. Priority P2.

The created rectangle is internally consistent. Plan labels, Entity Info, and the saved wall endpoints all say 4000 × 3000. Height 2700 and thickness 150 are not mentioned by the dialog, so they are not part of the mismatch. The defect is the create contract: both dialog steps say 5 m × 4 m, and the seed is a 4 m × 3 m room named Kitchen while the category combobox is `(none)`. A designer who reads the plan after create sees the true size. A designer who trusts the dialog, or who later reads the room name on a BOQ, starts from the wrong label and a room one metre short on both plan axes. This does not delete later edits.

**Evidence checked.**

- Dialog copy, both steps: `web/src/components/projects/NewDesignDialog.tsx` ("Empty 5m × 4m room" and "The empty floor plan starts at 5m × 4m").
- Seed: `getDefaultSpace(name = 'Kitchen')` and `defaultWalls()` in `web/src/services/mock-data.ts`. Walls are `(0,0)–(4000,0)`, `(4000,0)–(4000,3000)`, `(4000,3000)–(0,3000)`, `(0,3000)–(0,0)`, height 2700, thickness 150. `getDefaultDesign()` uses that space.
- Screenshot `qa/bug-reports/_shots/cdp-full.png`: plan edges labelled 4000 mm and 3000 mm. The duplicated chrome at the bottom of that capture is a full-page screenshot artifact, not a second render of the app.
- This review's `GET` of the same design still returns room name `Kitchen` and those four endpoints.

**Independent reproduction.** Not re-created as a second design. The existing design's saved walls match the seed function line for line, and the dialog strings are still the 5 m × 4 m copy. Another blank create would repeat it. No second design was created, so client projects stayed untouched.

**Root cause.** The dialog text and `getDefaultDesign()` are two sources of truth. The seed still builds a kitchen-sized default. The dialog was not wired to that function.

**Data loss / geometry.** No data loss. Starting geometry disagrees with the promise by 1000 mm on each plan axis. 2D and 3D agree with the stored walls. `formatLengthMm` rounds millimetres for plan labels, so the 4000 / 3000 labels are the stored lengths, not a second bug.

**Related.** `getEmptySpace` defaults to `"New Room"` and has no walls. The blank path does not use it. The name step also says the design can be renamed later from the workspace. This review did not hunt for that control. Absence of a rename button is not a finding here.

**Fix.** Pick one contract and use it in both places. If the dialog is the product promise, `getDefaultSpace` for this path should be a neutral name (not `Kitchen`) and a 5000 × 4000 plan. Leave height 2700 and thickness 150 unless product explicitly specifies them. If the seed is the promise, change both dialog sentences to 4 m × 3 m and stop implying a neutral room. Do not change only the label while leaving the other.

**Regression test.** A unit test that the blank-create payload's first room has the plan size and name chosen above. A component test that `NewDesignDialog` renders that same size. Do not assert `Kitchen` and `5m × 4m` together.

---

## EXP-2026-11-10-002 — Click-placed door position is a long float

**Original claim.** Door position saved as `108.92116182572613` is a High geometry defect. Expected: snap to a whole millimetre because the Entity Info step is 50 mm. 3D shows the door tight to the corner.

**Classification.** Split.

- Filed High claim (wrong geometry, 2D/3D desync, required 50 mm snap): **Incorrect test assumption.**
- Narrowed defect (Entity Info prints the raw float): **Confirmed bug**, S4 Minor, P3.

**Actual severity of the narrowed defect.** S4. The model value and the picture differ by less than 0.1 mm from a rounded 109 mm. That is not a manufacturing error. It is an inspector formatting error. Do not treat it as S1/S2 under the "wrong factory dimension" rule: the offset is the click, and rounding it changes the opening by a fraction of a millimetre.

**Evidence checked.**

- `openingPositionFromWorld` in `web/src/components/floor-plan/tools/geometry.ts` projects the click onto the wall and returns `clampOpeningPosition(...)` with no `Math.round`. Door placement calls it with width 900 (`DoorTool.tsx`). The same function places windows (`WindowTool.tsx`). Move uses `slideOpeningPosition`, which is also unrounded (`MoveTool.tsx`).
- `NumberField` `step` is applied by the spinner and by label-scrub (`Math.round(clamped / step) * step` in `Field.tsx`). It is not applied to click placement. Door position uses `step={50}` in `DoorInspector`. That step does not mean "store multiples of 50".
- Plan text uses `formatLengthMm`, which rounds millimetres with `Math.round`. The inspector uses `String(value)` as the draft, so it shows every decimal.
- DXF emission uses `door.position` as a start offset (`packages/dwg/src/dxf/emit.ts`), not as a text label. A raw click and a 1 mm-rounded click differ by less than 0.5 mm. This review did not export a drawing.
- Screenshots `after-door.jpg` and `junior-3d.jpg`: the leaf sits on the east wall at the corner. That matches ~109 mm from the wall start, not a misplaced opening. 2D and 3D agree with the stored number.
- The dashed stroke leaving the wall in `after-door.jpg` was not investigated. It is consistent with a swing indicator. It is not a confirmed defect.

**Independent reproduction.** The original float was still the saved position at the start of this review (Entity Info and the design GET, before the EXP-003 experiment). This review did not place a second door. The code path has no rounding step, so a click that is not on a whole millimetre must store a float. That is the implemented behaviour.

**Root cause of the display defect.** `NumberField` initialises and resets its draft with `String(value)`. Placement never rounds. The two facts together put the IEEE residue in the field a designer copies.

**Data loss / geometry.** None. The door is where the click landed. Saving and reloading preserved that offset until this review deliberately committed a new position (see the side-effect note).

**Fix.** When the field is not focused, display a rounded millimetre (0 or 1 decimal). On commit, round to the nearest millimetre so a typed `108.9` does not persist as a long float. Do not snap placement to 50 mm. A 50 mm snap would move a door by up to 25 mm and is not specified.

Rounding inside `openingPositionFromWorld` and `slideOpeningPosition` is optional and should be a separate product decision. It would keep DXF and IFC free of sub-millimetre click noise, and it would move an opening by less than 0.5 mm. Windows and the Move tool share those functions, so a door-only patch would leave the same float on the adjacent tools. Update `geometry.test.ts` if the return value becomes rounded.

**Regression test.** Render `NumberField` with value `108.92116182572613` and assert the unfocused text is `109` (or `108.9` if one decimal is chosen). A second test: `openingPositionFromWorld` on a non-integer projection stays unrounded unless product chooses model rounding, in which case the test asserts the chosen rounding and covers a window and a slide as well.

---

## EXP-2026-11-10-003 — Typed Entity Info values look saved and are not

**Original claim.** Typing position 900, 1200, then 1500, and width 1000, then pressing Enter and clicking another field and Save, left the server at position `108.92116182572613` and width 900. Entity Info kept the typed numbers. Revision climbed. 3D stayed at the corner. Filed severity: High. Hypothesis: blur commit never ran, or `hydrateFromServer` put the old document back.

**Classification.** Incorrect test assumption.

**Actual severity.** Not a defect on the evidence that can be trusted. Do not file it as S1 or S2. There is a residual product risk, stated below, that this session could not exercise in a focused window.

**What the original evidence actually shows.**

The XHR log is real: three `PUT`s returned 200 and the body still had the click float. Entity Info showed the typed numbers. Those two facts do not prove that a committed edit was discarded. `NumberField` keeps a local draft. `onChange` only updates that draft. `updateDoor` runs inside `commit`, and `commit` runs from `onBlur`. Enter calls `blur()`. Escape throws the draft away. Save in `TopRibbon` sends the Zustand `state` from the last render. It does not read the input. An uncommitted draft produces exactly the original report: the field shows the typed number, the PUT contains the old door, and 3D matches the store.

**Independent reproduction.** The embedded page reported `document.hasFocus() === false` for the whole check. In that state this browser moved `document.activeElement` without firing `blur` or `focusout`.

| Step | Field DOM | NumberField store prop | Saved position |
|---|---|---|---|
| After type `1600` and Enter (prior turn, same page) | `1600` | `108.92116182572613` | not saved in that step |
| Type `1700`, click Width | `1700` | `108.92116182572613` | unchanged |
| Call the input's React `onBlur` prop, then Save | `1700` | `1700` | `1700` (revision 8, two PUTs, width still 900) |
| Focus the field, type `1800`, click Save while the document is unfocused | `1800` | `1700` | `1700` (revision 9) |
| `width.focus()` from page script after setting the draft to `2100` | `2100` | `1700` | unchanged; native listener log for `blur` and `focusout` was empty |
| Dispatch `focusout` on the input | `2100` | `2100` | revision 10 via autosave, position `2100`, width `900` |
| Tab key via the browser tool | focus did not move | unchanged | unchanged |

A native listener on the position input recorded no `blur` and no `focusout` when the click tool moved `document.activeElement` to Width, and none when `HTMLElement.focus()` was called on Width. Dispatching `focusout` did run the React commit, and the store became `2100`. The earlier direct `onBlur` call committed `1700`, and Save persisted `1700`. Autosave, which reads `useDesignStore.getState()` at fire time, then persisted `2100`.

So the commit path works when the event arrives. The exploratory session used the same unfocused embedded browser. Its Enter, its click on Height, and its click on Save did not deliver `blur`. The draft updated because the typing tool did deliver input events. That is why the screen and the PUT diverged. It is not evidence that a focused user click fails to commit.

**hydrateFromServer was not the cause of the filed failure.** The store prop stayed on the old number while the draft showed the new number, before any save. There was no newer local edit for a refetch to overwrite. A save that completes and writes the query cache can still replace local state later if a committed edit races an in-flight PUT of an older payload. That race was not observed. It stays a risk, not a finding.

**Data loss / geometry.** The filed steps did not lose a committed edit. They failed to commit. 2D and 3D followed the store, not the draft, which is correct. This review then did commit `1700` and `2100` and those values were stored. Width stayed 900 because the width draft was never committed either.

**Residual risk (not confirmed).** `onSave` closes over the rendered `state` and does not flush the focused field itself. In a focused document, the click on Save blurs the input first and React applies the commit before the click handler, so the fresh render should be what is saved. This review could not confirm that order: the document never had focus, and a click there does not emit blur. Do not "fix" Save by guessing. A regression test in a normal browser is the right check. If that test fails, the fix is to flush the active `NumberField` before reading state, or to read `getState()` inside `onSave` after the blur has flushed. Do not add that change on this report alone.

**Regression test, if the fixing phase wants a guard.** In a focused Playwright browser (not an unfocused webview): type a door position, press Tab or click Width, assert the store position, click Save, assert the PUT body. Second case: type and click Save without a prior Tab, and assert the PUT contains the typed value. Do not use `browser_fill` or a value written straight onto the DOM. Those skip React `onChange` and are not this bug.

---

## Not assessed

These were in the exploratory summary or in the screenshots. They are not confirmed and are not defects by omission.

- Kitchen, wardrobe, and furniture placement.
- Wall-length edit, drawing export, large projects.
- Rename and duplicate. The project list is a read-only LamnaPlus sync. A workspace rename control was not searched.
- Undo. One Ctrl+Z in the exploratory pass was inconclusive.
- Window tool. Clicks missed the wall. `windows` stayed empty. Placement uses the same unrounded helper as doors.
- `THREE.WebGLProgram` warning X4122. The picture still drew. Not a defect.
- Materials, rendering quality, performance, memory.
- The dashed stroke outside the door in `after-door.jpg`.
- Client jobs on the account. They were not opened.

## Method limits

The live browser document was visible and not focused (`document.hasFocus() === false`). Clicks and `element.focus()` updated `activeElement` without `blur` or `focusout`. Conclusions about EXP-003 depend on that measurement plus a direct call of the React handler. They do not depend on the exploratory agent's narrative. A focused-window rerun is required only if someone wants to promote the residual Save-flush risk into a defect.
