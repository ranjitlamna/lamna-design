export type MaterialRateStatus = 'priced' | 'zero' | 'missing' | 'fallback';

export function classifyMaterialRate(
  plusRate: number | null | undefined,
  fallbackRate?: number,
): { status: MaterialRateStatus; rate: number | null } {
  if (typeof plusRate === 'number' && Number.isFinite(plusRate)) {
    return plusRate === 0 ? { status: 'zero', rate: 0 } : { status: 'priced', rate: plusRate };
  }
  if (typeof fallbackRate === 'number' && Number.isFinite(fallbackRate) && fallbackRate > 0) {
    return { status: 'fallback', rate: fallbackRate };
  }
  return { status: 'missing', rate: null };
}

export function formatMaterialRate(status: MaterialRateStatus, rate: number | null): string {
  if (status === 'missing' || rate == null) return 'Missing';
  if (status === 'zero') return '0.00 approved';
  const suffix = status === 'fallback' ? ' est.' : '';
  return `${rate.toFixed(2)}${suffix}`;
}

export function formatMaterialAmount(status: MaterialRateStatus, amount: number | null): string {
  if (status === 'missing' || amount == null) return '—';
  return amount.toFixed(2);
}
