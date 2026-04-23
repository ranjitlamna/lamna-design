import { useState } from 'react';
import { toast } from 'sonner';
import {
  useDesignTemplates,
  useCreateDesignTemplate,
  useDeleteDesignTemplate,
  useCloneDesignTemplate,
} from '../../../hooks/useDesignTemplates';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';

/**
 * First-class Design Templates manager. Lists every template the org has
 * stashed, lets the designer save the *current* design as a new template,
 * and clones an existing template into a brand-new design.
 *
 * Backed by the `/v1/design-templates` REST surface added in 2026-05-07.
 */
export function DesignTemplatesPanel() {
  const designId = useOptionalDesignId();
  const designName = useDesignStore((s) => s.state.designName);
  const templates = useDesignTemplates();
  const createT = useCreateDesignTemplate();
  const cloneT = useCloneDesignTemplate();
  const removeT = useDeleteDesignTemplate();
  const setPanelVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const [draftName, setDraftName] = useState('');
  const [draftDescription, setDraftDescription] = useState('');

  const onSaveAsTemplate = async () => {
    if (!designId) {
      toast.error('Save the design first.');
      return;
    }
    const name = (draftName || `${designName} template`).trim();
    if (!name) {
      toast.error('Template name required.');
      return;
    }
    try {
      await createT.mutateAsync({
        sourceDesignId: designId,
        name,
        description: draftDescription || undefined,
      });
      setDraftName('');
      setDraftDescription('');
      toast.success(`Saved "${name}" as a template.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save template');
    }
  };

  const onClone = async (id: string, name: string) => {
    try {
      const created = await cloneT.mutateAsync({ id, name: `${name} (copy)` });
      toast.success(`Created design "${created.name}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Clone failed');
    }
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold">Design templates</div>
        <button
          type="button"
          className="text-[10px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] underline"
          onClick={() => {
            setPanelVisible('history', true);
            setPanelVisible('design-templates', false);
          }}
        >
          Version history →
        </button>
      </div>

      <section className="rounded-md border border-[color:var(--border)] p-2 space-y-1.5">
        <header className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Save current design as template
        </header>
        <input
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          placeholder={`${designName} template`}
          className="ws-input w-full text-[11px]"
        />
        <textarea
          value={draftDescription}
          onChange={(e) => setDraftDescription(e.target.value)}
          placeholder="Describe what this template is good for…"
          rows={2}
          className="ws-input w-full text-[11px]"
        />
        <button
          type="button"
          onClick={onSaveAsTemplate}
          disabled={!designId || createT.isPending}
          className="w-full inline-flex items-center justify-center rounded-md bg-[color:var(--primary)] text-[color:var(--primary-foreground)] px-2 py-1.5 disabled:opacity-50"
        >
          {createT.isPending ? 'Saving…' : 'Save as template'}
        </button>
      </section>

      <section className="space-y-1.5">
        <header className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Available templates
        </header>
        {templates.isLoading && <p className="text-[10px] text-[color:var(--muted-foreground)]">Loading…</p>}
        {templates.data && templates.data.length === 0 && (
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            None yet. Save a starting layout above and it shows up here for everyone in your org.
          </p>
        )}
        {(templates.data ?? []).map((t) => (
          <div
            key={t.id}
            className="rounded-md border border-[color:var(--border)] p-2 flex flex-col gap-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold truncate">{t.name}</div>
                {t.description && (
                  <div className="text-[10px] text-[color:var(--muted-foreground)] line-clamp-2">{t.description}</div>
                )}
                <div className="text-[10px] text-[color:var(--muted-foreground)]">
                  Updated {new Date(t.updatedAt).toLocaleDateString()}
                </div>
              </div>
              {t.thumbnailUrl && (
                <img src={t.thumbnailUrl} alt="" className="size-12 rounded object-cover bg-[color:var(--muted)]" />
              )}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onClone(t.id, t.name)}
                disabled={cloneT.isPending}
                className="flex-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)]"
              >
                Use as starter
              </button>
              <button
                type="button"
                onClick={() => removeT.mutate(t.id)}
                disabled={removeT.isPending}
                className="rounded-md border border-red-500/40 text-red-700 px-2 py-1 text-[11px] hover:bg-red-500/10"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
