import { useEffect, useState } from 'react';
import { CubeTransparentIcon, DocumentDuplicateIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { Dialog, FormField, inputClass } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useDesignTemplates } from '../../hooks/useDesignTemplates';
import { blankRoomPlanLabel } from '../../services/mock-data';

interface Props {
  open: boolean;
  onClose: () => void;
  projectName: string;
  onSubmit: (input: { name: string; templateId?: string }) => Promise<void> | void;
  submitting?: boolean;
}

/**
 * Two-step new-design dialog.
 *
 *   1. **Source picker** — blank or a saved design template.
 *   2. **Name** — same as before, with the chosen template displayed.
 *
 * Closing a parity gap with Infurnia ("start a new design from a
 * template") that previously required users to discover the templates
 * panel inside the workspace and hit "Clone" — invisible from the
 * project list view.
 */
export function NewDesignDialog({
  open,
  onClose,
  projectName,
  onSubmit,
  submitting,
}: Props) {
  const [step, setStep] = useState<'source' | 'name'>('source');
  const [templateId, setTemplateId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const templatesQ = useDesignTemplates();
  const blankPlanLabel = blankRoomPlanLabel();

  useEffect(() => {
    if (open) {
      setStep('source');
      setTemplateId(undefined);
      setName('Untitled');
      setError(null);
    }
  }, [open]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Design name is required.');
      return;
    }
    if (trimmed.length > 200) {
      setError('Keep it under 200 characters.');
      return;
    }
    setError(null);
    await onSubmit({ name: trimmed, templateId });
  };

  const pickedTemplate = templatesQ.data?.find((t) => t.id === templateId);

  return (
    <Dialog
      open={open}
      onClose={() => (submitting ? undefined : onClose())}
      eyebrow="Design"
      title="New design"
      description={`Inside ${projectName}.`}
      icon={<CubeTransparentIcon className="size-5" />}
      iconTone="primary"
      size="md"
      footer={
        step === 'source' ? (
          <>
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setStep('name')}>
              Continue
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={() => setStep('source')} disabled={submitting}>
              Back
            </Button>
            <Button variant="primary" onClick={() => void submit()} loading={submitting}>
              Create design
            </Button>
          </>
        )
      }
    >
      {step === 'source' ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setTemplateId(undefined)}
            className={`w-full flex items-start gap-3 rounded-lg border p-3 text-left transition ${
              templateId === undefined
                ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/5'
                : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]/40'
            }`}
          >
            <SparklesIcon className="size-5 text-[color:var(--primary)] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium">Blank design</p>
              <p className="text-xs text-[color:var(--muted-foreground)]">
                Empty {blankPlanLabel} room — build everything from scratch.
              </p>
            </div>
          </button>

          <div className="border-t border-[color:var(--border)] pt-3">
            <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-2">
              Start from template
            </p>
            {templatesQ.isLoading && (
              <p className="text-xs text-[color:var(--muted-foreground)]">Loading templates…</p>
            )}
            {templatesQ.data && templatesQ.data.length === 0 && (
              <p className="text-xs text-[color:var(--muted-foreground)]">
                No templates yet — open any design and use the
                <span className="font-medium"> Design templates</span> panel to save one.
              </p>
            )}
            {templatesQ.data && templatesQ.data.length > 0 && (
              <ul className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {templatesQ.data.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setTemplateId(t.id)}
                      className={`w-full flex items-start gap-3 rounded-lg border p-2.5 text-left transition ${
                        templateId === t.id
                          ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/5'
                          : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]/40'
                      }`}
                    >
                      {t.thumbnailUrl ? (
                        <img
                          src={t.thumbnailUrl}
                          alt=""
                          className="size-10 rounded object-cover bg-[color:var(--muted)] shrink-0"
                        />
                      ) : (
                        <div className="size-10 rounded bg-[color:var(--muted)] grid place-items-center shrink-0">
                          <DocumentDuplicateIcon className="size-4 text-[color:var(--muted-foreground)]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{t.name}</p>
                        {t.description && (
                          <p className="text-[11px] text-[color:var(--muted-foreground)] line-clamp-2">
                            {t.description}
                          </p>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-4"
        >
          {pickedTemplate && (
            <div className="flex items-center gap-2 rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/40 px-2.5 py-1.5 text-xs">
              <DocumentDuplicateIcon className="size-3.5 text-[color:var(--primary)]" />
              <span>
                Cloning from <span className="font-medium">{pickedTemplate.name}</span>
              </span>
            </div>
          )}
          <FormField
            label="Design name"
            htmlFor="design-name"
            hint="Shown across the canvas, BOQ, and version history."
            error={error ?? undefined}
          >
            <input
              id="design-name"
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Living room v1"
              className={inputClass}
              maxLength={200}
              disabled={submitting}
            />
          </FormField>
          {!pickedTemplate && (
            <div className="rounded-lg border border-[color:var(--border)]/60 bg-[color:var(--muted)]/30 p-3 text-xs text-[color:var(--muted-foreground)]">
              The empty floor plan starts at <span className="font-mono">{blankPlanLabel}</span>.
              You can rename and delete this design later from the workspace.
            </div>
          )}
        </form>
      )}
    </Dialog>
  );
}
