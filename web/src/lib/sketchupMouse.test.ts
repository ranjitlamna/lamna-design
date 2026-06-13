import { describe, expect, it } from 'vitest';
import { MOUSE } from 'three';
import {
  isMiddleMouseButton,
  isPlanMiddlePanPointer,
  orbitMouseButtonsForKeymap,
  shouldPreventMiddleClickDefault,
  sketchupOrbitMouseButtons,
} from './sketchupMouse';

describe('sketchupMouse', () => {
  it('sketchup middle-drag orbits; Shift+middle pans', () => {
    expect(sketchupOrbitMouseButtons(false).MIDDLE).toBe(MOUSE.ROTATE);
    expect(sketchupOrbitMouseButtons(true).MIDDLE).toBe(MOUSE.PAN);
    expect(sketchupOrbitMouseButtons(false).LEFT).toBeUndefined();
  });

  it('lamna profile keeps drei defaults (undefined mouseButtons)', () => {
    expect(orbitMouseButtonsForKeymap('lamna', false)).toBeUndefined();
    expect(orbitMouseButtonsForKeymap('lamna', true)).toBeUndefined();
  });

  it('sketchup profile maps buttons; lamna does not', () => {
    const su = orbitMouseButtonsForKeymap('sketchup', false);
    expect(su?.MIDDLE).toBe(MOUSE.ROTATE);
    expect(orbitMouseButtonsForKeymap('lamna', false)).toBeUndefined();
  });

  it('middle mouse helpers', () => {
    expect(isMiddleMouseButton(1)).toBe(true);
    expect(isMiddleMouseButton(0)).toBe(false);
    expect(isPlanMiddlePanPointer({ button: 1 } as MouseEvent)).toBe(true);
    expect(shouldPreventMiddleClickDefault({ button: 1 } as MouseEvent)).toBe(true);
  });
});

describe('sketchUp phase A1.2 — middle pan does not change active tool', () => {
  it('plan middle pan is detected separately from primary tool click', () => {
    expect(isPlanMiddlePanPointer({ button: 0 } as MouseEvent)).toBe(false);
    expect(isPlanMiddlePanPointer({ button: 1 } as MouseEvent)).toBe(true);
  });
});
