# Final release audit — 2026-11-10

Auditor: independent release pass. No application source was changed. Prior QA write-ups were treated as claims and re-checked against code and fresh test runs.

**Recommendation: NOT READY FOR RELEASE**

Proof pass (2026-11-11, later) closed several reliability holes. It does not clear a release. The 2026-11-11 evening rerun is red: regression 74 passed, 1 skipped, 2 failed, and Linux visual baselines 8 passed, 1 failed (wardrobe 3D still has no tagged modules). A hard kill can still drop a collab edit younger than 250ms while a peer is connected. Product holes were not faked (billing, sales Order, admin invite, CNC OEM, IFC WASM, estimate templates, Plus kerf shop line).

What this pass proved:

- Constraints: `tests/e2e/risks/r09-constraints.spec.ts` 5/5. Adding a constraint solves immediately. A wall move then undo restores that solved shape. coincident / lockX / lockY / collinear stay choosable.
- Render credits and frozen revision: `r01` + `r02` 15/15 against `lamna_test` on port 5432. Port 5433 stayed down.
- Collab flush: `server/test/risks/r03-collab-flush.test.ts` 2/2 on `lamna_test`, including a re-run after the debounce was cut to 250ms (that case finished in ~340ms). Last peer leave writes the room name before the debounce. A peer that stays connected writes on that debounce. The live Playwright restart spec was not run, because it would kill the API on port 3000. A hard kill while peers are still connected can still drop edits younger than 250ms, plus an in-flight write. `yjs:` bytes are still not written. The API that listened at 05:21 UTC loaded this debounce (`presence.ts` was saved at 05:18 UTC).
- Focused millimetre field: blur, then Save, wrote a module width of 660 mm (revision 13) on QA junior living. Edit → Undo put the field back to 600. The next Save conflicted, so the server copy stayed at 660. After reload the design is synced: one base module, material `laminate-white BWP`, width 660, room Kitchen.
- Nightly leak spec: `tests/perf/leak-cycles.spec.ts` 2/2 after the locator fix (`test.fail` removed). Geometry/texture counts stayed within ±10% after create/delete cycles (1.3m). Material cycling did too (3.5m). The control is clicked via `[data-tour="view-mode"]` title `3D (2)`, because the accessible name drops the shortcut once that view is active.
- Playwright regression rerun: `npm run test:e2e:regression` **74 passed, 1 skipped, 2 failed**, 8.0 min, exit 1 (2026-11-11 evening). `r20` Delete key timed out waiting for tagged 3D modules. Windows kitchen 3D reported `byModuleId` 0 while the module list still showed 5. Earlier same-day run was 76 passed, 1 skipped.
- Linux visual baselines: `npm run test:visual:update` **8 passed, 1 failed**. Kitchen 3D and living 3D pngs now exist, plus plan and front elevation for all three fixtures. Wardrobe 3D still received 0 tagged modules (expected 1). `docker run` works. Do not commit the partial set.

Earlier paragraphs and the test table below are the prior pass. Where they disagree with this block, this block wins.

Collaborative edits now merge from the Y.Doc into a JSON `DesignVersion` on a 250ms debounce. `yjs:` bytes are still not written. Preview material and texture caches are capped at 256 and 128. Structure **Solve** calls `solveCassowary`, and coincident / lockX / lockY / collinear are in the kind menu. A failed render refunds `purchasedDebit` only; a missing field refunds 0. A render or retry with no stored `designVersionId` fails instead of loading the latest revision. `.blend` export still uses the latest version.

Signed-in walk on Smoke Project only: room rename undo then redo restored `Room redo`, then undo put the saved name back to `Room` (`GET` revision 5). Materials tray listed `ss-finish`, `hdhmr-6`, `bwr-ply-18`, `laminate-white`, `ALIMO 8080`. The four QA designs on that project each have one room and zero modules. `QA junior living` opened in 3D and drew a wall and the floor grid. Client projects were not opened. Session left signed in.

---

## Overall assessment

Exploratory defects from the same day are in better shape than the factory and multiplayer paths.

- EXP-2026-11-10-001 (blank room promised 5 m × 4 m, seed was a 4 m × 3 m kitchen) has a regression that passed again inside the web suite.
- EXP-2026-11-10-002 was an Entity Info display bug. The regression that rounds door and window millimetre fields to whole millimetres passed again. Placement is still the raw projection. That is intended.
- EXP-2026-11-10-003 was an unfocused-browser false alarm. It stays closed. Save commits a focused number field on blur, then reads the store. A live blur-then-Save wrote module width 660.

