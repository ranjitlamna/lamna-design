import { describe, expect, it } from 'vitest';
import type { LpPanelInput } from './lamnaplus-cutlist.service.js';
import { planCutlistReplace } from './cutlist-replace-plan.js';

const panel = (panelKey: string): LpPanelInput => ({
  panel_type: panelKey,
  num_copies: 1,
  panel: { material_id: 1, length: 720, width: 580, thickness: 18, uom: 'mm' },
  importIntent: { source: 'lamna-design', panelKey },
});

describe('planCutlistReplace', () => {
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
});
