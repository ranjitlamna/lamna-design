// Edge-banding rules. Pure data + helpers; no DOM, no fetch.
export { knownEdgeTapeGaugeMm, parseEdgeTape, type EdgeTape } from '@lamna/cutlist-engine';

export const DEFAULT_EDGE = 'C1*0.8*22';

/** Default keyword -> edge-band notation prefix mapping. */
export const DEFAULT_PANEL_KEYWORDS: Record<string, string> = {
  shelf: 'C1',
  back: 'C1',
  'left panel': 'C2',
  'right panel': 'C2',
  'top panel': 'C2',
  'bottom panel': 'C2',
};

export function getEdgeForPanel(
  panelName: string,
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS
): string {
  const lower = panelName.toLowerCase();
  for (const [key, notation] of Object.entries(keywords)) {
    if (lower.includes(key)) return `${notation}*0.8*22`;
  }
  return DEFAULT_EDGE;
}
