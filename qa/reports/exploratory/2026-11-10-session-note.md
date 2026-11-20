# Exploratory session note — 2026-11-10

**Charters attempted:** all five under `qa/charters/` (curved-walls-openings, kitchen-l-cutlist, collab-reload, material-heavy-room, undo-stress).

**Environment:** local Vite `:5176` with `VITE_QA_INSPECTOR=1`, API `:3000`, LamnaPlus `:5000`.

**Outcome:** the dedicated browser exploratory agent hit a model usage limit before finishing UI runs. No per-charter finding files were written by that agent.

**Deterministic coverage that already replaces exploratory for Critical risks** (confirmed defects → regression specs, Phase 4 triage exit):

| Risk | Spec path | Status |
|------|-----------|--------|
| R-01…R-14 | `server/test/risks/*.test.ts` | `it.fails` where product is wrong |
| R-04, R-05, R-10, R-17…R-19 | `tests/3d-engine/r*.test.ts` | `it.fails` where product is wrong |
| R-06, R-09, R-10, R-20, R-03 | `tests/e2e/risks/*`, `tests/e2e/live/*` | `test.fail` where product is wrong |

**Next:** re-run charters with `node scripts/run-exploratory-charter.mjs <name>` + Cursor browser (BACKLOG `QA-EXP-RUN`).
