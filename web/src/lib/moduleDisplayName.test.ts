import { describe, expect, it } from 'vitest';
import { moduleDisplayName } from './moduleDisplayName';

describe('moduleDisplayName', () => {
  it('prefers displayName when set', () => {
    expect(
      moduleDisplayName({
        id: 'm1',
        type: 'base',
        width: 600,
        height: 720,
        depth: 560,
        displayName: 'Kitchen sink base',
      })
    ).toBe('Kitchen sink base');
  });

  it('falls back to type and dimensions', () => {
    expect(
      moduleDisplayName({
        id: 'm1',
        type: 'wall',
        width: 900,
        height: 720,
        depth: 350,
      })
    ).toBe('wall 900×720×350');
  });
});
