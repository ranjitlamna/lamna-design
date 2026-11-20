export function normalizeMaterialName(name: string): string {
  return name.trim().toLowerCase();
}

/** Plus catalog is `laminate wood` (`mdf-18 MDF`). Design rows often store just `mdf-18`. */
export function resolveLpMaterial<T>(index: Map<string, T>, designName: string): T | undefined {
  const n = normalizeMaterialName(designName);
  if (!n) return undefined;
  const exact = index.get(n);
  if (exact) return exact;
  for (const [key, mat] of index) {
    if (
      key.startsWith(`${n} `) ||
      key.startsWith(`${n}/`) ||
      n.startsWith(`${key} `) ||
      n.startsWith(`${key}/`)
    ) {
      return mat;
    }
  }
  return undefined;
}
