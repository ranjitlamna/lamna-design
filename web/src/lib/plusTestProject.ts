/** Plus jobs minted by Design e2e / smoke — hide from the designer picker by default. */
export function isPlusTestProject(name: string | null | undefined): boolean {
  const n = (name ?? '').trim();
  if (!n) return false;
  return /^(e2e\s+live|smoke\s+(field|project)|smoke\s+project)\b/i.test(n);
}
