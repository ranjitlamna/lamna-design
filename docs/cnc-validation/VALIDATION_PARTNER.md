# Machine validation partner program

Phase 2.1 — certify that Lamna CNC postprocessor output imports cleanly on partner machines.

## Scope (first slice)

| Machine | Format | Fixture | Automated test |
|---------|--------|---------|----------------|
| Homag | MPR | `fixtures/homag-side-L.json` | `postprocessor.golden.test.ts` |
| Biesse | CIX | `fixtures/biesse-side-L.json` | `postprocessor.golden.test.ts` |
| SCM | PGMX | `fixtures/scm-side-L.json` | `postprocessor.golden.test.ts` |

## Partner sign-off checklist

Copy this block into each validation ticket:

```
Partner: ____________________
Machine model: ____________________
Controller / software version: ____________________
Fixture: homag-side-L (720×580×18 BWR side panel + bores/groove/sys32)
Import result: PASS / FAIL
Notes: ____________________
Screenshot / photo path: ____________________
Signed by: ____________________  Date: ____________________
```

## Human verification (Homag)

1. Run `npm -w packages/parametric test -- postprocessor.golden` — byte-stable emit must pass.
2. Import generated `p1-0001-side-L.mpr` into WoodWOP / Homag postprocessor.
3. Confirm panel L/B/D match fixture dimensions and vertical bores appear at X=32 and X=688.
4. Fill checklist above; attach to org's validation folder or CRM ticket.

## Adding a new machine fixture

1. Add `docs/cnc-validation/fixtures/<vendor>-<panel>.json` with `{ row, project, index, expectedSnippets[] }`.
2. Extend `postprocessor.golden.test.ts` with a `it()` block.
3. Store optional full golden file under `fixtures/expected/` if snippets are insufficient.
