# Jaali PGMX OEM field kit (rev 15 P3.12)

Ship bundle for Indian OEM validation beyond CI golden tests.

## Contents

| Artifact | Path |
|----------|------|
| Sample PGMX | `docs/cnc-validation/samples/jaali-back-panel.pgmx.xml` |
| Golden fixture | `docs/cnc-validation/fixtures/jaali-back-panel.json` |
| Partner checklist | `docs/cnc-validation/VALIDATION_PARTNER.md` |
| Jaali authoring | `docs/jaali-pgmx-cnc.md` |

## Field validation steps

1. Export PGMX from Outputs hub for a design with jaali cutouts (`holesMm` inner contours).
2. Compare machine import against golden XML in `samples/`.
3. **Keep-out check (A6):** enable **Clamp keep-out** on Mfg Rules (`0.7L–1.0L`, `0–100 mm`). Re-export PGMX — `cncRotation` on `<Panel>` and `--- LAMNA-META ---` must match a 0/90/180/270 that leaves inner contours outside the clamp. A panel that cannot rotate clear must raise `factory.blocker`.
4. Run Homag/Biesse postprocessor smoke on shop floor.
5. Sign `VALIDATION_PARTNER.md` with machine serial + operator initials.

## OEM sign-off checklist (rev 16 P3.10)

| Step | Owner | Evidence |
|------|-------|----------|
| PGMX inner contours match golden | CAM operator | Screenshot + file hash |
| Nest tag matches cutlist panel ID | Shop lead | MRS row link |
| Machine cycle completes without manual CAM | OEM tech | Cycle time log |
| Partner PDF signed | OEM partner | `VALIDATION_PARTNER.md` scan |

Tier D → Tier B when partner sign-off PDF is attached to release notes.
