import { describe, expect, it } from 'vitest';
import { DEFERRED_DOCK_PANELS, PRESET_LAYOUTS } from '../stores/workspace.store';

describe('workspace layout presets (rev 10 P0)', () => {
  it('does not auto-show sales-channels in present preset', () => {
    expect(PRESET_LAYOUTS.present.slots['sales-channels']?.visible).toBe(false);
  });

  it('marks sales-channels and vendor-store as deferred dock panels', () => {
    expect(DEFERRED_DOCK_PANELS.has('sales-channels')).toBe(true);
    expect(DEFERRED_DOCK_PANELS.has('vendor-store')).toBe(true);
  });
});
