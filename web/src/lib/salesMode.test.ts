import { describe, expect, it } from 'vitest';
import { isSalesMode, SALES_TOOL_IDS } from './salesMode';

describe('salesMode (C5)', () => {
  it('store flag enables sales mode when env is off', () => {
    expect(isSalesMode(true, '')).toBe(true);
    expect(isSalesMode(false, '')).toBe(false);
  });

  it('VITE_SALES_MODE=1 forces sales mode', () => {
    expect(isSalesMode(false, '1')).toBe(true);
    expect(isSalesMode(false, 'true')).toBe(true);
  });

  it('sales tool allow-list includes furnish and measure, not trim', () => {
    expect(SALES_TOOL_IDS.has('furnish')).toBe(true);
    expect(SALES_TOOL_IDS.has('measure')).toBe(true);
    expect(SALES_TOOL_IDS.has('arc-wall')).toBe(true);
    expect(SALES_TOOL_IDS.has('trim')).toBe(false);
  });
});
