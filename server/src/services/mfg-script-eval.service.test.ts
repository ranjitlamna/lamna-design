import { describe, expect, it } from 'vitest';
import { runMfgRuleScript } from './mfg-script-eval.service.js';
import type { MfgRuleContext } from '@lamna/parametric';

const ctx: MfgRuleContext = {
  componentType: 'cabinet',
  subUnit: 'carcass',
  materialTags: ['plywood'],
  width: 560,
  height: 720,
  depth: 580,
  thickness: 18,
  shelves: 2,
  drawers: 0,
  edgeFront: 'pvc',
  edgeBack: '',
  edgeLeft: '',
  edgeRight: '',
  placementWarnings: [],
};

describe('mfg-script-eval', () => {
  it('returns premill patch from script', () => {
    const patch = runMfgRuleScript('return { premillMm: ctx.thickness > 16 ? 0.5 : 0 };', ctx);
    expect(patch?.premillMm).toBe(0.5);
  });

  it('rejects forbidden globals and long scripts', () => {
    expect(runMfgRuleScript('return process.env;', ctx)).toBeNull();
    expect(runMfgRuleScript('x'.repeat(5000), ctx)).toBeNull();
  });

  it('strips disallowed effect keys', () => {
    const patch = runMfgRuleScript(
      'return { premillMm: 1, edgeBand: { notation: "hack", edges: ["front"] } };',
      ctx
    );
    expect(patch).toEqual({ premillMm: 1 });
  });
});