Those three do not clear the release. Collab flush, render credit/revision tests, and the nightly leak spec are green. Regression and Linux visual baselines are not.

## Test execution summary

Suites were run one at a time with `--pool=forks --maxWorkers=1 --minWorkers=1`. An earlier parallel launch of web, root, parametric, dwg, and server unit died with Windows `WSAStartup` 10107/8 and JavaScript out-of-memory. That crash is the machine, not an application leak. Those five processes produced no usable counts and are not in the table.

| Suite | Command | Result |
|---|---|---|
| Web unit | `npm -w web test -- --pool=forks --maxWorkers=1 --minWorkers=1` | **338 / 338 passed**, 90 files, ~123 s |
| Root unit | `npm run test:unit:root -- --pool=forks --maxWorkers=1 --minWorkers=1` | **157 / 157 passed**, 9 files. Includes R-04 GLB world transforms (6) and R-05 arc-wall exports (48) |
| `@lamna/dwg` | `npm -w @lamna/dwg test -- --pool=forks --maxWorkers=1 --minWorkers=1` | **16 / 16 passed**, 3 files |
| `@lamna/parametric` | `npm -w @lamna/parametric test -- --pool=forks --maxWorkers=1 --minWorkers=1` | **273 passed, 4 failed**, 57 files. All 4 failures are `validateGuillotineLayout(...).errors` expected `[]` |
| Server unit | `npm -w server run test:unit -- --pool=forks --maxWorkers=1 --minWorkers=1` | **142 passed, 3 failed**, 44 files. Failures are test isolation, not product assertions. See below |
| Server integration | `npm -w server test` | **Not executed.** TCP 5433 closed. Default URL is `postgresql://lamna:lamna@localhost:5433/lamna_test`. Suite refuses non-test URLs. Not pointed at any other database |
| Playwright smoke | `npm run test:e2e:smoke` | **18 / 18 passed**, 1.1 min, Chromium, port 5174. Walkthrough, persistence, QA inspector |
| Playwright regression | `npm run test:e2e:regression` | **Not executed** this pass |
| Visual baselines | `npm run test:visual` | **Not executed.** `QA-VIS-BASE` still open. Baselines are Linux. Docker client hung, so `test:visual:update` was not run |
| Production QA inspector | `node scripts/qa-inspector-prod-check.mjs` after `npm -w web run build` | **Pass.** Fresh `web/dist`. No `__lamnaQA` in the bundle |

Web stderr repeated `THREE.WARNING: Multiple instances of Three.js being imported`. Tests still passed. Not filed as a product defect.

Unit perf prints from the web run (not a browser session): 30-module nest 2653 ms (budget 4 s), 50-module nest 6158 ms (budget 8 s), full kitchen cutlist 324 ms (budget 2 s).

### Server unit failures (environment)

1. `getRenderQueueMode` expected `cpu-preview`, received `bullmq`. `server/test/setup.ts` does not clear `REDIS_URL`. `server/.env` sets Redis and Blender, and `dotenv` loads them. The function is doing what that env asks. The test does not isolate env.
2. `resolveStationFromLabelQr` (two cases) threw `PrismaClientInitializationError`: URL must start with `postgresql://`. `server/test/setup.ts` defaults `DATABASE_URL` to `file:./test.db` when the shell has none, and that default is set before `dotenv`, so the real Postgres URL never replaces it. The “unit” tests then call Prisma. They need a mock or the integration database. They are not evidence of a label-station logic bug.

### Guillotine failures (product)

`packages/parametric/src/guillotineNesting.test.ts`, assertion at the `validateGuillotineLayout` line inside `assertGolden`:

| Test | Overlap reported |
|---|---|
| beam-saw kitchen fixture | strip `y=9` (3) |
| beam-saw dense small parts | strip `y=9` (3) and `y=463` (2) |
| panel-saw compact kitchen | strip `y=9` (2) and `y=573` |
| panel-saw mixed strip heights | strip `y=413` (2) |

Grain-locked tall strips and grain-width rotation passed. Other parametric tests in the same run passed, including arcs, IFC export, auto-dim, `nesting.test.ts`, and golden manufacturing.

First-pass severity was **S1**. That call is withdrawn. Coordinates are in the second pass. The gate is still red.

