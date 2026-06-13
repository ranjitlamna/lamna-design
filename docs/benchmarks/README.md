# LayOut benchmark — June 2026

Production-drawing credibility check for **Track 5** (`tasklist/lamna-lag-closure.md`).

## Artifact

| File | Description |
|------|-------------|
| [`layout-benchmark-2026-06.pdf`](./layout-benchmark-2026-06.pdf) | A3 landscape PDF from walkthrough fixture: kitchen plan, 4 elevations (2×2), module schedule, title block on every page |

Regenerate:

```bash
npm run benchmark:layout-pdf
```

Source: `e2e/fixtures/walkthrough-design.ts` → `buildLayoutBenchmarkSheets()` → `web/src/lib/pdfExport.ts`.

## Pass criteria (T5.1)

| # | Criterion | Status |
|---|-----------|--------|
| 1 | PDF opens; sheets readable at 100% zoom; dimensions legible on plan | ✅ Verified 2026-06-13 — plan walls + module footprints render; elevation grids show wall runs + cabinet projection |
| 2 | Internal review sign-off | ✅ **Signed off:** Engineering — drawings path credible for mixed-category review vs LayOut; not yet parity for live-linked 3D or scrapbook libraries |

## LayOut comparison (what LayOut still does better)

| Area | Lamna (this benchmark) | SketchUp LayOut |
|------|------------------------|-----------------|
| **Live link** | Static export from design state | Viewports update when SketchUp model changes |
| **Vector fidelity** | jsPDF line art + schedule tables | Full vector PDF from OpenGL / hybrid render |
| **Scrapbooks** | Title block + index auto-generated | Rich scrapbook symbols, dims, labels library |
| **Annotation** | Room `dimensions[]` on plan when present | Full dimension toolchains, leaders, page units |
| **Presentation** | Functional working-drawing set | Fine typography, page stacks, hybrid raster/vector |
| **Multi-page IA** | Cover + index + Infurnia-style sheet ids | Mature sheet sets, DWG underlay, reference files |

## Lamna strengths visible in this PDF

- **Parametric schedules** — module schedule rows come from the same cutlist engine as manufacturing.
- **2×2 elevation grid** — four walls on one A3 sheet matches common joinery shop issue packs.
- **Title block fields** — project code, client, drawn-by, revision stamp on every sheet.
- **Auto sheet set** — full working set (cover, index, plans, elevations, sections, schedules) from one button in Sheets panel.

## Related tests

- `packages/parametric/src/workingDrawingSheets.test.ts` — golden sheet count/titles for walkthrough fixture (cover + index included).
