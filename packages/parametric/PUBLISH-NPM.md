# Publishing `@lamna/parametric` (WS-D-28)

1. `packages/parametric/package.json` → `"name": "@lamna/parametric"` and bump `version`.
2. `npm run build --workspace=@lamna/parametric`
3. `npm publish --workspace=@lamna/parametric --access public`
4. Document public API surface in README (exports: cutlist, nesting, mfgRules, ifcExport, pricing).

Private monorepo consumers keep using `"@lamna/parametric": "0.1.0"` file/workspace links until publish.