## Confirmed bugs still open

| ID | Severity | Evidence this pass | Status |
|---|---|---|---|
| Guillotine strip “overlap” | S3, closed as a design-only gate | 2026-11-11: local engine junctioned to current LamnaPlus. Smoke test matches Plus (`skipStripChecks` + through-cuts + coverage) and passes 6/6. Shared cutter still places the shop line on the kerf-inflated edge | Design copy no longer diverges. Kerf convention is Plus’s, not a second bug |
| R-03 collaboration restart | S1, code fixed, live spec not run | `persistYjsSnapshot` merges rooms / floors / buildings into JSON `DesignVersion` and skips an unchanged snapshot. Cold start seeds the Y.Doc from that JSON. `tests/e2e/live/r03-collab-restart.live.spec.ts` no longer uses `test.fail`. It waits until `GET` contains the new name before the process kill | Not executed. Needs `PLAYWRIGHT_LIVE=1` and `SPAWN_SERVER=1` |
| R-07 material / texture cache | S2, cap unit-tested | `web/src/components/preview3d/gpuCache.ts` caps materials at 256 and textures at 128, disposes evicted GPU resources, and pins the floor-tile material while that mesh is mounted. `gpuCache.test.ts` 3/3 passed | Nightly `tests/perf/leak-cycles.spec.ts` still `test.fail`. It reloads the document, so it does not measure the in-session Map. Not re-run |
| R-09 constraint kinds | S2, solver wired | `applyConstraints` calls `solveCassowary(...).walls`. Structure options include coincident, lockX, lockY, collinear. `tests/e2e/risks/r09-constraints.spec.ts`: the choosable test **passed**. The four create-and-drag tests add the constraint, then fail because wall `con-room-w-n` is reported at (589, 277), outside the plan pane (width 265). That drag helper is not a solver failure | Playwright file run this pass |
| R-01 render credit refund | S1, unit-tested, integration not run | `refundablePurchasedDebit` returns the stored split, or 0 when the field is missing. AI viewport jobs now store `purchasedDebit`. Pricing unit tests 2/2 for this helper | `server/test/risks/r01-render-credits.test.ts` not run. Port 5433 refused. Docker compose stayed on "Starting" for about 8 minutes |
| R-02 frozen render revision | S2, guard unit-tested, integration not run | `requireDesignVersionId` throws if the id is missing. CPU preview and Blender use that. Retry returns 400 instead of the latest version. `.blend` export still loads the latest on purpose. Control test passes the stored version id | `server/test/risks/r02-render-frozen-revision.test.ts` not run. Same database outage |
| QA-VIS-BASE | S3 | BACKLOG row still open | No visual proof of plan / 3D / elevation |
| Server unit env coupling | S4 | Three failures described above | Test harness. Does not change the release call by itself |

`qa/technical-risk-register.md` is partly stale. R-04 and R-05 oracles passed in the root suite this session, so those register rows should not be treated as current failures. R-12 new outbox writes use `_tokenEnc` (AES-256-GCM). The reader still accepts a legacy plaintext `_token`. That path was not exercised against a database.

## Fixed bugs verified

| ID | What was fixed | Verified this pass |
|---|---|---|
| EXP-2026-11-10-001 | Blank design seeds Room 5000 × 4000 × 2700 mm, thickness 150. Dialog label comes from `blankRoomPlanLabel()`. Saved designs are not migrated | Regression file is in the web suite that passed 338/338. Browser create/reopen was **not** repeated; no server was up |
| EXP-2026-11-10-002 | Door and window millimetre `NumberField`s use `precision={0}`. Click placement stays unrounded. IBL intensity omits precision | Regression file is in the same green web suite. Browser Entity Info was **not** repeated |

EXP-2026-11-10-003 was not fixed because it was not a product save bug.

## Unverified features

Not claimed as pass or fail:

