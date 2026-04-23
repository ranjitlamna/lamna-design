import { BUILTIN_CATALOG_TAXONOMY } from './builtInCatalog.js';
import type { CatalogCategoryLeaf, CatalogGroup, CatalogGroupLeaf, CatalogSection } from './builtInCatalog.js';

/**
 * Org-persisted overlay merged on top of {@link BUILTIN_CATALOG_TAXONOMY}.
 * Stored as JSON on the platform singleton `GlobalCatalogSettings` (Lamna server).
 */
export interface CatalogTaxonomyOverlay {
  /** New top-level groups shown after the built-in tabs. */
  appendGroups?: CatalogGroup[];
  /** Add sections (and their category leaves) onto an existing built-in or custom group slug. */
  extendGroups?: Array<{
    groupSlug: string;
    appendSections?: CatalogSection[];
  }>;
}

function cloneGroupLeaf(g: CatalogGroupLeaf): CatalogGroupLeaf {
  return { ...g };
}

function cloneCategory(c: CatalogCategoryLeaf): CatalogCategoryLeaf {
  return {
    ...c,
    ...(c.groups?.length ? { groups: c.groups.map(cloneGroupLeaf) } : {}),
  };
}

function cloneSection(s: CatalogSection): CatalogSection {
  return { ...s, categories: s.categories.map(cloneCategory) };
}

function cloneGroup(g: CatalogGroup): CatalogGroup {
  return { ...g, sections: g.sections.map(cloneSection) };
}

/** Deep-clone built-in taxonomy then apply org overlay (pure, deterministic). */
export function mergeCatalogTaxonomy(overlay: CatalogTaxonomyOverlay | null | undefined): CatalogGroup[] {
  const out = BUILTIN_CATALOG_TAXONOMY.map(cloneGroup);
  if (!overlay) return out;
  for (const ext of overlay.extendGroups ?? []) {
    const g = out.find((x) => x.slug === ext.groupSlug);
    if (g && ext.appendSections?.length) {
      g.sections.push(...ext.appendSections.map(cloneSection));
    }
  }
  for (const ag of overlay.appendGroups ?? []) {
    out.push(cloneGroup(ag));
  }
  return out;
}

/** Flat slug → label map for the merged taxonomy (custom labels win on duplicate slug if any). */
export function categoryLabelsFromTaxonomy(taxonomy: CatalogGroup[]): Record<string, string> {
  const acc: Record<string, string> = {};
  for (const g of taxonomy) {
    for (const s of g.sections) {
      for (const c of s.categories) {
        acc[c.slug] = c.label;
        for (const gr of c.groups ?? []) {
          acc[gr.slug] = gr.label;
        }
      }
    }
  }
  return acc;
}
