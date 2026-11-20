/** LamnaPlus link state for Outputs hub copy (rev 10 P0). */

export type PlusLinkState = 'linked' | 'unlinked' | 'loading' | 'unknown';

export interface PlusOfflineCapabilities {
  boq: 'preview' | 'live';
  labels: 'included' | 'skipped';
  nest: 'optimizer' | 'local-fallback';
}

export function resolvePlusLinkState(input: {
  designId: string | null | undefined;
  isLoading: boolean;
  lamnaPlusProjectId: number | null | undefined;
}): PlusLinkState {
  if (!input.designId) return 'unknown';
  if (input.isLoading) return 'loading';
  return input.lamnaPlusProjectId != null && input.lamnaPlusProjectId > 0 ? 'linked' : 'unlinked';
}

export function plusOfflineCapabilities(state: PlusLinkState): PlusOfflineCapabilities {
  if (state === 'linked') {
    return { boq: 'live', labels: 'included', nest: 'optimizer' };
  }
  return { boq: 'preview', labels: 'skipped', nest: 'local-fallback' };
}

export function plusOfflineBannerLines(caps: PlusOfflineCapabilities): string[] {
  const lines: string[] = [];
  if (caps.boq === 'preview') {
    lines.push('BOQ uses org preview rates — link LamnaPlus for live project pricing.');
  }
  if (caps.labels === 'skipped') {
    lines.push('Production pack omits QR labels until LamnaPlus is linked.');
  }
  if (caps.nest === 'local-fallback') {
    lines.push('Nesting may use local preview when the Plus optimizer is offline.');
  }
  return lines;
}

export function productionPackReadmePlusSection(caps: PlusOfflineCapabilities): string[] {
  if (caps.boq === 'live' && caps.labels === 'included') {
    return ['LamnaPlus: linked — labels and live BOQ paths enabled.'];
  }
  return [
    'LamnaPlus: NOT LINKED (preview mode)',
    '- BOQ in hub is org-rate preview only — link Plus for live project totals.',
    '- labels.pdf omitted — see labels-SKIPPED.txt; re-download after linking.',
    '- Nest may fall back to local engine — see nest-summary.json source field.',
  ];
}
