# Publishing `@lamna/parametric` (WS-D-28)

## Pre-flight (automated)

```bash
npm run publish:prep:parametric
```

Reports blockers without publishing. Fix all ✗ before `npm publish`.

## Manual checklist

1. **Dependency chain** — `@lamna/cutlist-engine` is pinned as semver in `dependencies` (`^0.1.0`). Publish `@lamna/cutlist-engine` from lamnaplus first. Local monorepo dev resolves via root `package.json` `overrides`:
   ```json
   "@lamna/cutlist-engine": "file:../lamnaplus/packages/cutlist-engine"
   ```
2. Bump `"version"` in `packages/parametric/package.json`.
3. `npm run build --workspace=@lamna/parametric`
4. `npm test --workspace=@lamna/parametric`
5. `npm publish --workspace=@lamna/parametric --access public`
6. Document public API in README (exports: cutlist, nesting, mfgRules, ifcExport, pricing).

Private monorepo consumers keep workspace/file links until publish.

## CI synthetic orbit / elevation proofs (related sales deck)

- `npm run capture:orbit-fps-deck` → `.tmp-shots/orbit-fps-deck.json`
- `npm run capture:elevation-deck` → `.tmp-shots/elevation-sales-deck-proof.json`
