import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PlusIcon,
  QuestionMarkCircleIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import axios from 'axios';
import type { CatalogGroup, CatalogSection, CatalogTaxonomyOverlay } from '@lamna/parametric';
import { useCatalog, useCatalogTaxonomy, usePutCatalogTaxonomy } from '../../../hooks/useCatalog';

/** Server regex: `^[a-z0-9][a-z0-9_-]*$`. Replace anything else and trim. */
const SLUG_RX = /^[a-z0-9][a-z0-9_-]*$/;
function slugify(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '')
    .slice(0, 64);
}

function validateOverlay(o: CatalogTaxonomyOverlay): string | null {
  for (const g of o.appendGroups ?? []) {
    if (!SLUG_RX.test(g.slug)) return `Tab slug "${g.slug}" must be lowercase letters, digits, "-" or "_".`;
    if (!g.label.trim()) return `Tab "${g.slug}" needs a label.`;
    if (g.sections.length === 0) return `Tab "${g.slug}" needs at least one area.`;
    for (const s of g.sections) {
      if (!SLUG_RX.test(s.slug)) return `Area slug "${s.slug}" is invalid.`;
      if (!s.label.trim()) return `Area "${s.slug}" needs a label.`;
      if (s.categories.length === 0) return `Area "${s.slug}" needs at least one module type.`;
      for (const c of s.categories) {
        if (!SLUG_RX.test(c.slug)) return `Module type slug "${c.slug}" is invalid.`;
        if (!c.label.trim()) return `Module type "${c.slug}" needs a label.`;
      }
    }
  }
  for (const e of o.extendGroups ?? []) {
    if (!e.groupSlug) return 'Extend: choose a main tab.';
    if ((e.appendSections ?? []).length === 0) return `Extend "${e.groupSlug}": queue at least one area.`;
    for (const s of e.appendSections ?? []) {
      if (!SLUG_RX.test(s.slug)) return `Extend area slug "${s.slug}" is invalid.`;
      if (!s.label.trim()) return `Extend area "${s.slug}" needs a label.`;
      if (s.categories.length === 0) return `Extend area "${s.slug}" needs at least one module type.`;
      for (const c of s.categories) {
        if (!SLUG_RX.test(c.slug)) return `Extend module slug "${c.slug}" is invalid.`;
        if (!c.label.trim()) return `Extend module "${c.slug}" needs a label.`;
      }
    }
  }
  return null;
}

function describeServerError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as
      | { error?: { message?: string; details?: { fieldErrors?: Record<string, string[]>; formErrors?: string[] } } }
      | undefined;
    const detail = data?.error?.details;
    const lines: string[] = [];
    if (detail?.formErrors?.length) lines.push(...detail.formErrors);
    if (detail?.fieldErrors) {
      for (const [k, v] of Object.entries(detail.fieldErrors)) {
        if (v?.length) lines.push(`${k}: ${v.join(', ')}`);
      }
    }
    if (lines.length) return lines.join(' · ');
    return data?.error?.message ?? err.message;
  }
  return err instanceof Error ? err.message : 'Save failed';
}

function emptyDraft(): CatalogTaxonomyOverlay {
  return { appendGroups: [], extendGroups: [] };
}

function cloneOverlay(o: CatalogTaxonomyOverlay | null | undefined): CatalogTaxonomyOverlay {
  if (!o) return emptyDraft();
  return {
    appendGroups: (o.appendGroups ?? []).map((g) => ({
      ...g,
      icon: g.icon ?? 'Squares2X2Icon',
      sections: g.sections.map((s) => ({
        ...s,
        categories: s.categories.map((c) => ({ ...c })),
      })),
    })),
    extendGroups: (o.extendGroups ?? []).map((e) => ({
      groupSlug: e.groupSlug,
      appendSections: (e.appendSections ?? []).map((s) => ({
        ...s,
        categories: s.categories.map((c) => ({ ...c })),
      })),
    })),
  };
}

