import { describe, expect, it } from 'vitest';
import { composeEnhancePrompt, summarizeMaterialsFromStateJson } from './render-material-summary.service.js';

describe('summarizeMaterialsFromStateJson', () => {
  it('includes the furniture sample reference and selected colour in the enhancement brief', () => {
    const summary = summarizeMaterialsFromStateJson(JSON.stringify({ rooms: [{ decor: [
      { finishReference: 'Terracotta linen TL-482', tint: '#b8553d' }, { id: 'unspecified' },
    ] }] }));
    expect(summary).toBe('Use these project materials accurately: Terracotta linen TL-482 #b8553d.');
  });
  it('drops finishes and worktops owned only by a rejected option', () => {
    const json = JSON.stringify({ rooms: [{
      modules: [{ id: 'A', material: 'Oak' }, { id: 'B', material: 'Pine', excludedFromProduction: true }],
      moduleFinishes: [{ moduleId: 'B', front: { material: 'Walnut' } }],
      wardrobeInternals: [{ moduleId: 'B', insertMaterial: 'Glass' }],
      worktops: [{ material: 'Quartz', sourceModuleIds: ['B'] }, { material: 'Slate', sourceModuleIds: ['A', 'B'] }],
    }] });
    expect(summarizeMaterialsFromStateJson(json)).toBe('Use these project materials accurately: Oak, Slate.');
  });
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

  it('reads saved panel finishes, inserts and structured kitchen materials', () => {
    const json = JSON.stringify({
      rooms: [{
        modules: [{ material: 'Linen', faceFinish: { left: ' Moss ', front: 'Linen' } }],
        moduleFinishes: [{ moduleId: 'ignore-id', back: { material: 'Oak' } }],
        wardrobeInternals: [{ insertMaterial: 'Glass' }],
        worktops: [{ material: 'Quartz' }],
      }],
      kwPrefs: [{ extFinish: 'Ash', intFinish: 'Cream', countertop: 'Unused',
        countertopSpec: { material: 'Quartz' }, skirtingSpec: { material: 'Black' } }],
    });
    expect(summarizeMaterialsFromStateJson(json)).toBe(
      'Use these project materials accurately: Ash, Black, Cream, Glass, Linen, Moss, Oak, Quartz.'
    );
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
