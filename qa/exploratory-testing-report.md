# Exploratory testing report — 2026-11-10

Independent pass as a working interior designer on the live Lamna Design app. No product code was changed. Client projects on the account were not opened.

| | |
|---|---|
| Build under test | `http://localhost:5176` (already running, logged-in designer). API via the app at `/api/v1`. |
| Account scope | **Smoke Project smkmppl3fok** only (LamnaPlus project id 24, client "Smoke Client"). The projects list also showed live jobs (GM Infinite, Keya Lake Terraces, ABC Paradise, and others). Those rows were not opened. |
| Design created | `QA junior living 2026-11-10` — `cmwawuawy000115d01hcqhm3g` |
| Browser | Cursor embedded browser. Layout viewport set to 1440×900 so the plan was usable. The embedded panel itself is shorter; screenshots of the full layout were taken with `Page.captureScreenshot`. |
| Inspector | `window.__lamnaQA` is not installed on port 5176. Results were checked from the screen and from `GET/PUT /api/v1/designs/:id` fired by the page (same session cookies). |

## What blocks a paid job

1. **EXP-2026-11-10-003 (High).** Typing a new door position and width updates Entity Info, Save returns success and bumps the revision, and the file on the server keeps the old door. Reload and 3D agree with the server, not with the numbers on screen. A designer cannot trust a saved opening schedule.
2. **EXP-2026-11-10-002 (High).** The door that *did* save is positioned at `108.92116182572613` mm. That number cannot go on a drawing or a factory sheet.
3. **EXP-2026-11-10-001 (Medium).** **Blank design** promises a 5 m × 4 m room. The file is a room named Kitchen, 4000 × 3000 × 2700 mm. Every new job starts the wrong size until someone notices.

Reports: `qa/bug-reports/`.

## Personas

| Persona | This session |
|---|---|
| Junior interior designer | Ran. Created a named design on the smoke project, read the room, placed a door, edited it, saved, opened 3D, reloaded. |
| Experienced residential designer | Not a separate project. The junior room is the same canvas they would use for a living room. Wall-length edit, second room, and furniture were not reached. |
| Modular kitchen specialist | Not run. No cabinet was placed. |
| Wardrobe designer | Not run. |
| Production / technical drawing designer | Partial. Plan dimensions matched the stored 4000 × 3000 walls. Door schedule number is the float above, and the typed correction did not save. DXF / DWG / IFC download was not clicked. |
| Large residential designer | Not run. Live client projects were left closed on purpose. |

## Workflows

### A. Project management

| Step | Result |
|---|---|
| Create a design | Pass. **+ New design** stays disabled until a project row is selected. Blank design + name `QA junior living 2026-11-10` opened the canvas. |
| Invalid name | Pass. A whitespace name shows **Design name is required.** and does not create a design. |
| Save | Pass for the click-placed door (revision advanced, `PUT` 200). Fail for typed Entity Info edits — EXP-2026-11-10-003. |
| Reopen | Pass for stored geometry. Reload of the design URL returned revision 6, one door, four walls, name `QA junior living 2026-11-10`. |
| Rename / duplicate | Not found in the project list or the design header. The project list is labelled read-only and "Synced from LamnaPlus". Design name is typed once in the create dialog and then shown as text. Not filed: the UI does not offer those actions on this surface. |
| Persistence of a click-placed door | Pass. The float position survived reload. |

### B. Room design

| Step | Result |
|---|---|
| New room dimensions | Fail against the dialog — EXP-2026-11-10-001. The plan labels match the stored walls (4000 mm, 3000 mm). |
| Edit wall length / height | Not run. |
| Door | Placed on the east wall. Position bug EXP-2026-11-10-002. |
| Window | Tool activated (HUD read WINDOW). Clicks that missed the wall stroke did not add a window. `windows` stayed `[]`. Not filed. |
| Corners, L-shapes, irregular rooms | Not run. |
| Dimension accuracy on the default rectangle | Pass. Labels 4000 and 3000 match wall endpoints in the saved JSON. |

### C. Furniture and modular design

Not run. No module was placed. Module count stayed 0.

### D. Modular kitchen

Not run.

### E. Wardrobes

Not run.

### F. 2D and 3D

The stored door (east wall, ~109 mm from the corner, 900 × 2100) appears as a brown leaf on that corner in 3D. Plan labels and 3D occupancy match the saved document. They do not match the 1500 mm / 1000 mm still showing in Entity Info (EXP-2026-11-10-003). No orbit/measurement mismatch was seen beyond that.

### G. Materials and rendering

Not run. No material was changed. 3D drew a grey room, a dark floor, and the door. WebGL context was not lost. One `THREE.WebGLProgram` double-precision warning (X4122) was logged; the picture stayed intact, so it is not a separate defect.

### H. Technical documentation

Plan dimensions agree with wall geometry. The door position that would be issued is the unrounded float (EXP-2026-11-10-002), and a corrected number does not survive Save (EXP-2026-11-10-003). Elevations, sections, and file export were not exercised.

### I. Reliability

| Step | Result |
|---|---|
| Repeated save | Three PUTs after edits, all HTTP 200, all with the original door. No freeze, no crash. |
| Reload | Design came back. Revision 6. |
| Undo | Ctrl+Z was sent once in 3D. Status line returned to the select tool. No second read of the door list was taken, so undo is not passed or failed. |
| Large model / memory | Not run. |
| Console | No `console.error` or unhandled rejection after the hook. The shader warning above is the only console record. |

## Evidence files

- `qa/bug-reports/_shots/cdp-full.png` — plan, 4000 × 3000.
- `qa/bug-reports/_shots/after-door.jpg` — door on the east wall.
- `qa/bug-reports/_shots/junior-3d.jpg` — 3D of the saved room and door.

## Not claimed

Missing kitchen, wardrobe, rename, and export buttons were not marked as bugs. They were either not reached or not offered on the surface that was open. The five charters from earlier the same day (`qa/reports/exploratory/2026-11-10-charters.md`) are a different run and are not reused as evidence here.
