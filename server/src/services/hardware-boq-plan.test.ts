import { describe, expect, it } from 'vitest';
import {
  aggregateHardwarePickList,
  designHardwareBoqDescription,
  extractHardwarePickList,
  hardwareMatchKey,
  isDesignHardwareBoqItem,
  planHardwareBoqLines,
} from './hardware-boq-plan.js';

const master = [
  { id: 1, category: 'hinge', name: 'Blum 110' },
  { id: 2, category: 'handle', name: 'Gola Profile' },
  { id: 3, category: 'hinge', name: 'MINIFIX-15' },
];

describe('planHardwareBoqLines', () => {
  it('matches Hardware Master by (category, name)', () => {
    const plan = planHardwareBoqLines(
      [
        { sku: 'Blum 110', qty: 4, category: 'hinge' },
        { sku: 'Gola Profile', qty: 2, category: 'handle' },
      ],
      master
    );
    expect(plan.unmatched).toEqual([]);
    expect(plan.matched).toEqual([
      { sku: 'Blum 110', qty: 4, hardwareTypeId: 1, name: 'Blum 110', category: 'hinge' },
      { sku: 'Gola Profile', qty: 2, hardwareTypeId: 2, name: 'Gola Profile', category: 'handle' },
    ]);
  });

  it('does not match same name in a different category', () => {
    const plan = planHardwareBoqLines(
      [{ sku: 'MINIFIX-15', qty: 8, category: 'handle' }],
      master
    );
    expect(plan.matched).toEqual([]);
    expect(plan.unmatched).toEqual([{ sku: 'MINIFIX-15', qty: 8, category: 'handle' }]);
  });

  it('falls back to unique name when category omitted', () => {
    const plan = planHardwareBoqLines([{ sku: 'Blum 110', qty: 2 }], master);
    expect(plan.matched).toHaveLength(1);
    expect(plan.matched[0]?.hardwareTypeId).toBe(1);
    expect(plan.unmatched).toEqual([]);
  });

  it('aggregates qty for the same sku', () => {
    const plan = planHardwareBoqLines(
      [
        { sku: 'Blum 110', qty: 2, category: 'hinge', panel: 'Left' },
        { sku: 'Blum 110', qty: 3, category: 'hinge', panel: 'Right' },
      ],
      master
    );
    expect(plan.matched[0]?.qty).toBe(5);
  });

  it('leaves unknown SKUs unmatched — does not invent Hardware Master', () => {
    const plan = planHardwareBoqLines([{ sku: 'CONF-32', qty: 8 }], master);
    expect(plan.matched).toEqual([]);
    expect(plan.unmatched).toEqual([{ sku: 'CONF-32', qty: 8 }]);
  });
});

describe('extractHardwarePickList', () => {
  it('prefers request-level pick list over per-panel importIntent', () => {
    const hw = extractHardwarePickList({
      hardwarePickList: [{ sku: 'A', qty: 1 }],
      panels: [{ importIntent: { hardware: [{ sku: 'B', qty: 9 }] } }],
    });
    expect(hw).toEqual([{ sku: 'A', qty: 1 }]);
  });

  it('falls back to first panel importIntent.hardware', () => {
    const hw = extractHardwarePickList({
      panels: [
        { importIntent: { hardware: [{ sku: 'HNG-35', qty: 2, panel: 'Left Panel' }] } },
      ],
    });
    expect(hw[0]?.sku).toBe('HNG-35');
  });
});

describe('design hardware BOQ tagging', () => {
  it('tags descriptions so republish can replace Design-origin lines', () => {
    expect(designHardwareBoqDescription('Blum 110', true)).toContain('source=lamna-design');
    expect(isDesignHardwareBoqItem({ description: designHardwareBoqDescription('X', false) })).toBe(
      true
    );
    expect(isDesignHardwareBoqItem({ description: 'shop note' })).toBe(false);
  });

  it('hardwareMatchKey is case-insensitive', () => {
    expect(hardwareMatchKey('Hinge', 'Blum 110')).toBe(hardwareMatchKey('hinge', 'blum 110'));
  });

  it('aggregateHardwarePickList drops empty sku and non-positive qty', () => {
    expect(aggregateHardwarePickList([{ sku: '', qty: 1 }, { sku: 'A', qty: 0 }])).toEqual([]);
  });
});
