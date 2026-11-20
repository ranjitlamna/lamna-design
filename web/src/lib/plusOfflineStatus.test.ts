import { describe, expect, it } from 'vitest';
import {
  plusOfflineBannerLines,
  plusOfflineCapabilities,
  productionPackReadmePlusSection,
  resolvePlusLinkState,
} from './plusOfflineStatus';

describe('plusOfflineStatus', () => {
  it('resolves unlinked when no Plus project id', () => {
    expect(
      resolvePlusLinkState({ designId: 'd1', isLoading: false, lamnaPlusProjectId: null })
    ).toBe('unlinked');
  });

  it('lists preview limitations for unlinked designs', () => {
    const caps = plusOfflineCapabilities('unlinked');
    const lines = plusOfflineBannerLines(caps);
    expect(lines.some((l) => /BOQ/i.test(l))).toBe(true);
    expect(lines.some((l) => /labels/i.test(l))).toBe(true);
    expect(productionPackReadmePlusSection(caps).some((l) => /NOT LINKED/i.test(l))).toBe(true);
  });

  it('returns empty banner lines when linked', () => {
    const caps = plusOfflineCapabilities('linked');
    expect(plusOfflineBannerLines(caps)).toHaveLength(0);
  });
});
