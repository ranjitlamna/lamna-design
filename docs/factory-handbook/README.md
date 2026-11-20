# Lamna Plus Factory Handbook

Multilingual factory operations handbook — machine SOPs, safety, quality, onboarding, and printable forms.

## Outputs

Build generates PDFs under `dist/` (gitignored):

| File pattern | Description |
|--------------|-------------|
| `lamna-plus-factory-handbook-{en,hi,kn,or}.pdf` | Full handbook (~40 pages) |
| `laminate/{machine-id}-{lang}.pdf` | 1-page machine/area SOP for wall mounting |
| `forms/{form-id}-{lang}.pdf` | Daily production, QC, PM, authorization, safety, attendance |

Languages: **English**, **Hindi**, **Kannada**, **Odia**.

## Build

```bash
npm run playwright:install          # first time only
npm run build:factory-handbook
```

Requires Chromium via Playwright (`PLAYWRIGHT_BROWSERS_PATH=.playwright-browsers`).

## Replace machine photos

1. Drop factory photos into `assets/machines/` or `assets/areas/` using **the same filenames** as the current SVG placeholders (see table below).
2. Re-run `npm run build:factory-handbook`.

| Filename | Machine / area |
|----------|----------------|
| `cold-press-front.svg` | 100T cold press — front |
| `cold-press-control.svg` | Cold press — control panel |
| `altendorf-wa8-front.svg` | Altendorf WA 8 panel saw |
| `altendorf-wa8-guard.svg` | Panel saw — blade guard |
| `hebrock-f4-front.svg` | Hebrock F4 edge bander |
| `hebrock-f4-glue.svg` | Edge bander — glue pot |
| `multi-boring-front.svg` | 3-head multi boring |
| `multi-boring-heads.svg` | Multi boring — drill heads |
| `pin-router-front.svg` | Pin router |
| `cnc-router-front.svg` | CNC router |
| `cnc-router-spindle.svg` | CNC — spindle / vacuum |
| `assembly.svg` | Assembly bay overview |
| `minifix-01-parts.svg` … `minifix-05-carcass-sequence.svg` | 3-part minifix assembly SOP diagrams (regenerate with `node scripts/factory-handbook/generate-minifix-diagrams.mjs`) |
| `packing.svg` | Packing area |
| `dispatch.svg` | Dispatch area |
| `hardware-store.svg` | Hardware store |

JPG/PNG work too — update paths in `content/machines/*.yaml` if you change extensions.

## Edit content

- **YAML source of truth:** `content/` (machines, areas, shared, i18n).
- **Regenerate from seed:** `node scripts/factory-handbook/seed-content.mjs` overwrites YAML from `scripts/factory-handbook/seed-content.mjs`.
- **Branding logo:** `assets/branding/lamna-plus-logo.svg` (from LamnaPlus app).

## Review before print

Safety-critical Hindi/Kannada/Odia wording should be reviewed by a native-speaking supervisor before laminating and issuing to floor staff.

## Stock placeholders

Current images are branded SVG placeholders (`scripts/factory-handbook/generate-placeholders.mjs`). Replace with real photos when available.

## Attribution

Noto Sans font files (Latin, Devanagari, Kannada, Oriya) — [SIL Open Font License](https://scripts.sil.org/OFL).
