# Lamna vs. Competitors — Comparison Reports

**Live planning is not here.** Open work: [`docs/BACKLOG.md`](../docs/BACKLOG.md). What ships: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md). Session log: [`docs/TRACKER.md`](../docs/TRACKER.md).

This folder is **dated evidence** — how Lamna stacked up against industry tools on a given day. Reports are versioned so we can see progress as we ship.

## How to use this folder

- One file per **competitor + date** snapshot, e.g. `infurnia-2026-09-13.md`.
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
5. If a gap is still real, add a row in [`docs/BACKLOG.md`](../docs/BACKLOG.md). Do not add a tracker in this folder.

## Index

| Date | Competitor | File |
|---|---|---|
| 2026-04-20 | Infurnia (capability scrape) | [`infurnia-capabilities-reference.md`](./infurnia-capabilities-reference.md) |
| 2026-04-25 | Infurnia (audit) | [`lamna-infurnia-capability-audit-2026-04-25.md`](./lamna-infurnia-capability-audit-2026-04-25.md) |
| 2026-04 | Infurnia (video / workflow notes) | [`infurnia-video-inventory.md`](./infurnia-video-inventory.md) · [`infurnia-workflow-map.md`](./infurnia-workflow-map.md) |
| 2026-06-13 | SketchUp 2026 | [`sketchup-2026-vs-lamna-core-design.md`](./sketchup-2026-vs-lamna-core-design.md) (rev 7) |
| 2026-09-13 | Infurnia (delta) | [`infurnia-2026-09-13.md`](./infurnia-2026-09-13.md) · §3 Lamna column is stale |
| 2026-10-26 | Infurnia (public recount) | [`infurnia-2026-10-26.md`](./infurnia-2026-10-26.md) · live tickets in [`docs/BACKLOG.md`](../docs/BACKLOG.md) |
| 2026-09-15 | Architecture (PhD-style) | [`architecture-phd-assessment-2026-09.md`](./architecture-phd-assessment-2026-09.md) **Rev 3** (Rev 2 kept in-file) |
