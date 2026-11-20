import { describe, expect, it } from 'vitest';
import type { EnrichedCutlistRow } from '@lamna/parametric';
import { formatBlockedReasons, pickRuleIdForBlockedRow } from './ruleExplainability';

describe('ruleExplainability', () => {
  it('surfaces rule id and human reasons for blocked rows', () => {
    const row = {
      panel: 'Side-L',
      publishBlockReasons: ['Edge band missing on long grain'],
      appliedRules: ['rule-edge-min'],
    } as EnrichedCutlistRow;
    expect(pickRuleIdForBlockedRow(row)).toBe('rule-edge-min');
    expect(formatBlockedReasons(row)).toContain('Edge band');
  });
});
