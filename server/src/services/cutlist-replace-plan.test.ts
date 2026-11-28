import { describe, expect, it } from 'vitest';
import type { LpPanelInput } from './lamnaplus-cutlist.service.js';
import { planCutlistReplace } from './cutlist-replace-plan.js';

const panel = (panelKey: string): LpPanelInput => ({
  panel_type: panelKey,
  num_copies: 1,
  panel: { material_id: 1, length: 720, width: 580, thickness: 18, uom: 'mm' },
  importIntent: { source: 'lamna-design', panelKey },
});

it('replaces only the stale owned draft beside an override and an issued revision', () => {
  const group = 'lamna-design:A:cabinet';
  const intent = (panelKey: string, revision: number, panelContentHash: string) =>
    ({ source: 'lamna-design', panelKey, revision, panelContentHash });
  const changed = { ...panel('Side'), importGroupId: group, importIntent: intent('Side', 2, 'new') };
  const override = { ...panel('Top'), importGroupId: group, importIntent: intent('Top', 2, 'design-top') };
  const plan = planCutlistReplace({
    priorIds: [1, 2, 3, 4],
    preserveRevisions: [1],
    existing: [
      { id: 1, importGroupId: group, importIntent: intent('Side', 2, 'old') },
      { id: 2, importGroupId: group, importIntent: { ...intent('Top', 2, 'shop-top'), plusOverride: true } },
      { id: 3, importGroupId: group, importIntent: intent('Side', 1, 'issued') },
      { id: 4, importGroupId: 'lamna-design:B:cabinet', importIntent: intent('Side', 2, 'other') },
    ],
    panels: [changed, override],
  });
  expect(plan).toEqual({ idsToDelete: [1], keptOverrideIds: [2], panelsToCreate: [changed], nextTrackedIds: [2] });
});

it('keeps a tracked draft panel only when its versioned payload is identical', () => {
  const importGroupId = 'lamna-design:A:cabinet';
  const importIntent = { source: 'lamna-design', panelKey: 'Shelf', revision: 2, panelContentHash: 'same' };
  const existing = [{ id: 1, importGroupId, importIntent }];
  const incoming = { ...panel('Shelf'), importGroupId, importIntent };
  const plan = (panelContentHash: string) => planCutlistReplace({
    existing, priorIds: [1], panels: [{ ...incoming, importIntent: { ...importIntent, panelContentHash } }],
  });
  expect(plan('same')).toMatchObject({ idsToDelete: [], panelsToCreate: [], nextTrackedIds: [1] });
  expect(plan('changed')).toMatchObject({ idsToDelete: [1], nextTrackedIds: [] });
  expect(plan('changed').panelsToCreate).toHaveLength(1);
});

it('replaces a changed draft panel even if its previous receipt was lost', () => {
  const importGroupId = 'lamna-design:A:cabinet';
  const importIntent = { source: 'lamna-design', panelKey: 'Shelf', revision: 2, panelContentHash: 'old' };
  const existing = [{ id: 1, importGroupId, importIntent }];
  const incoming = { ...panel('Shelf'), importGroupId, importIntent: { ...importIntent, panelContentHash: 'new' } };
  const changed = planCutlistReplace({ existing, priorIds: [], panels: [incoming] });
  expect(changed).toMatchObject({ idsToDelete: [1], nextTrackedIds: [], panelsToCreate: [incoming] });
  const unchanged = planCutlistReplace({ existing, priorIds: [], panels: [{ ...incoming, importIntent }] });
  expect(unchanged).toMatchObject({ idsToDelete: [], nextTrackedIds: [1], panelsToCreate: [] });
  const legacy = planCutlistReplace({
    existing: [{ id: 1, importGroupId, importIntent: { source: 'lamna-design', panelKey: 'Shelf', revision: 2 } }],
    priorIds: [], panels: [incoming],
  });
  expect(legacy).toMatchObject({ idsToDelete: [1], nextTrackedIds: [], panelsToCreate: [incoming] });
});

it('reuses a matching already issued row in the same revision while retaining the earlier issue', () => {
  const intent = { source: 'lamna-design', panelKey: 'shelf', revision: 2 };
  const plan = planCutlistReplace({ existing: [
    { id: 1, importIntent: { ...intent, revision: 1 } }, { id: 2, importIntent: intent }
  ], priorIds: [1, 2], panels: [{ ...panel('shelf'), importIntent: intent }], preserveRevisions: [1, 2] });
  expect(plan.idsToDelete).toEqual([]);
  expect(plan.panelsToCreate).toEqual([]);
  expect(plan.nextTrackedIds).toEqual([2]);
});

