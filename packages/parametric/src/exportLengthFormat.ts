/**
 * Human-readable length strings for **exports** (CSV, PDF footers).
 * Model geometry stays in millimetres; these strings mirror the web
 * workspace display unit (`formatLengthMmCompact` in `web`).
 */
export type ExportDisplayUnit = 'mm' | 'cm' | 'm' | 'ft-in';

function trimTrailingZeros(s: string): string {
  return s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

/** Short labels for cutlist / label PDFs (no thousands separators). */
export function formatExportLengthMmCompact(mm: number, unit: ExportDisplayUnit): string {
  if (!Number.isFinite(mm)) return '—';
  const sign = mm < 0 ? '-' : '';
  const v = Math.abs(mm);
  switch (unit) {
    case 'mm':
      return `${sign}${Math.round(v)} mm`;
    case 'cm':
      return `${sign}${trimTrailingZeros((v / 10).toFixed(1))} cm`;
    case 'm':
      return `${sign}${trimTrailingZeros((v / 1000).toFixed(v >= 1000 ? 2 : 3))} m`;
    case 'ft-in': {
      const inches = v / 25.4;
      const ft = Math.floor(inches / 12);
      const inch = Math.round((inches - ft * 12) * 10) / 10;
      const inchStr = trimTrailingZeros(inch.toFixed(1));
      if (ft === 0) return `${sign}${inchStr}\u2033`;
      return `${sign}${ft}\u2032 ${inchStr}\u2033`;
    }
    default:
      return `${sign}${Math.round(v)} mm`;
  }
}
