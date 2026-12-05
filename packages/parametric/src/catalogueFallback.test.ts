import { expect, it } from 'vitest';
import { colorForMaterialName } from './materialAppearance.js';

it('does not invent coloured light from a supplier code with no photograph', () => {
  expect(colorForMaterialName('Alimo 8080 SF', 7)).toBe('#767676');
  expect(colorForMaterialName('Fine Touch 701 SF', 150)).toBe('#767676');
  expect(colorForMaterialName('Fine Touch 701 SF')).not.toBe('#767676');
});

it('keeps a known colour or finish name ahead of the neutral catalogue placeholder', () => {
  expect(colorForMaterialName('#785431', 150)).toBe('#785431');
  for (const name of ['Ivory White', 'Natural Oak', 'SS-Finish'])
    expect(colorForMaterialName(name, 150)).toBe(colorForMaterialName(name));
});