function addExtendSection(
  draft: CatalogTaxonomyOverlay,
  groupSlug: string,
  section: CatalogSection
): CatalogTaxonomyOverlay {
  const ext = [...(draft.extendGroups ?? [])];
  const i = ext.findIndex((e) => e.groupSlug === groupSlug);
  if (i >= 0) {
    const cur = ext[i]!;
    ext[i] = {
      groupSlug: cur.groupSlug,
      appendSections: [...(cur.appendSections ?? []), section],
    };
  } else {
    ext.push({ groupSlug, appendSections: [section] });
  }
  return { ...draft, extendGroups: ext };
}

export function CatalogTaxonomyManage() {
  const taxQ = useCatalogTaxonomy();
  const put = usePutCatalogTaxonomy();
  const catalogQ = useCatalog();
  // Set of category slugs that currently have at least one catalog item.
  // We only block deletion when the slug is in active use; empty slugs
  // (no SKUs assigned) can always be removed.
  const usedCategorySlugs = useMemo(() => {
    const s = new Set<string>();
    for (const i of catalogQ.data ?? []) {
      if (i.category) s.add(i.category);
    }
    return s;
  }, [catalogQ.data]);
  const isLeafInUse = (slug: string) => usedCategorySlugs.has(slug);
  const isSectionInUse = (s: CatalogSection) => s.categories.some((c) => isLeafInUse(c.slug));
  const isGroupInUse = (g: CatalogGroup) => g.sections.some(isSectionInUse);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CatalogTaxonomyOverlay>(emptyDraft);
  // Snapshot of the last server-confirmed overlay, used to flag rows in the
  // editor as "saved" vs "queued (unsaved)".
  const [savedSnapshot, setSavedSnapshot] = useState<CatalogTaxonomyOverlay>(emptyDraft);

  useEffect(() => {
    if (open && taxQ.isSuccess) {
      setDraft(cloneOverlay(taxQ.data.overlay));
      setSavedSnapshot(cloneOverlay(taxQ.data.overlay));
    }
  }, [open, taxQ.isSuccess, taxQ.data?.overlay]);

  const isSectionSaved = (groupSlug: string, sectionSlug: string) =>
    (savedSnapshot.extendGroups ?? []).some(
      (g) => g.groupSlug === groupSlug && (g.appendSections ?? []).some((s) => s.slug === sectionSlug)
    );

  const mergedGroups = taxQ.data?.taxonomy ?? [];
  const groupOptions = useMemo(
    () => mergedGroups.map((g) => ({ slug: g.slug, label: g.label })),
    [mergedGroups]
  );

  const [extGroup, setExtGroup] = useState('');
  const [extSecSlug, setExtSecSlug] = useState('');
  const [extSecLabel, setExtSecLabel] = useState('');
  const [extLeafSlug, setExtLeafSlug] = useState('');
  const [extLeafLabel, setExtLeafLabel] = useState('');

  // UI collapse state — keep the panel dense by default.
  const [showHelp, setShowHelp] = useState(false);
  const [showAddArea, setShowAddArea] = useState(false);
  const [expandedTabs, setExpandedTabs] = useState<Record<number, boolean>>({});
  const toggleTab = (i: number) => setExpandedTabs((m) => ({ ...m, [i]: !m[i] }));

  const onSave = async () => {
    let next = draft;

    // Auto-flush the "Add area to existing tab" staging row if the user typed
    // values but forgot to click "Queue section" before hitting Save.
    const stagingTouched =
      extGroup.trim() ||
      extSecSlug.trim() ||
      extSecLabel.trim() ||
      extLeafSlug.trim() ||
      extLeafLabel.trim();
    if (stagingTouched) {
      if (!extGroup.trim()) {
        toast.error('Choose a main tab for the pending area, or clear the fields.');
        return;
      }
      const secSlug = slugify(extSecSlug);
      const leafSlug = slugify(extLeafSlug);
      if (!secSlug || !extSecLabel.trim()) {
        toast.error('Enter area slug and label (or clear them) before saving.');
        return;
      }
      if (!leafSlug || !extLeafLabel.trim()) {
        toast.error('Enter module type slug and label (or clear them) before saving.');
        return;
      }
      const section: CatalogSection = {
        slug: secSlug,
        label: extSecLabel.trim(),
        categories: [{ slug: leafSlug, label: extLeafLabel.trim() }],
      };
      next = addExtendSection(draft, extGroup.trim(), section);
      setDraft(next);
      setExtSecSlug('');
      setExtSecLabel('');
      setExtLeafSlug('');
      setExtLeafLabel('');
    }

    const issue = validateOverlay(next);
    if (issue) {
      toast.error(issue);
      return;
    }
    try {
      const out = await put.mutateAsync(next);
      const fresh = cloneOverlay(out.overlay);
      setDraft(fresh);
      setSavedSnapshot(cloneOverlay(out.overlay));
      toast.success('Catalog structure saved');
    } catch (err) {
      toast.error(describeServerError(err));
    }
  };

  const onClear = async () => {
    if (!window.confirm('Remove all custom categories and restore the default structure?')) return;
    try {
      await put.mutateAsync({});
      setDraft(emptyDraft());
      setSavedSnapshot(emptyDraft());
      toast.success('Custom structure cleared');
    } catch {
      toast.error('Clear failed');
    }
  };

  const addMainGroup = () => {
    setDraft((d) => ({
      ...d,
      appendGroups: [
        ...(d.appendGroups ?? []),
        {
          slug: 'new-range',
          label: 'New range',
          icon: 'Squares2X2Icon',
          sections: [
            {
              slug: 'new-area',
              label: 'New area',
              categories: [{ slug: 'new-type', label: 'New module type' }],
            },
          ],
        },
      ],
    }));
  };

  const removeAppendAt = (idx: number) => {
    setDraft((d) => ({
      ...d,
      appendGroups: (d.appendGroups ?? []).filter((_, i) => i !== idx),
    }));
  };

  const updateAppendGroup = (idx: number, patch: Partial<CatalogGroup>) => {
    setDraft((d) => {
      const ag = [...(d.appendGroups ?? [])];
      const cur = ag[idx];
      if (!cur) return d;
      ag[idx] = { ...cur, ...patch };
      return { ...d, appendGroups: ag };
    });
  };

  const updateAppendSection = (gIdx: number, sIdx: number, patch: Partial<CatalogSection>) => {
    setDraft((d) => {
      const ag = [...(d.appendGroups ?? [])];
      const g = ag[gIdx];
      if (!g) return d;
      const sections = g.sections.map((s, i) => (i === sIdx ? { ...s, ...patch } : s));
      ag[gIdx] = { ...g, sections };
      return { ...d, appendGroups: ag };
    });
  };

  const updateAppendLeaf = (
    gIdx: number,
    sIdx: number,
    cIdx: number,
    patch: Partial<{ slug: string; label: string }>
  ) => {
    setDraft((d) => {
      const ag = [...(d.appendGroups ?? [])];
      const g = ag[gIdx];
      if (!g) return d;
      const sections = g.sections.map((s, si) => {
        if (si !== sIdx) return s;
        const categories = s.categories.map((c, ci) => (ci === cIdx ? { ...c, ...patch } : c));
        return { ...s, categories };
      });
      ag[gIdx] = { ...g, sections };
      return { ...d, appendGroups: ag };
    });
  };

  const addAppendLeaf = (gIdx: number, sIdx: number) => {
    setDraft((d) => {
      const ag = [...(d.appendGroups ?? [])];
      const g = ag[gIdx];
      if (!g) return d;
      const sections = g.sections.map((s, si) =>
        si === sIdx
          ? { ...s, categories: [...s.categories, { slug: 'new-type', label: 'Type' }] }
          : s
      );
      ag[gIdx] = { ...g, sections };
      return { ...d, appendGroups: ag };
    });
  };

  const addAppendSection = (gIdx: number) => {
    setDraft((d) => {
      const ag = [...(d.appendGroups ?? [])];
      const g = ag[gIdx];
      if (!g) return d;
      ag[gIdx] = {
        ...g,
        sections: [
          ...g.sections,
          { slug: 'new-area', label: 'New area', categories: [{ slug: 'new-type', label: 'Type' }] },
        ],
      };
      return { ...d, appendGroups: ag };
    });
  };

  const removeAppendSection = (gIdx: number, sIdx: number) => {
    setDraft((d) => {
      const ag = [...(d.appendGroups ?? [])];
      const g = ag[gIdx];
      if (!g) return d;
      ag[gIdx] = { ...g, sections: g.sections.filter((_, i) => i !== sIdx) };
      return { ...d, appendGroups: ag };
    });
  };

  const removeAppendLeaf = (gIdx: number, sIdx: number, cIdx: number) => {
    setDraft((d) => {
      const ag = [...(d.appendGroups ?? [])];
      const g = ag[gIdx];
      if (!g) return d;
      const sections = g.sections.map((s, si) =>
        si === sIdx ? { ...s, categories: s.categories.filter((_, i) => i !== cIdx) } : s
      );
      ag[gIdx] = { ...g, sections };
      return { ...d, appendGroups: ag };
    });
  };

  const removeExtendSection = (gi: number, si: number) => {
    setDraft((d) => {
      const eg = [...(d.extendGroups ?? [])];
      const cur = eg[gi];
      if (!cur) return d;
      const next = (cur.appendSections ?? []).filter((_, i) => i !== si);
      if (next.length === 0) {
        eg.splice(gi, 1);
      } else {
        eg[gi] = { ...cur, appendSections: next };
      }
      return { ...d, extendGroups: eg };
    });
  };

  const removeExtendLeaf = (gi: number, si: number, ci: number) => {
    setDraft((d) => {
      const eg = [...(d.extendGroups ?? [])];
      const cur = eg[gi];
      if (!cur) return d;
      const sections = (cur.appendSections ?? []).map((s, idx) =>
        idx === si ? { ...s, categories: s.categories.filter((_, i) => i !== ci) } : s
      );
      // Drop sections that lose their last leaf, drop the whole extend if the
      // group becomes empty (server schema requires min(1) categories per section).
      const trimmed = sections.filter((s) => s.categories.length > 0);
      if (trimmed.length === 0) {
        eg.splice(gi, 1);
      } else {
        eg[gi] = { ...cur, appendSections: trimmed };
      }
      return { ...d, extendGroups: eg };
    });
  };

  const pushExtend = () => {
    if (!extGroup.trim()) {
      toast.error('Choose a main tab');
      return;
    }
    const secSlug = slugify(extSecSlug);
    const leafSlug = slugify(extLeafSlug);
    if (!secSlug || !extSecLabel.trim()) {
      toast.error('Enter area slug and label (slug: a-z, 0-9, "-", "_")');
      return;
    }
    if (!leafSlug || !extLeafLabel.trim()) {
      toast.error('Enter module type slug and label (slug: a-z, 0-9, "-", "_")');
      return;
    }
    const section: CatalogSection = {
      slug: secSlug,
      label: extSecLabel.trim(),
      categories: [{ slug: leafSlug, label: extLeafLabel.trim() }],
    };
    setDraft((d) => addExtendSection(d, extGroup.trim(), section));
    setExtSecSlug('');
    setExtSecLabel('');
    setExtLeafSlug('');
    setExtLeafLabel('');
    toast.success('Section queued — click Save to apply');
  };

  return (
    <div className="shrink-0 border-b border-[color:var(--border)] bg-[color:var(--muted)]/15">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]/40"
      >
        {open ? <ChevronDownIcon className="size-3.5 shrink-0" /> : <ChevronRightIcon className="size-3.5 shrink-0" />}
        Custom catalog structure
      </button>
      {open && (
        <div className="px-3 pb-2 space-y-1.5 text-[11px]">
          {taxQ.isError && (
            <p className="text-amber-700 dark:text-amber-400 text-[10px]">
              Could not load taxonomy. Built-in categories still work.
            </p>
          )}

          {/* Compact toolbar — primary actions in one row */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={put.isPending || taxQ.isLoading}
              className="rounded bg-[color:var(--primary)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--primary-foreground)] disabled:opacity-50"
            >
              {put.isPending ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddArea((v) => !v)}
              className="inline-flex items-center gap-0.5 rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
              title="Add area under an existing tab"
            >
              <PlusIcon className="size-3" /> Area
            </button>
            <button
              type="button"
              onClick={addMainGroup}
              className="inline-flex items-center gap-0.5 rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
              title="Add a new top-level tab"
            >
              <PlusIcon className="size-3" /> Tab
            </button>
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowHelp((v) => !v)}
                className="p-0.5 rounded text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]"
                title="Help"
              >
                <QuestionMarkCircleIcon className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void onClear()}
                disabled={put.isPending}
                className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[9px] text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                Reset
              </button>
            </div>
          </div>

          {showHelp && (
            <p className="text-[9px] text-[color:var(--muted-foreground)] leading-snug rounded bg-[color:var(--muted)]/30 px-2 py-1">
              Shared across every organization. Slugs use lowercase letters, digits, <code>-</code> or <code>_</code>{' '}
              and must match the <em>category</em> set on uploaded SKUs.
            </p>
          )}

          {/* Collapsible "add area to existing tab" — single inline row */}
          {showAddArea && (
            <div className="rounded border border-dashed border-[color:var(--border)] p-1.5 space-y-1">
              <div className="grid grid-cols-[1fr,1fr,1fr,auto] gap-1 items-end">
                <select
                  value={extGroup}
                  onChange={(e) => setExtGroup(e.target.value)}
                  className="ws-input h-7 text-[11px] min-w-0"
                  title="Main tab"
                >
                  <option value="">Tab…</option>
                  {groupOptions.map((o) => (
                    <option key={o.slug} value={o.slug}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <Field label="" value={extSecLabel} onChange={setExtSecLabel} ph="Area name" />
                <Field label="" value={extLeafLabel} onChange={setExtLeafLabel} ph="Module type" />
                <button
                  type="button"
                  onClick={() => {
                    if (!extSecSlug && extSecLabel) setExtSecSlug(slugify(extSecLabel));
                    if (!extLeafSlug && extLeafLabel) setExtLeafSlug(slugify(extLeafLabel));
                    pushExtend();
                  }}
                  className="h-7 rounded bg-[color:var(--primary)] px-2 text-[10px] font-medium text-[color:var(--primary-foreground)]"
                >
                  Add
                </button>
              </div>
              <div className="grid grid-cols-[1fr,1fr,1fr,auto] gap-1">
                <span className="text-[8px] text-[color:var(--muted-foreground)] px-1">Tab</span>
                <Field label="" value={extSecSlug} onChange={setExtSecSlug} ph="area-slug (auto)" />
                <Field label="" value={extLeafSlug} onChange={setExtLeafSlug} ph="type-slug (auto)" />
                <span />
              </div>
            </div>
          )}

          {/* Custom main tabs — collapsed to header rows by default */}
          {(draft.appendGroups ?? []).length > 0 && (
            <div className="space-y-1">
              {(draft.appendGroups ?? []).map((g, gi) => {
                const expanded = !!expandedTabs[gi];
                const summary = `${g.sections.length} area${g.sections.length === 1 ? '' : 's'}, ${g.sections.reduce(
                  (n, s) => n + s.categories.length,
                  0
                )} type${g.sections.reduce((n, s) => n + s.categories.length, 0) === 1 ? '' : 's'}`;
                return (
                  <div
                    key={gi}
                    className="rounded border border-[color:var(--border)] bg-[color:var(--card)]"
                  >
                    <div className="flex items-center gap-1 px-1.5 py-1">
                      <button
                        type="button"
                        onClick={() => toggleTab(gi)}
                        className="p-0.5 text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] rounded"
                      >
                        {expanded ? (
                          <ChevronDownIcon className="size-3" />
                        ) : (
                          <ChevronRightIcon className="size-3" />
                        )}
                      </button>
                      <span className="text-[10px] font-medium truncate">{g.label || '(unnamed)'}</span>
                      <span className="text-[9px] text-[color:var(--muted-foreground)] truncate">
                        {g.slug} · {summary}
                      </span>
                      {(() => {
                        const inUse = isGroupInUse(g);
                        return (
                          <button
                            type="button"
                            title={inUse ? 'Cannot delete — modules use a category in this tab' : 'Remove tab'}
                            disabled={inUse}
                            onClick={() => removeAppendAt(gi)}
                            className="ml-auto shrink-0 p-1 rounded text-red-600 hover:bg-red-500/10 disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <TrashIcon className="size-3" />
                          </button>
                        );
                      })()}
                    </div>
                    {expanded && (
                      <div className="px-2 pb-1.5 space-y-1.5">
                        <div className="grid grid-cols-2 gap-1">
                          <Field
                            label="Tab slug"
                            value={g.slug}
                            onChange={(v) => updateAppendGroup(gi, { slug: v })}
                          />
                          <Field
                            label="Tab label"
                            value={g.label}
                            onChange={(v) => updateAppendGroup(gi, { label: v })}
                          />
                        </div>
                        {g.sections.map((s, si) => {
                          const sectionInUse = isSectionInUse(s);
                          return (
                            <div key={si} className="pl-1.5 border-l border-[color:var(--border)] space-y-1">
                              <div className="flex items-end gap-1">
                                <div className="grid grid-cols-2 gap-1 flex-1 min-w-0">
                                  <Field
                                    label="Area slug"
                                    value={s.slug}
                                    onChange={(v) => updateAppendSection(gi, si, { slug: v })}
                                  />
                                  <Field
                                    label="Area label"
                                    value={s.label}
                                    onChange={(v) => updateAppendSection(gi, si, { label: v })}
                                  />
                                </div>
                                <button
                                  type="button"
                                  title={sectionInUse ? 'Cannot delete — modules use a category in this area' : 'Remove area'}
                                  disabled={sectionInUse}
                                  onClick={() => removeAppendSection(gi, si)}
                                  className="shrink-0 p-1 rounded text-red-600 hover:bg-red-500/10 disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                  <TrashIcon className="size-3" />
                                </button>
                              </div>
                              {s.categories.map((c, ci) => {
                                const leafInUse = isLeafInUse(c.slug);
                                return (
                                  <div key={ci} className="flex items-end gap-1">
                                    <div className="grid grid-cols-2 gap-1 flex-1 min-w-0">
                                      <Field
                                        label="Type slug"
                                        value={c.slug}
                                        onChange={(v) => updateAppendLeaf(gi, si, ci, { slug: v })}
                                      />
                                      <Field
                                        label="Type label"
                                        value={c.label}
                                        onChange={(v) => updateAppendLeaf(gi, si, ci, { label: v })}
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      title={leafInUse ? 'Cannot delete — modules use this type' : 'Remove module type'}
                                      disabled={leafInUse}
                                      onClick={() => removeAppendLeaf(gi, si, ci)}
                                      className="shrink-0 p-1 rounded text-red-600 hover:bg-red-500/10 disabled:opacity-30 disabled:cursor-not-allowed"
                                    >
                                      <TrashIcon className="size-3" />
                                    </button>
                                  </div>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() => addAppendLeaf(gi, si)}
                                className="text-[9px] text-[color:var(--primary)] hover:underline"
                              >
                                + Module type
                              </button>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => addAppendSection(gi)}
                          className="text-[9px] text-[color:var(--primary)] hover:underline"
                        >
                          + Area under this tab
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {(draft.extendGroups ?? []).length > 0 && (
            <div className="space-y-1">
              <div className="text-[9px] uppercase text-[color:var(--muted-foreground)]">
                Custom areas under built-in tabs
              </div>
              {(draft.extendGroups ?? []).map((eg, i) => (
                <div key={i} className="space-y-0.5">
                  {(eg.appendSections ?? []).map((s, si) => {
                    const saved = isSectionSaved(eg.groupSlug, s.slug);
                    const sectionInUse = isSectionInUse(s);
                    return (
                      <div
                        key={`${eg.groupSlug}:${s.slug}`}
                        className="space-y-0.5 bg-[color:var(--muted)]/30 rounded px-2 py-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="truncate flex items-center gap-1.5">
                            <span
                              className={`inline-block rounded px-1 text-[8px] uppercase tracking-wider ${
                                saved
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {saved ? 'saved' : 'unsaved'}
                            </span>
                            <span className="font-medium">{eg.groupSlug}</span>
                            <span>→</span>
                            <span>
                              {s.label}{' '}
                              <span className="text-[color:var(--muted-foreground)]">({s.slug})</span>
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => removeExtendSection(i, si)}
                            disabled={sectionInUse}
                            className="shrink-0 text-red-600 p-0.5 disabled:opacity-30 disabled:cursor-not-allowed"
                            title={
                              sectionInUse
                                ? 'Cannot delete — modules use a category in this area'
                                : 'Remove area (click Save to persist removal)'
                            }
                          >
                            <TrashIcon className="size-3" />
                          </button>
                        </div>
                        <div className="pl-4 flex flex-wrap items-center gap-1">
                          {s.categories.map((c, ci) => {
                            const leafInUse = isLeafInUse(c.slug);
                            return (
                              <span
                                key={c.slug}
                                className="inline-flex items-center gap-0.5 rounded bg-[color:var(--card)] border border-[color:var(--border)] px-1 py-px text-[9px]"
                                title={c.slug}
                              >
                                {c.label}
                                <button
                                  type="button"
                                  onClick={() => removeExtendLeaf(i, si, ci)}
                                  disabled={leafInUse}
                                  className="text-red-600 disabled:opacity-30 disabled:cursor-not-allowed"
                                  title={
                                    leafInUse
                                      ? 'Cannot delete — modules use this type'
                                      : 'Remove module type'
                                  }
                                >
                                  <TrashIcon className="size-2.5" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  ph,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  ph?: string;
}) {
  const isSlug = /slug/i.test(label);
  const invalid = isSlug && value.length > 0 && !SLUG_RX.test(value);
  return (
    <label className="flex flex-col gap-0.5 min-w-0">
      {label && (
        <span className="text-[8px] text-[color:var(--muted-foreground)]">{label}</span>
      )}
      <input
        value={value}
        onChange={(e) => onChange(isSlug ? e.target.value.toLowerCase().replace(/\s+/g, '-') : e.target.value)}
        onBlur={() => {
          if (isSlug && value) onChange(slugify(value));
        }}
        placeholder={ph}
        className={`ws-input h-7 text-[11px] w-full min-w-0 ${
          invalid ? 'border-red-500 focus:border-red-500' : ''
        }`}
        title={isSlug ? 'lowercase a-z, 0-9, "-" or "_"; must start with a letter or digit' : undefined}
      />
    </label>
  );
}
