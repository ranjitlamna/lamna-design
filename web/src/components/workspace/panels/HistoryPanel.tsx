import { useState } from 'react';
import { toast } from 'sonner';
import { ClockIcon, ArrowUturnLeftIcon, DocumentDuplicateIcon, ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import {
  useDesignVersions,
  useDesignVersionDiff,
  useRestoreDesignVersion,
} from '../../../hooks/useDesigns';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { useOptionalDesignId } from '../dock/DesignContext';

/**
 * Lists immutable {@link DesignVersion}s on the server. Restore creates a new
 * revision (non-destructive). T-W8b: compare two versions via server diff.
 */
export function HistoryPanel() {
  const designId = useOptionalDesignId();
  const versions = useDesignVersions(designId ?? null);
  const restore = useRestoreDesignVersion();
  const hydrate = useDesignStore((s) => s.hydrateFromServer);
  const setPanelVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const [compareFromId, setCompareFromId] = useState<string | null>(null);
  const items = versions.data ?? [];
  const latestId = items[0]?.id ?? null;
  const diff = useDesignVersionDiff(
    designId,
    compareFromId,
    !!designId && compareFromId && latestId && compareFromId !== latestId ? latestId : null
  );

  if (!designId) {
    return (
      <p className="p-4 text-xs text-[color:var(--muted-foreground)]">
        Open a design to see version history.
      </p>
    );
  }

  const onRestore = async (versionId: string) => {
    try {
      const updated = await restore.mutateAsync({ designId, versionId });
      hydrate(updated.state, updated.currentRevision);
      toast.success(`Restored to version ${updated.currentRevision}`);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      toast.error(status === 423 ? 'Unlock the file before restoring a version.' : 'Restore failed');
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2 flex-wrap">
        <ClockIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
        <span className="text-xs font-semibold">Version history</span>
        <span className="ml-auto text-[10px] text-[color:var(--muted-foreground)]">
          {items.length} versions
        </span>
        <button
          type="button"
          className="w-full sm:w-auto sm:ml-0 inline-flex items-center justify-center gap-1 rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]"
          onClick={() => {
            setPanelVisible('design-templates', true);
            setPanelVisible('history', false);
          }}
        >
          <DocumentDuplicateIcon className="size-3" />
          Design templates
        </button>
      </div>

      {compareFromId ? (
        <div className="border-b border-[color:var(--border)] px-3 py-2 space-y-1 text-[10px]">
          <div className="flex items-center gap-1 font-medium">
            <ArrowsRightLeftIcon className="size-3.5" />
            Compare to latest (v{items[0]?.revision ?? '?'})
          </div>
          {diff.isLoading ? (
            <p className="text-[color:var(--muted-foreground)]">Computing diff…</p>
          ) : diff.data ? (
            <div className="space-y-0.5 text-[color:var(--muted-foreground)]">
              <p>{diff.data.summary}</p>
              <p>
                Modules +{diff.data.modulesAdded.length} / −{diff.data.modulesRemoved.length} / ~{diff.data.modulesChanged.length}
              </p>
              <p>
                Quote {diff.data.quoteTotalA.toFixed(0)} → {diff.data.quoteTotalB.toFixed(0)} (Δ{' '}
                {diff.data.quoteTotalDelta >= 0 ? '+' : ''}
                {diff.data.quoteTotalDelta.toFixed(0)})
              </p>
              {(diff.data.modulesChanged.length > 0 || diff.data.modulesAdded.length > 0) && (
                <p className="break-all">
                  Ids: {[...diff.data.modulesAdded, ...diff.data.modulesChanged].slice(0, 12).join(', ')}
                  {[...diff.data.modulesAdded, ...diff.data.modulesChanged].length > 12 ? '…' : ''}
                </p>
              )}
            </div>
          ) : (
            <p className="text-amber-700 dark:text-amber-300">Pick another row as “from” or wait for versions to load.</p>
          )}
          <button
            type="button"
            className="text-[10px] underline text-[color:var(--muted-foreground)]"
            onClick={() => setCompareFromId(null)}
          >
            Clear compare
          </button>
        </div>
      ) : null}

      <div className="flex-1 overflow-auto">
        {versions.isLoading ? (
          <p className="p-3 text-xs text-[color:var(--muted-foreground)]">Loading…</p>
        ) : items.length === 0 ? (
          <p className="p-3 text-xs text-[color:var(--muted-foreground)]">
            No history yet — saves create new versions.
          </p>
        ) : (
          <ul className="divide-y divide-[color:var(--border)]">
            {items.map((v) => (
              <li key={v.id} className="px-3 py-2 hover:bg-[color:var(--muted)] flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-medium tabular-nums">v{v.revision}</span>
                      {v.versionLabel ? (
                        <span className="text-[11px] font-semibold text-[color:var(--foreground)] truncate max-w-[10rem]">
                          {v.versionLabel}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[color:var(--muted-foreground)]">auto</span>
                      )}
                    </div>
                    {v.message ? (
                      <div className="text-[10px] text-[color:var(--muted-foreground)] truncate">{v.message}</div>
                    ) : null}
                    <div className="text-[10px] text-[color:var(--muted-foreground)]">
                      {new Date(v.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestore(v.id)}
                      disabled={restore.isPending}
                      className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)] disabled:opacity-50"
                      title="Restore this version"
                    >
                      <ArrowUturnLeftIcon className="size-3" />
                      Restore
                    </button>
                    {items.length > 1 && v.id !== items[0]?.id ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)]"
                        title="Compare this version to the latest revision"
                        onClick={() => {
                          setCompareFromId(v.id);
                        }}
                      >
                        <ArrowsRightLeftIcon className="size-3" />
                        Compare to…
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
