/**
 * Workspace **display** lengths — model space stays millimetres everywhere;
 * these helpers only affect labels (HUD, plan chrome, inspectors).
 */
export type DisplayLengthUnit = 'mm' | 'cm' | 'm' | 'ft-in';

function trimTrailingZeros(s: string): string {
  return s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

/** Format a single coordinate or length (always interpreted as mm). */
export function formatLengthMm(mm: number, unit: DisplayLengthUnit): string {
  if (!Number.isFinite(mm)) return '—';
  const sign = mm < 0 ? '-' : '';
  const v = Math.abs(mm);
  switch (unit) {
    case 'mm':
      return `${sign}${Math.round(v).toLocaleString('en-US')} mm`;
    case 'cm': {
      const cm = v / 10;
      const s =
        cm >= 1000 ? Math.round(cm).toLocaleString('en-US') : trimTrailingZeros(cm.toFixed(1));
      return `${sign}${s} cm`;
    }
    case 'm': {
      const m = v / 1000;
      const s = m >= 100 ? m.toFixed(1) : m >= 1 ? trimTrailingZeros(m.toFixed(3)) : trimTrailingZeros(m.toFixed(4));
      return `${sign}${s} m`;
    }
    case 'ft-in': {
      const inches = v / 25.4;
      const ft = Math.floor(inches / 12);
      let inch = inches - ft * 12;
      inch = Math.round(inch * 100) / 100;
      const inchStr = trimTrailingZeros(inch.toFixed(2));
      if (ft === 0) return `${sign}${inchStr}\u2033`; // double prime = inches
      return `${sign}${ft}\u2032 ${inchStr}\u2033`; // prime = feet
    }
    default:
      return `${sign}${Math.round(v)} mm`;
  }
}

/** Slightly shorter labels for scale bars (same rules, fewer decimals). */
export function formatLengthMmCompact(mm: number, unit: DisplayLengthUnit): string {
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
