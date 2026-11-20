/** Numeric LamnaPlus Project.id, or null when the string is a local cuid. */
export function parsePlusProjectId(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Design.lamnaPlusProjectId wins; else Project link; else numeric shadow projectId. */
export function resolveEffectiveLpProjectId(input: {
  designLpProjectId?: string | number | null;
  projectLpProjectId?: string | number | null;
  designProjectId?: string | number | null;
}): number | null {
  return (
    parsePlusProjectId(input.designLpProjectId) ??
    parsePlusProjectId(input.projectLpProjectId) ??
    parsePlusProjectId(input.designProjectId)
  );
}
