# Mobile native designer slice (T-B6 spike)

## Goal

Decide whether to invest in a **native mobile designer** (view + light edits) versus keeping **responsive web** + WebXR as the only first-class clients.

## Recommendation (2026-04-23)

1. **Default:** Ship **PWA / responsive web** for phone-sized review (read-only floor plan + 3D orbit already viable in-browser). Reuse auth, catalog, and render pipelines without app-store friction.
2. **Native slice (only if revenue warrants):** A minimal **Expo / React Native** shell that embeds the same **LamnaPlus auth** and opens a **read-only** design + `TourPlayer` + signature capture — **no** parametric wall/module editing in v1.
3. **Out of scope for v1 native:** CNC/MES actions, heavy Konva floor-plan editor, offline mesh editing.

## Technical sketch

- **Stack:** Expo SDK 52+, `react-native-webview` for phased reuse of web viewer, or `expo-gl` + thin Three bridge later.
- **APIs:** Existing `designApi` JWT flows; add a `GET /designs/:id/summary` lightweight payload if bundle size matters.
- **Parity checklist:** SSO, org scoping, share tokens, push notifications (already web-supported paths).

## Gate (align with roadmap C6 / VR gate style)

Green-light native shell when **two** of: (a) ≥3 enterprise pilots request mobile sign-off in the field, (b) app-store presence is a procurement hard requirement, (c) dedicated mobile budget is approved.

## Links

- Roadmap native VR decision: `comparison/lamna-master-roadmap.md` §C6.1 (parallel “when to go native” framing).
