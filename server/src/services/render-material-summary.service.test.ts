import { describe, expect, it } from 'vitest';
import { composeEnhancePrompt, summarizeMaterialsFromStateJson } from './render-material-summary.service.js';

describe('summarizeMaterialsFromStateJson', () => {
  it('collects module body + face override + kw prefs slugs', () => {
    const state = JSON.stringify({
      rooms: [
        {
          modules: [
            { material: 'mdf-18', faceOverrides: [{ material: 'laminate-walnut' }] },
            { material: 'bwr-ply-18' },
          ],
        },
      ],
      kwPrefs: [{ carcassMaterial: 'bwr-ply-18', shutterMaterial: 'laminate-walnut' }],
    });
    const summary = summarizeMaterialsFromStateJson(state);
    expect(summary).toContain('mdf-18');
    expect(summary).toContain('laminate-walnut');
    expect(summary).toContain('bwr-ply-18');
  });

  it('returns empty for missing materials', () => {
    expect(summarizeMaterialsFromStateJson(JSON.stringify({ rooms: [{ modules: [] }] }))).toBe('');
  });
});

describe('composeEnhancePrompt', () => {
  it('appends material suffix and default style', () => {
    const p = composeEnhancePrompt('Use these project materials accurately: mdf-18.');
    expect(p).toContain('mdf-18');
    expect(p).toContain('Preserve exact geometry');
    expect(p).toContain('Warm natural daylight');
  });

  it('appends custom style and scene label', () => {
    const p = composeEnhancePrompt('', 'warm Scandinavian kitchen', 'Kitchen');
    expect(p).toContain('Style direction: warm Scandinavian kitchen');
    expect(p).toContain('Scene: Kitchen interior');
  });
});
