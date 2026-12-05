import { expect, it } from 'vitest';
import { oakFrontMapping } from './oakFrontAppearance';

it('uses the one-metre built-in scan only for unassigned Natural Oak fronts', () => {
  expect(oakFrontMapping('shutter', ' Natural Oak ', undefined, undefined, false)).toBe('metres');
  expect(oakFrontMapping('drawer-front', 'Natural Oak', undefined, undefined, true)).toBe('sample');
  expect(oakFrontMapping('shutter', 'Natural Oak', 150, undefined, false)).toBeUndefined();
  expect(oakFrontMapping('shutter', 'Natural Oak', undefined, { albedo: '/custom.jpg' }, false)).toBeUndefined();
  expect(oakFrontMapping('shelf', 'Natural Oak', undefined, undefined, false)).toBeUndefined();
  expect(oakFrontMapping('shutter', 'Fine Touch 701 SF', undefined, undefined, false)).toBeUndefined();
});
