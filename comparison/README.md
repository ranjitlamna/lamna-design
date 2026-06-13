# Lamna vs. Competitors — Comparison Reports

This folder tracks how the Lamna design app stacks up against industry-leading
interior-design / BIM / CAM tools. Reports are versioned so we can see progress
as we ship improvements.

## How to use this folder

- One file per **competitor + date** snapshot, e.g.
  `infurnia-2026-04-19.md`, `infurnia-2026-06-01.md`.
- Always create a **new dated file** when re-running the audit instead of
  overwriting the previous one — the diff between snapshots is what tells the
  story.
- Status legend used across reports:
  - `✅ shipped`
  - `🟡 partial / stubbed`
  - `❌ missing`
  - `➕ Lamna advantage`

## Update workflow

1. Re-scan the codebase (`web/`, `server/`, `packages/`).
2. Re-check the competitor's current public feature list.
3. Copy the most recent report, bump the date, and update statuses.
4. Move shipped items from "Critical gaps" into "Where Lamna matches/beats".
5. Update the **Phased plan** section with what's left.

## Index

| Date | Competitor | File |
|---|---|---|
| 2026-04-19 | Infurnia | [`infurnia-2026-04-19.md`](./infurnia-2026-04-19.md) |
| 2026-04-20 | Infurnia | [`infurnia-2026-04-20.md`](./infurnia-2026-04-20.md) |
| 2026-04-21 | Infurnia | [`infurnia-2026-04-21.md`](./infurnia-2026-04-21.md) |
| 2026-04-22 | Infurnia | [`infurnia-2026-04-22.md`](./infurnia-2026-04-22.md) |
| 2026-04-23 | Infurnia | [`infurnia-2026-04-23.md`](./infurnia-2026-04-23.md) |
| 2026-06-13 | SketchUp 2026 | [`sketchup-2026-vs-lamna-core-design.md`](./sketchup-2026-vs-lamna-core-design.md) (rev 7) |