it('reconciles one shelf per receipt and keeps rows from other designs in the same space', () => {
  const own = { ...panel('Shelf'), importGroupId: 'lamna-design:A:closet' };
  const intent = own.importIntent;
  const next = planCutlistReplace({
    priorIds: [9], panels: [own, own],
    existing: [
      { id: 9, importGroupId: 'lamna-design:B:closet', importIntent: intent },
      { id: 10, importGroupId: own.importGroupId, importIntent: intent },
    ],
  });
  expect(next.idsToDelete).toEqual([]);
  expect(next.nextTrackedIds).toEqual([10]);
  expect(next.panelsToCreate).toHaveLength(1);
});

describe('planCutlistReplace', () => {
  it('reconciles excess rows from a lost draft receipt within the exact owner and revision', () => {
    const intent = { source: 'lamna-design', panelKey: 'Shelf', revision: 2 };
    const own = { ...panel('Shelf'), importGroupId: 'lamna-design:A:cabinet', importIntent: intent };
    const existing = [
      { id: 1, importGroupId: own.importGroupId, importIntent: intent },
      { id: 2, importGroupId: own.importGroupId, importIntent: intent },
      { id: 3, importGroupId: 'lamna-design:A', importIntent: intent },
      { id: 4, importGroupId: own.importGroupId, importIntent: { ...intent, revision: 1 } },
    ];
    const plan = planCutlistReplace({ priorIds: [], panels: [own], existing, preserveRevisions: [1] });
    expect(plan.idsToDelete).toEqual([2]);
    expect(plan.nextTrackedIds).toEqual([1]);
    expect(plan.panelsToCreate).toEqual([]);
  });

  it('keeps Plus-overridden Design rows and skips re-insert of the same panelKey', () => {
    const plan = planCutlistReplace({
      priorIds: [1, 2],
      existing: [
        { id: 1, importIntent: { source: 'lamna-design', panelKey: 'Left Panel' } },
        {
          id: 2,
          importIntent: { source: 'lamna-design', panelKey: 'Right Panel', plusOverride: true },
        },
        { id: 3, importIntent: { source: 'manual' } },
      ],
      panels: [panel('Left Panel'), panel('Right Panel'), panel('Top Panel')],
    });
    expect(plan.idsToDelete).toEqual([1]);
    expect(plan.keptOverrideIds).toEqual([2]);
    expect(plan.panelsToCreate.map((p) => p.panel_type)).toEqual(['Left Panel', 'Top Panel']);
    expect(plan.nextTrackedIds).toEqual(expect.arrayContaining([2]));
  });

  it('deletes prior Design rows when nothing is overridden', () => {
    const plan = planCutlistReplace({
      priorIds: [10],
      existing: [{ id: 10, importIntent: { source: 'lamna-design', panelKey: 'Left Panel' } }],
      panels: [panel('Left Panel')],
    });
    expect(plan.idsToDelete).toEqual([10]);
    expect(plan.keptOverrideIds).toEqual([]);
    expect(plan.panelsToCreate).toHaveLength(1);
  });

  it('keeps an issued revision and inserts the next draft beside it', () => {
    const plan = planCutlistReplace({
      priorIds: [18],
      existing: [{ id: 18, importIntent: { source: 'lamna-design', panelKey: 'Top', revision: 3 } }],
      panels: [{ ...panel('Top'), importIntent: { source: 'lamna-design', panelKey: 'Top', revision: 11 } }],
      preserveRevisions: [3],
    });
    expect(plan.idsToDelete).toEqual([]);
    expect(plan.panelsToCreate).toHaveLength(1);
  });

  it('keeps every issued revision when a third draft arrives', () => {
    const plan = planCutlistReplace({
      priorIds: [18, 35],
      existing: [
        { id: 18, importIntent: { source: 'lamna-design', panelKey: 'Top', revision: 3 } },
        { id: 35, importIntent: { source: 'lamna-design', panelKey: 'Top', revision: 5 } },
      ],
      panels: [{ ...panel('Top'), importIntent: { source: 'lamna-design', panelKey: 'Top', revision: 11 } }],
      preserveRevisions: [3, 5],
    });
    expect(plan.idsToDelete).toEqual([]);
    expect(plan.panelsToCreate).toHaveLength(1);
  });
});
