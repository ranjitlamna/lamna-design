import { bedLinenMesh } from '@lamna/parametric';
import { expect, it } from 'vitest';
import { curtainViewportOpacity, curtainViewportSheet, curtainWeaveUv } from './curtainViewport';

it.each(['left', 'right'] as const)('draws one %s curtain surface without mutating native export geometry', panel => {
  const source = bedLinenMesh('curtain', panel);
  const sheet = curtainViewportSheet(source);
  const count = source.columns * source.rows;
  expect(source.positions).toHaveLength(count * 6);
  expect(sheet.positions).toHaveLength(count * 3);
  expect(sheet.indices).toHaveLength((source.columns - 1) * (source.rows - 1) * 6);
  expect(Math.max(...sheet.indices)).toBeLessThan(count);
  expect(curtainViewportSheet(sheet)).toBe(sheet);
});

it('gives sheer more through-visibility than linen and keeps dim-out opaque', () => {
  expect(curtainViewportOpacity('sheer')).toBeLessThan(curtainViewportOpacity('linen'));
  expect(curtainViewportOpacity('linen')).toBeLessThan(curtainViewportOpacity('dim-out'));
  expect(curtainViewportOpacity('dim-out')).toBe(1);
  expect(curtainViewportOpacity(undefined)).toBe(curtainViewportOpacity('linen'));
});

it.each([[517.5, 2282, 130], [297, 1186.64, 130]] as const)('keeps 500 mm per repeat over a %s mm wide drape', (...size) => {
  const mesh = curtainViewportSheet(bedLinenMesh('curtain'));
  const uv = curtainWeaveUv(mesh, size);
  const { rows, columns, positions } = mesh;
  let peakErrorMm = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const i = r * columns + c;
    for (const [next, axis, valid] of [[i + 1, 0, c + 1 < columns], [i + columns, 1, r + 1 < rows]] as const) {
      if (!valid) continue;
      const length = Math.hypot(...size.map((mm, k) => mm * (positions[3*next+k]! - positions[3*i+k]!)));
      peakErrorMm = Math.max(peakErrorMm, Math.abs((uv[2*next+axis]! - uv[2*i+axis]!) * 500 - length));
    }
  }
  expect(peakErrorMm).toBeLessThan(.001);
});
