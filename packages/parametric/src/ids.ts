/**
 * Tiny id factory used by `rowFill` and friends so the parametric package
 * stays free of `crypto`/`uuid` runtime dependencies. Callers in the web app
 * pass their own factory (`web/src/lib/ids.ts`) to keep ids consistent.
 */
let counter = 0;
export function newId(prefix = 'id'): string {
  counter = (counter + 1) % 1_000_000;
  const t = Date.now().toString(36);
  return `${prefix}-${t}-${counter.toString(36)}`;
}
