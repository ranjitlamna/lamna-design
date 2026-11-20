# Drawings export — static vs LayOut live link (P1.9)

Lamna **Sheets** and **Publish drawing set** produce a **static snapshot** of the design at click time. Unlike SketchUp LayOut, sheets do **not** auto-update when the model changes.

## Workflow

1. Finish plan + modules in the design editor.
2. **Sheets → Generate sheet set** (or edit individual sheets).
3. **Outputs → Publish drawing set** — merged PDF (cover, index, plan, elevations, schedules).
4. After model edits, **regenerate** before client issue — stale PDFs are a common audit failure.

## LayOut gaps (honest)

| LayOut 2026 | Lamna |
|-------------|-------|
| Live-linked viewports | Static export — regenerate required |
| Trim/Extend/Fillet on sheet | Plan draft tools only; sheet symbols in edit mode |
| Scrapbook libraries | Built-in symbols + title block templates |

See `docs/benchmarks/layout-benchmark-2026-06.pdf` for modular shop-credible A3 sample.

Live-linked sign-off pack (Infurnia Auto Presentation counter) is [`BACKLOG.md`](BACKLOG.md) `BI-INF-C1`.

## Related

- `web/src/lib/publishDrawingSet.ts`
- `web/src/lib/pdfExport.ts`
- Sheets regenerate path: BACKLOG `BI-INF-C1`
