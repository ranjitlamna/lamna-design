import { describe, expect, it } from 'vitest';
import { BUILTIN_CATALOG_TAXONOMY } from './builtInCatalog.js';
import { mergeCatalogTaxonomy, categoryLabelsFromTaxonomy } from './catalogTaxonomyMerge.js';

describe('mergeCatalogTaxonomy', () => {
  it('returns built-in only when overlay is empty', () => {
    const m = mergeCatalogTaxonomy(null);
    expect(m.length).toBe(BUILTIN_CATALOG_TAXONOMY.length);
  });

  it('appends custom top-level groups', () => {
    const m = mergeCatalogTaxonomy({
      appendGroups: [
        {
          slug: 'my-brand',
          label: 'My brand',
          icon: 'Squares2X2Icon',
          sections: [
            {
              slug: 'my-kitchen',
              label: 'Kitchen',
              categories: [{ slug: 'my-base', label: 'Base units' }],
            },
          ],
        },
      ],
    });
    expect(m.some((g) => g.slug === 'my-brand')).toBe(true);
    const labels = categoryLabelsFromTaxonomy(m);
    expect(labels['my-base']).toBe('Base units');
  });

  it('extends an existing group with new sections', () => {
    const m = mergeCatalogTaxonomy({
      extendGroups: [
        {
          groupSlug: 'modular-furniture',
          appendSections: [
            {
              slug: 'coffee-bar',
              label: 'Coffee bar',
              categories: [{ slug: 'coffee-base', label: 'Coffee base' }],
            },
          ],
        },
      ],
    });
    const mf = m.find((g) => g.slug === 'modular-furniture');
    expect(mf?.sections.some((s) => s.slug === 'coffee-bar')).toBe(true);
  });
});