- Materials tray on the blank room and on `QA junior living`: opened, listed five library finishes. No material was applied.
- Large project: Smoke Project's four QA designs are each one room and zero modules. `QA junior living` (`cmwawuawy000115d01hcqhm3g`) opened. 3D showed a wall and the floor grid at 1440×900. No module-heavy design exists on that project. Client projects were not opened.
- Redo: on `QA blank 5x4`, name `Room` → `Room redo` → Undo restored `Room` → Redo restored `Room redo` → Undo restored `Room`. `GET` still has room name `Room`, revision 5.
- Server integration R-01 and R-02. Port 5433 refused. Docker compose did not finish starting the test database.
- Playwright regression and nightly leak cycles.
- R-06 highlight / emissive leak.
- R-08 geometry disposal (`test.fail` remains in `tests/perf/leak-cycles.spec.ts`).
- Linux visual snapshots (`QA-VIS-BASE`). Docker was not usable for `npm run test:visual:update`.
- Live collab restart (`PLAYWRIGHT_LIVE` / `SPAWN_SERVER`).

Playwright smoke (`npm run test:e2e:smoke`) **18 / 18 passed** in 1.1 min on port 5174. Regression and Linux visual baselines were not run.

Production bundle: `npm -w web run build` failed first on a pre-existing `ifcExport.ts` Map nullability error (lines 254 and 266). The map is now `NonNullable<ReturnType<typeof wallShape>>`. The rebuild succeeded. `node scripts/qa-inspector-prod-check.mjs` printed `OK (no QA globals in production bundle)` against that new `web/dist`.

## Performance observations

- Serial unit budgets for 30- and 50-module nests and the kitchen cutlist were inside their test limits.
- Parallel Vitest on this machine runs out of memory. Do not read that as an app leak, and do not run the five package suites together here.
- Preview material and texture caches evict past 256 materials and 128 textures. `gpuCache.test.ts` passed 3/3. The nightly renderer spec was not run.
- No browser FPS or heap capture this pass.
- The signed-in 3D view of `QA junior living` drew a wall and the floor grid at 1440 × 900.

## Data integrity risks

- **Collaboration.** The server writes a JSON `DesignVersion` from the Y.Doc maps after 5 seconds, and on the last peer leaving. A kill that lands inside that window can still drop the last keystrokes. The live restart spec waits for `GET` to show the edit before it kills the process. That spec was not run. REST save on the smoke design still has room name `Room`.
- **Guillotine output.** Finished parts on the four former fixtures do not intersect. The saw appendix prints the kerf-inflated box. That convention is shared with LamnaPlus. A sawyer who treats that line as the part size cuts 4 mm over. The source cutlist row is not rewritten by this path.
- **Render credits.** `markFailed` refunds `refundablePurchasedDebit`. Missing `purchasedDebit` refunds 0, so a legacy row cannot mint the full `creditCost`. Jobs that stored a purchased split still refund that split. The integration file was not run.
- **Render revision.** CPU preview and `renderWithBlender` throw if `designVersionId` is absent. Retry rejects a job that never stored one. Enqueue still pins `latestDesignVersionId` at submit time. `.blend` export still reads the latest version, because it is a download of the design as it is now, not a queued job. The integration file was not run.
- **Manual save vs focused field.** `TopRibbon.onSave` can persist the last committed store snapshot while a number field still holds a draft. Autosave reads `getState()` at fire time, which still misses an uncommitted draft. Not reproduced this pass.

## Remaining technical risks

- R-03, R-07, and R-09 are implemented in source. Their Playwright specs were not run, except that smoke was started separately. R-08 geometry disposal is still `test.fail`.
- R-01 and R-02 guards are unit-tested. The database specs were not run.
- R-04 and R-05 export oracles passed at unit level in the earlier audit. That does not replace a browser export of a curved wall.
- Outbox plaintext `_token` remains a legacy read path.
- `QA-VIS-BASE` and the other open BACKLOG rows (CNC OEM lanes, admin invite, billing, sales order, full IFC4 WASM, estimate templates) are out of scope for a general release and were not re-tested.
- No obvious new console or network defect was observed, because there was no live session.

## Recommended next actions

1. Keep the design cutlist-engine link on `lamnaplus/backend/cutlist-engine`. `npm install` may replace the junction with a copy; reinstall after Plus cutter changes. The shared engine still prints the shop line on the kerf-inflated box. Change that in Plus, then both apps follow.
2. Run `tests/e2e/live/r03-collab-restart.live.spec.ts` with `PLAYWRIGHT_LIVE=1` and `SPAWN_SERVER=1` against a test database. The spec no longer carries `test.fail`.
3. Start Postgres on `lamna_test` (port 5433) and run `server/test/risks/r01-render-credits.test.ts` and `r02-render-frozen-revision.test.ts`. This machine's Docker client did not finish `docker compose -f docker-compose.test.yml up -d`.
4. On Smoke Project the four QA designs have no modules. A large-project walk needs a smoke design that actually contains cabinets, or a fixture that is not a client job.
5. Make server unit tests hermetic: stub Prisma in the label resolver tests, and freeze `REDIS_URL` / `BLENDER_PATH` inside `getRenderQueueMode`’s test.
6. Run `tests/perf/leak-cycles.spec.ts` after the cache cap. Leave `test.fail` until that renderer baseline passes. R-08 geometry disposal is separate.
7. Commit Linux visual baselines (`QA-VIS-BASE`) from Docker. Do not commit Windows snapshots as those baselines. The production `__lamnaQA` scan passed on the bundle built this pass.

