import { describe, expect, it } from 'vitest';
import { snapWardrobeOffsetMm } from './wardrobeUvSnap';

describe('TASK-WARDROBE-UI uv snap', () => {
  it('snaps to 32 mm', () => {
    expect(snapWardrobeOffsetMm(20)).toBe(32);
    expect(snapWardrobeOffsetMm(16)).toBe(32);
    expect(snapWardrobeOffsetMm(15)).toBe(0);
  });
});
