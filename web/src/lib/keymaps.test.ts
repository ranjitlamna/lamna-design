import { describe, expect, it } from 'vitest';
import {
  LAMNA_SHORTCUTS,
  LAMNA_TOOL_KEYS,
  SKETCHUP_TOOL_KEYS,
  shortcutsForProfile,
  toolKeysForProfile,
} from './keymaps';

describe('keymaps', () => {
  it('sketchup profile maps M to move and Space to select', () => {
    const keys = toolKeysForProfile('sketchup');
    expect(keys.m).toBe('move');
    expect(keys[' ']).toBe('select');
  });

  it('lamna profile tool keys unchanged from baseline snapshot', () => {
    expect(toolKeysForProfile('lamna')).toEqual(LAMNA_TOOL_KEYS);
  });

  it('lamna shortcuts list unchanged from frozen baseline', () => {
    expect(shortcutsForProfile('lamna')).toEqual(LAMNA_SHORTCUTS);
  });

  it('sketchup shortcuts include drag zoom', () => {
    const list = shortcutsForProfile('sketchup');
    expect(list).toContainEqual({ combo: 'Z', description: 'Zoom (drag up or down)', scope: 'tool' });
    expect(list).toContainEqual({ combo: 'Shift+Z', description: 'Zoom extents', scope: 'tool' });
  });
});
