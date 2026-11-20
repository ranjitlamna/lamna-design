# Lamna Design bug severity guidelines

Status: proposed, for review.

Severity describes impact. Priority describes when to fix. They are set separately.

## Severity levels

### S1 Critical

The defect can cause irreversible loss, wrong physical output, financial error, or a security breach.

Examples:

- Saved design data lost or corrupted.
- Acknowledged collaborative edits disappear.
- Cutlist, CNC or working-drawing dimensions wrong for a manufacturable part.
- Exported DXF or IFC geometry materially wrong for straight or curved walls.
- Render credits created, lost or double-charged.
- Cross-tenant data access, leaked credentials or tokens.
- Application unusable for all users (cannot open designs, cannot save).

### S2 Major

A core workflow is broken or produces misleading results, but a workaround exists or the output is not yet physical.

Examples:

- Selecting one cabinet highlights unrelated cabinets.
- GLB export misplaces or drops modules.
- Undo requires several steps for one gesture or leaves invalid state.
- Constraint shown in the UI is not enforced.
- Queued render shows a different revision from the one submitted.
- Factory release leaves orphaned remote records that need manual cleanup.
- Memory leak that degrades a normal working session within an hour.

### S3 Moderate

Feature works incorrectly in a limited case or a secondary workflow is impaired.

Examples:

- Section view wrong for a rare wall configuration.
- Panel layout resets after reload.
- Thumbnail missing for some catalog items.
- Non-blocking console errors during normal use.
- Performance below target only on very large designs.

### S4 Minor

Cosmetic or low-impact issue with no effect on data or output.

Examples:

- Misaligned icon or label.
- Spelling error.
- Tooltip missing.
- Slight visual difference with no change in geometry.

## Manufacturing and data rule

Any defect that can change a dimension, quantity, material assignment or machining operation sent to a factory is at least S2. If the wrong output can reach a machine or a client without a visible warning, it is S1.

## Priority levels

- P0: fix immediately; stop release; hotfix if already released.
- P1: fix in the current sprint; must be fixed before next release.
- P2: schedule within the next two sprints.
- P3: backlog; fix when convenient.

Default mapping, adjustable by product owner:

- S1 is P0.
- S2 is P1.
- S3 is P2.
- S4 is P3.

Raise priority when many users are affected, a key customer is blocked, or a demo or release depends on it. Lower priority only with a written reason.

## Triage targets

- S1: acknowledged within 2 hours, owner assigned same day, fix or mitigation within 24 hours.
- S2: triaged within 1 working day, fix within the current sprint.
- S3: triaged within 3 working days.
- S4: triaged weekly.

## Release rules

- No open S1 at release.
- S2 allowed only with documented workaround and product sign-off.
- S3 and S4 do not block release.

## Bug report template

```markdown
## Title
<short, specific: area + symptom>

## Severity / Priority
S? / P?

## Area
<plan | 3D | elevation | section | catalog | materials | save/load | collaboration | export | cutlist | CNC | render | server | other>

## Environment
Commit, browser and version, OS, mocked or live API, fixture name.

## Steps to reproduce
1.
2.
3.

## Expected result

## Actual result

## Evidence
- Screenshot or video
- Playwright trace link
- Inspector snapshot (window.__lamnaQA output, if available)
- Console and network excerpt from monitor fixture
- Exported file sample (DXF, IFC, GLB, CSV), if relevant

## Related risk
R-xx from qa/technical-risk-register.md, if applicable.

## Regression test
Spec path that reproduces this bug (required before closing).
```

## Examples from the risk register

- R-01 render-credit refund mismatch: S1, P0.
- R-02 render not frozen to revision: S2, P1.
- R-03 collaboration edits lost on restart: S1, P0.
- R-04 GLB transforms and floors: S2, P1.
- R-05 arc walls exported as chords: S1, P0 when used for fabrication drawings; otherwise S2.
- R-06 shared material highlight: S2, P1.
- R-07 and R-08 GPU memory growth: S2 if a normal session degrades; otherwise S3.
- R-09 unenforced constraints: S2, P1.
- R-12 plaintext tokens in outbox: S1, P0.
- R-13 outbox duplicate processing: S2, P1.
- R-14 stuck render jobs: S2, P1.
- R-15 server unit tests outside CI: process issue, treated as P0 for QA infrastructure.
- R-17 IFC first-room slab: S2, P2 unless a BIM customer depends on it.
- R-20 compound undo: S2, P1.

## Rules for AI-found bugs

- An AI exploratory finding is "suspected" until a human reproduces it.
- The agent proposes severity; a human confirms it.
- Every confirmed AI finding must have a deterministic regression spec before the bug is closed.