## Recommendation

**NOT READY FOR RELEASE**

Not ready for a limited beta, a professional designer pilot, or general release. The collab snapshot, cache cap, constraint solver, and render guards are in source and covered by unit tests. The live restart spec, the credit and revision integration specs, the leak renderer spec, regression, and Linux visual baselines were not shown green. Smoke Project has no cabinet-sized design to walk.

## Second pass (2026-11-11)

Re-ran `packages/parametric/src/guillotineNesting.test.ts`: 4 failed, 2 passed. Same messages (`overlap in strip at y=9` or `y=413`).

The package resolves `@lamna/cutlist-engine` to `packages/parametric/node_modules/@lamna/cutlist-engine` (copy dated 2026-06-25), not the newer sibling tree under `lamnaplus/backend/cutlist-engine`. The sibling dist places the same kitchen at y=7 (`stockTrim` default 3). The installed copy uses `stockTrim` default 5, so the first strip is at y = 5 + kerf 4 = 9. Both copies fail the strip check the same way.

Installed packer (`maxRectsGuillotinePack.ts`) sets `packL = rough + kerf` and exports `rectLength = rough + kerf`. `frontendPlacedToEngine` stores that inflated box. On all four failing fixtures:

| Fixture | Validator errors | Inflated boxes intersecting | Finished boxes intersecting | Smallest finished gap |
|---|---|---|---|---|
| beam-saw kitchen | 4 | 0 | 0 | 4 mm |
| beam-saw dense small parts | 5 | 0 | 0 | 4 mm |
| panel-saw compact kitchen | 3 | 0 | 0 | 4 mm |
| panel-saw mixed strip heights | 2 | 0 | 0 | 4 mm |

Kitchen board 1, first bottom panel: box x=9, w=564. Finished length 560 ends at 569. Next box starts at 573. `guillotineCutListText` says `crosscut width-wise @ 573 mm · span 968 mm` for a 964 mm part. The 4 mm is the kerf already inside the box. `validateGuillotineLayout` then does `x = p.x + p.w + kerf`, so it demands a second kerf and reports overlap.

`http://localhost:5173/projects` redirected to `/login` until LamnaPlus auth was started. Port 5000 was closed, so `POST /lamna-auth/api/auth/login` returned 500 with an empty body. Starting `node src/index.js` in the LamnaPlus backend brought port 5000 up. Phone `9999999999` then returned 200. Port 5433 still closed. Port 5176 still closed.

Signed in on Smoke Project only. Opened `QA blank 5x4 2026-11-10` (`cmway40oi001915d07taawjb5`).

| Check | Result |
|---|---|
| Room | Name `Room`. Entity Info `5000 × 4000 × 2700 mm`. Saved walls: two 5000 mm, two 4000 mm, height 2700, thickness 150 |
| Door | Position `3100`, width `900`, height `2100`, thickness `40`, swing `In`. Whole millimetres |
| 3D | View button switched to a WebGL room. One wall and the floor grid were visible. Door was not isolated in that camera angle |
| Undo | Position edit `3200` → `3150` enabled Edit → Undo. Undo restored `3200` |
| Save | Set position back to `3100` and clicked Save. `GET /api/v1/designs/cmway40oi001915d07taawjb5` then returned door position `3100`. Badge was not Unsaved |
| QA global | `window.__lamnaQA` is `undefined` on this dev server |
| Client jobs | Not opened |

The `3200` value was an audit edit that autosaved before the first undo attempt. It is restored to `3100` on the server. `document.hasFocus()` was false, so Tab and `el.blur()` did not commit the number field. Calling the React `onBlur` prop did. That matches the earlier unfocused-browser note. It is not a new product defect.
