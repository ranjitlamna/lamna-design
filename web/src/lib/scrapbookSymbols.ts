import type { Sheet } from '@lamna/types';

/** Scrapbook symbol kinds — 16 total (rev 10 P2). */
export const SCRAPBOOK_SYMBOL_KINDS = [
  'north-arrow',
  'scale-bar',
  'door-swing',
  'section-cut',
  'window-tag',
  'furniture-block',
  'dim-leader',
  'grid-north',
  'appliance-tag',
  'light-fixture',
  'detail-callout',
  'room-tag',
  'grid-bubble',
  'revision-delta',
  'cabinet-tag',
  'worktop-tag',
] as const satisfies readonly NonNullable<Sheet['symbols']>[number]['kind'][];

export type ScrapbookSymbolKind = (typeof SCRAPBOOK_SYMBOL_KINDS)[number];

export const SCRAPBOOK_SYMBOL_LABELS: Record<ScrapbookSymbolKind, string> = {
  'north-arrow': 'North arrow',
  'scale-bar': 'Scale bar',
  'door-swing': 'Door swing',
  'section-cut': 'Section cut',
  'window-tag': 'Window tag',
  'furniture-block': 'Furniture block',
  'dim-leader': 'Dim leader',
  'grid-north': 'Grid north',
  'appliance-tag': 'Appliance tag',
  'light-fixture': 'Light fixture',
  'detail-callout': 'Detail callout',
  'room-tag': 'Room tag',
  'grid-bubble': 'Grid bubble',
  'revision-delta': 'Revision delta',
  'cabinet-tag': 'Cabinet tag',
  'worktop-tag': 'Worktop tag',
};

/** Parse org scrapbook JSON — stub import path (rev 10 P2). */
export function importScrapbookLibrary(raw: unknown): Array<Omit<NonNullable<Sheet['symbols']>[number], 'id'>> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x) => x && typeof x === 'object')
    .map((x) => x as Omit<NonNullable<Sheet['symbols']>[number], 'id'>)
    .filter((x) => SCRAPBOOK_SYMBOL_KINDS.includes(x.kind as ScrapbookSymbolKind));
}
