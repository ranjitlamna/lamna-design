/**
 * Per-panel grain helpers for the cutlist engine packer.
 * Mirrors frontend/src/features/cutlist/generate/grainExempt.ts.
 *
 * Grained material → all panels locked; no panel-type exemptions at nest time.
 */

export const DEFAULT_GRAIN_EXEMPT_KEYWORDS: readonly string[] = [
  'back',
  'back panel',
  'backing',
  'drawer bottom',
  'drawer base',
  'drawer bot',
];

function normalize(name: string): string {
  return String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isGrainExemptPanel(
  panelName: string,
  keywords: readonly string[] = DEFAULT_GRAIN_EXEMPT_KEYWORDS,
): boolean {
  const n = normalize(panelName);
  if (!n) return false;
  return keywords.some((k) => {
    const kn = normalize(k);
    if (!kn) return false;
    return n === kn || n.includes(` ${kn}`) || n.includes(`${kn} `) || n.startsWith(kn) || n.endsWith(kn);
  });
}

export function resolvePartGrainConstraint(
  materialHasGrain: boolean,
  _panelName?: string,
  _keywords: readonly string[] = DEFAULT_GRAIN_EXEMPT_KEYWORDS,
): boolean {
  return materialHasGrain;
}
