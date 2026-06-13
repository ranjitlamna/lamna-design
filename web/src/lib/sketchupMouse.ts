import { MOUSE } from 'three';

/** drei / three.js OrbitControls button map for SketchUp-style navigation. */
export type OrbitMouseButtons = {
  LEFT?: MOUSE;
  MIDDLE?: MOUSE;
  RIGHT?: MOUSE;
};

/**
 * SketchUp profile: middle-drag orbits, Shift+middle pans, wheel zooms (default).
 * Left button is unset so tools keep primary click.
 */
export function sketchupOrbitMouseButtons(shiftHeld: boolean): OrbitMouseButtons {
  return {
    MIDDLE: shiftHeld ? MOUSE.PAN : MOUSE.ROTATE,
    RIGHT: MOUSE.PAN,
  };
}

/** Lamna profile uses drei defaults (left orbit, right pan). */
export function lamnaOrbitMouseButtons(): undefined {
  return undefined;
}

export function orbitMouseButtonsForKeymap(
  keymap: 'lamna' | 'sketchup',
  shiftHeld: boolean
): OrbitMouseButtons | undefined {
  return keymap === 'sketchup' ? sketchupOrbitMouseButtons(shiftHeld) : lamnaOrbitMouseButtons();
}

/** Middle mouse button (auxiliary). */
export function isMiddleMouseButton(button: number): boolean {
  return button === 1;
}

/** Plan canvas: middle-drag pans the stage without invoking the active tool. */
export function isPlanMiddlePanPointer(evt: MouseEvent): boolean {
  return isMiddleMouseButton(evt.button);
}

/** Block browser middle-click paste / autoscroll on design canvases. */
export function shouldPreventMiddleClickDefault(evt: MouseEvent): boolean {
  return isMiddleMouseButton(evt.button);
}
