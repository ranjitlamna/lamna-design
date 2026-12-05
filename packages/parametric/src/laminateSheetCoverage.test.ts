import type { Module } from '@lamna/types';
import { expect, it } from 'vitest';
import { laminateSheetCoverageIssues } from './laminateSheetCoverage.js';
import { panelFinishKey, panelsOf } from './panelsOf.js';

const tall: Module = { id: 'pantry', type: 'base', x: 0, y: 0, width: 600, depth: 600, height: 2730,
  shelves: 0, drawers: 0, thick: 18, material: 'White Laminate' };

function facing(module: Module, name: string) {
  const shutter = panelsOf(module).find(part => part.role === 'shutter')!;
  const key = panelFinishKey(shutter);
  return { ...module, panelMaterials: { [key]: { outer: { id: 19, name } } } };
}

it('reports the physical front and supplier sheet without modifying the design', () => {
  const module = facing(tall, 'Fine Touch 701 SF');
  const before = structuredClone(module);
  expect(laminateSheetCoverageIssues({ modules: [module] })).toEqual([expect.objectContaining({
    moduleId: tall.id, width: 598, length: 2728, sheetWidth: 1200, sheetLength: 2400,
    source: expect.stringContaining('/sf-701/'),
  })]);
  expect(module).toEqual(before);
});

it('passes an in-stock dimension and recognises an independently verified exact code', () => {
  const galley = facing({ ...tall, id: 'galley-pantry', height: 2100, orientation: 90 }, 'FineTouch SF 702 Butterscotch Oak');
  expect(laminateSheetCoverageIssues({ modules: [galley] })).toEqual([]);
  expect(laminateSheetCoverageIssues({ modules: [{ ...galley, height: 2700 }] })).toEqual([
    expect.objectContaining({ length: 2698, source: expect.stringContaining('/sf-702/') }),
  ]);
});

it('does not infer dimensions for unlinked finishes, hidden pieces, or a different finish variant', () => {
  const unlinked = { ...tall, material: 'Fine Touch 701 SF' };
  const hidden = { ...facing(tall, 'Fine Touch 701 SF'), hidden: true };
  const otherFinish = facing(tall, 'Fine Touch 701 AW');
  const otherSupplier = facing(tall, 'Levin 701 SF');
  expect(laminateSheetCoverageIssues({ modules: [unlinked, hidden, otherFinish, otherSupplier] })).toEqual([]);
});
