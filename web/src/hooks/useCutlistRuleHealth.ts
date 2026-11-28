import { useMemo } from 'react';
import { ruledCutlistFromState } from '@lamna/parametric';
import { useDesignStore } from '../stores/design.store';

/** Client-side cutlist + mfg-rule pass/fail for Outputs Hub + Produce stage badge (IV-Q1). */
export function useCutlistRuleHealth() {
  const state = useDesignStore(s => s.state);

  return useMemo(() => {
    const rows = ruledCutlistFromState(state, undefined, true);
    const flagged = rows.filter((r) => r.reviewFlags && r.reviewFlags.length > 0).length;
    const blockedRows = rows.filter((r) => r.publishBlockReasons && r.publishBlockReasons.length > 0);
    const publishBlocked = blockedRows.length;
    const blockedReasons = [...new Set(blockedRows.flatMap((r) => r.publishBlockReasons ?? []))];

    let firstRuleId: string | null = null;
    for (const r of rows) {
      const hasIssue =
        (r.reviewFlags && r.reviewFlags.length > 0) || (r.publishBlockReasons && r.publishBlockReasons.length > 0);
      if (hasIssue && r.appliedRules?.length) {
        firstRuleId = r.appliedRules[r.appliedRules.length - 1] ?? null;
        if (firstRuleId) break;
      }
    }

    return {
      rows,
      rowCount: rows.length,
      flagged,
      publishBlocked,
      blockedReasons,
      firstRuleId,
    };
  }, [state]);
}
