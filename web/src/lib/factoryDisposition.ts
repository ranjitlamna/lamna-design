export interface PanelSizeRow {
  panel: string;
  length: number;
}

export interface SizeShift {
  panel: string;
  issuedLength: number;
  liveLength: number;
}

/** A length change is a removed issued row plus an added live row with the same panel name. */
export function pairSizeShifts(removed: PanelSizeRow[], added: PanelSizeRow[]): SizeShift[] {
  const shifts: SizeShift[] = [];
  const used = new Set<number>();
  for (const oldRow of removed) {
    const idx = added.findIndex(
      (row, i) => !used.has(i) && row.panel === oldRow.panel && row.length !== oldRow.length,
    );
    if (idx < 0) continue;
    used.add(idx);
    const live = added[idx]!;
    shifts.push({ panel: oldRow.panel, issuedLength: oldRow.length, liveLength: live.length });
  }
  return shifts;
}
