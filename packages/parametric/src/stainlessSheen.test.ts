import { expect, it } from 'vitest';
import { stockSurface } from './materialAppearance.js';

it.each(['ss-finish', 'Stainless Steel', 'stainless-steel-brushed'])('keeps %s metallic when its highlight width changes', name => {
  const metalness = stockSurface(name)?.metalness;
  expect(metalness).toBe(.8);
  for (const [sheen, roughness] of [['matte', .76], ['satin', .36], ['gloss', .14]] as const) {
    expect(stockSurface(name, sheen)).toEqual({ metalness, roughness });
  }
});

it('does not give a printed decor a metal substrate just because its name mentions steel', () => {
  expect(stockSurface('Stainless Steel', undefined, 12)).toEqual({ roughness: .45, metalness: 0 });
  expect(stockSurface('Stainless Steel', 'gloss', 12)).toEqual({ roughness: .14, metalness: 0, clearcoat: 1 });
  for (const name of ['stainless-steel-look', 'stainless steel HPL', 'stainless steel laminate']) {
    expect(stockSurface(name, 'satin')).toEqual({ roughness: .36, metalness: 0 });
  }
});
