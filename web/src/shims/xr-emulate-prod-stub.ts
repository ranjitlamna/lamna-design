/**
 * Production replacement for `@pmndrs/xr/dist/emulate.js`.
 * The real module pulls IWER + multi‑MiB @iwer/sem preset JSON; we never ship
 * that in `vite build` — desktop XR emulation stays dev-only (`npm run dev`).
 * Real headsets still use native WebXR (`emulate: false` in `Preview3D.tsx`).
 */
export function emulate(): null {
  return null;
}
