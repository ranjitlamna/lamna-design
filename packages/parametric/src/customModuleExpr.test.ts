import { describe, expect, it } from 'vitest';
import { buildCarcassParamEnv, evaluateExpr, resolveAllPanels } from './customModuleExpr.js';
import type { PanelDefinition } from '@lamna/types';

describe('customModuleExpr', () => {
  it('evaluates arithmetic with identifiers', () => {
    const env = { width: 600, thick: 18 };
    expect(evaluateExpr('width - 2*thick', env)).toBeCloseTo(564);
  });

  it('evaluates bounded dimensions and reports invalid drafts', () => {
    expect(evaluateExpr('min(900, round((width - 2*thick)/2))', { width: 800, thick: 18 }, true)).toBe(382);
    expect(evaluateExpr('max(10, -(12-32))', {}, true)).toBe(20);
    expect(() => evaluateExpr('width / 0', { width: 600 }, true)).toThrow('zero');
    expect(() => evaluateExpr('min(600,', {}, true)).toThrow();
  });

  it('resolves panel width from expression', () => {
    const panels: PanelDefinition[] = [
      {
        id: 'p1',
        type: 'back',
        name: 'Back',
        width: 100,
        length: 200,
        thick: 18,
        copies: 1,
        material: 'MDF',
        f: '',
        b: '',
        l: '',
        r: '',
        widthExpr: 'width - 2*thick',
      },
    ];
    const env = buildCarcassParamEnv({
      width: 800,
      height: 700,
      depth: 560,
      thick: 18,
      shelves: 0,
      drawers: 0,
      drawerHeight: 150,
    });
    const out = resolveAllPanels(panels, env);
    expect(out[0]!.width).toBe(764);
  });
});
