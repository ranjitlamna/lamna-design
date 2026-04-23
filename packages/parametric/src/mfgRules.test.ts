import { describe, expect, it } from 'vitest';
import type { CutlistRow, MfgRule, Module } from '@lamna/types';
import { applyMfgRules, contextFor, evaluatePredicate, summariseRuleApplication } from './mfgRules.js';

const baseRow: CutlistRow = {
  panel: 'Left Panel',
  copies: 2,
  thick: 18,
  width: 580,
  length: 720,
  material: 'BWR Ply',
  f: '1mm white',
  b: '',
  l: '',
  r: '',
  info: '',
};

const baseModule: Module = {
  id: 'm1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 0,
  material: 'BWR Ply',
};

describe('mfgRules — predicate evaluator', () => {
  it('matches a simple equality on componentType', () => {
    const ctx = contextFor(baseRow, baseModule);
    expect(evaluatePredicate({ field: 'componentType', op: 'eq', value: 'cabinet' }, ctx)).toBe(true);
    expect(evaluatePredicate({ field: 'componentType', op: 'eq', value: 'wardrobe' }, ctx)).toBe(false);
  });

  it('handles AND / OR / NOT trees', () => {
    const ctx = contextFor(baseRow, baseModule);
    const tree = {
      all: [
        { field: 'componentType' as const, op: 'eq' as const, value: 'cabinet' },
        {
          any: [
            { field: 'subUnit' as const, op: 'eq' as const, value: 'carcass-ex-back' },
            { field: 'subUnit' as const, op: 'eq' as const, value: 'back' },
          ],
        },
        { not: { field: 'thickness' as const, op: 'gt' as const, value: 25 } },
      ],
    };
    expect(evaluatePredicate(tree, ctx)).toBe(true);
  });

  it('matches material tag with `in`', () => {
    const ctx = contextFor(baseRow, baseModule, { materialTags: () => ['BWR Ply', 'water-resistant'] });
    expect(
      evaluatePredicate({ field: 'materialTag', op: 'in', value: ['BWR Ply', 'MDF'] }, ctx)
    ).toBe(true);
    expect(
      evaluatePredicate({ field: 'materialTag', op: 'in', value: ['MDF', 'Particle Board'] }, ctx)
    ).toBe(false);
  });

  it('width gt comparator works in mm', () => {
    const ctx = contextFor(baseRow, baseModule);
    expect(evaluatePredicate({ field: 'width', op: 'gt', value: 500 }, ctx)).toBe(true);
    expect(evaluatePredicate({ field: 'width', op: 'gt', value: 700 }, ctx)).toBe(false);
  });

  it('matches placementWarnings contains (T-W7a)', () => {
    const ctx = contextFor(baseRow, { ...baseModule, placementWarnings: ['adjacent-swing-door'] });
    expect(
      evaluatePredicate({ field: 'placementWarnings', op: 'contains', value: 'adjacent-swing-door' }, ctx)
    ).toBe(true);
    expect(evaluatePredicate({ field: 'placementWarnings', op: 'contains', value: 'other' }, ctx)).toBe(false);
  });
});

describe('mfgRules — applyMfgRules', () => {
  it('applies a premill rule + edge-band override + review flag', () => {
    const rules: MfgRule[] = [
      {
        id: 'rule-premill',
        name: 'Premill BWR carcass',
        enabled: true,
        when: {
          all: [
            { field: 'componentType', op: 'eq', value: 'cabinet' },
            { field: 'subUnit', op: 'eq', value: 'carcass-ex-back' },
            { field: 'materialTag', op: 'in', value: ['BWR Ply'] },
          ],
        },
        then: { premillMm: 0.5 },
      },
      {
        id: 'rule-edge',
        name: 'Force PVC on front edge',
        enabled: true,
        when: { field: 'subUnit', op: 'eq', value: 'carcass-ex-back' },
        then: { edgeBand: { notation: '2mm PVC', edges: ['front'] }, flagReview: 'verify edge' },
      },
      {
        id: 'rule-disabled',
        name: 'Disabled — should not fire',
        enabled: false,
        when: { field: 'always', op: 'truthy' },
        then: { connectorSku: 'NEVER' },
      },
    ];
    const enriched = applyMfgRules([baseRow], rules, {
      moduleResolver: () => baseModule,
      materialTags: (mat) => (mat === 'BWR Ply' ? ['BWR Ply'] : []),
    });
    expect(enriched).toHaveLength(1);
    const row = enriched[0]!;
    expect(row.premillMm).toBe(0.5);
    expect(row.f).toBe('2mm PVC');
    expect(row.reviewFlags).toEqual(['verify edge']);
    expect(row.connectorSku).toBeUndefined();
    expect(row.appliedRules).toEqual(['rule-premill', 'rule-edge']);

    const summary = summariseRuleApplication(enriched);
    expect(summary['rule-premill']).toBe(1);
    expect(summary['rule-edge']).toBe(1);
    expect(summary['rule-disabled']).toBeUndefined();
  });

  it('does not mutate the input row', () => {
    const original: CutlistRow = { ...baseRow };
    const rules: MfgRule[] = [
      {
        id: 'r1',
        name: 'eb',
        enabled: true,
        when: { field: 'always', op: 'truthy' },
        then: { edgeBand: { notation: 'X', edges: ['front'] } },
      },
    ];
    applyMfgRules([original], rules, { moduleResolver: () => baseModule });
    expect(original.f).toBe('1mm white');
  });

  it('records blockPublish separately from review flags', () => {
    const rules: MfgRule[] = [
      {
        id: 'r-block',
        name: 'oversize',
        enabled: true,
        when: { field: 'width', op: 'gt', value: 100 },
        then: { blockPublish: 'panel exceeds CNC bed' },
      },
      {
        id: 'r-review',
        name: 'soft',
        enabled: true,
        when: { field: 'always', op: 'truthy' },
        then: { flagReview: 'check grain' },
      },
    ];
    const enriched = applyMfgRules([baseRow], rules, { moduleResolver: () => baseModule });
    const row = enriched[0]!;
    expect(row.publishBlockReasons).toEqual(['panel exceeds CNC bed']);
    expect(row.reviewFlags).toEqual(['check grain']);
  });
});
