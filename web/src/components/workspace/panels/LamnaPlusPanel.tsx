import { toast } from 'sonner';
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  LinkIcon,
  ArrowUpOnSquareIcon,
  CloudArrowUpIcon,
  CloudIcon,
} from '@heroicons/react/24/outline';
import { useOptionalDesignId } from '../dock/DesignContext';
import {
  useLpProjects,
  useLpDesignLinks,
  useLpSyncStatus,
  useLpRetryFailed,
  useLinkDesignToLpProject,
  usePushDesignCutlist,
} from '../../../hooks/useLamnaPlus';

/**
 * Post-inversion LamnaPlus panel.
 *
 * The heavy lifting (cutlist push, material mapping) is now done live by the
 * sync engine, so this panel collapses to two responsibilities:
 *
 *   1. Pick the LamnaPlus project this design belongs to.
 *   2. Show the live sync status (pending / failed / done) and offer a "retry
 *      failed" button. The status pill in the top ribbon is the always-visible
 *      surface; this panel is the troubleshooting view.
 *
 * The legacy "Push to LamnaPlus" CTA stays accessible behind a debug toggle
 * for manual re-pushes during the transition.
 */
export function LamnaPlusPanel() {
  const designId = useOptionalDesignId();
  if (!designId) {
    return (
      <p className="p-4 text-xs text-[color:var(--muted-foreground)]">
        Open a design to see its LamnaPlus sync status.
      </p>
    );
  }
  return <LamnaPlusPanelInner designId={designId} />;
}

const DEBUG_LEGACY_PUSH =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('debugLegacyPush') === '1';

function LamnaPlusPanelInner({ designId }: { designId: string }) {
  const linksQ = useLpDesignLinks(designId);
  const projectsQ = useLpProjects();
  const statusQ = useLpSyncStatus();
  const retry = useLpRetryFailed();
  const linkProject = useLinkDesignToLpProject(designId);
  const legacyPush = usePushDesignCutlist(designId);

  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;
  const status = statusQ.data;
  const lastSync = linksQ.data?.design?.lamnaPlusLastSyncAt
    ? new Date(linksQ.data.design.lamnaPlusLastSyncAt)
    : null;

  const onLink = async (value: string) => {
    const v = value ? Number(value) : null;
    try {
      await linkProject.mutateAsync(v);
      toast.success(v ? 'Linked to LamnaPlus project' : 'Unlinked from LamnaPlus');
    } catch {
      toast.error('Failed to update link');
    }
  };

  const onRetry = async () => {
    try {
      const res = await retry.mutateAsync();
      toast.success(`Retrying ${res.retried} item(s)`);
    } catch {
      toast.error('Failed to schedule retry');
    }
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <LinkIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
        <span className="font-semibold">LamnaPlus</span>
        {lastSync && (
          <span className="ml-auto text-[10px] text-[color:var(--muted-foreground)]">
            last sync {lastSync.toLocaleTimeString()}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-4">
        {/* 1. Project link */}
        <Section
          step={1}
          title="Project"
          done={!!lpProjectId}
          desc="Pick the LamnaPlus project this design syncs into. Spaces, modules, and cutlists land under this project."
        >
          <select
            className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-xs"
            value={lpProjectId != null ? String(lpProjectId) : ''}
            disabled={projectsQ.isLoading || linkProject.isPending}
            onChange={(e) => void onLink(e.target.value)}
          >
            <option value="">— Not linked —</option>
            {lpProjectId != null && !(projectsQ.data ?? []).some((p) => p.id === lpProjectId) ? (
              <option value={String(lpProjectId)}>Linked project #{lpProjectId}</option>
            ) : null}
            {(projectsQ.data ?? []).map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name} (#{p.id})
              </option>
            ))}
          </select>
        </Section>

        {/* 2. Live sync */}
        <Section
          step={2}
          title="Live sync"
          done={!!lpProjectId && (status?.failed ?? 0) === 0 && (status?.pending ?? 0) === 0}
          desc="Changes propagate to LamnaPlus automatically. Failures queue silently and back off; you can retry them here."
          locked={!lpProjectId}
        >
          <div className="grid grid-cols-3 gap-1.5 mb-2">
            <Stat label="Pending" value={status?.pending ?? 0} tone="muted" />
            <Stat label="Inflight" value={status?.inflight ?? 0} tone="info" />
            <Stat label="Failed" value={status?.failed ?? 0} tone={(status?.failed ?? 0) > 0 ? 'danger' : 'muted'} />
          </div>
          {status?.lastError && (
            <div className="mb-2 rounded border border-rose-500/30 bg-rose-500/5 px-2 py-1 text-[10px] text-rose-700">
              <div className="font-mono">{status.lastError.kind}</div>
              <div className="truncate" title={status.lastError.message}>
                {status.lastError.message}
              </div>
              <div className="text-[9px] opacity-60">
                {new Date(status.lastError.at).toLocaleTimeString()}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onRetry}
            disabled={(status?.failed ?? 0) === 0 || retry.isPending}
            className="w-full inline-flex items-center justify-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-xs hover:bg-[color:var(--muted)] disabled:opacity-50"
          >
            {retry.isPending ? (
              <ArrowPathIcon className="size-3.5 animate-spin" />
            ) : (
              <CloudArrowUpIcon className="size-3.5" />
            )}
            Retry failed
          </button>
        </Section>

        {/* 3. Linked entity counts */}
        <Section
          step={3}
          title="Linked entities"
          done={!!lpProjectId}
          desc="Spaces, modules, and cutlists this design has mirrored into LamnaPlus."
          locked={!lpProjectId}
        >
          <div className="grid grid-cols-3 gap-1.5">
            <Stat label="Spaces" value={linksQ.data?.spaceLinks?.length ?? 0} tone="info" />
            <Stat label="Modules" value={linksQ.data?.moduleLinks?.length ?? 0} tone="info" />
            <Stat label="Cutlists" value={linksQ.data?.cutlistLinks?.length ?? 0} tone="info" />
          </div>
        </Section>

        {/* Debug-only legacy push */}
        {DEBUG_LEGACY_PUSH && (
          <details className="rounded-md border border-dashed border-[color:var(--border)] p-2">
            <summary className="cursor-pointer text-[10px] font-mono text-[color:var(--muted-foreground)]">
              Debug · legacy push
            </summary>
            <p className="mt-1.5 text-[10px] text-[color:var(--muted-foreground)]">
              Forces a one-shot cutlist push using the legacy material-mapping
              flow. Useful only when the live sync is wedged.
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await legacyPush.mutateAsync({});
                  toast.success(`Pushed ${res.panelCount} panels`);
                } catch (err) {
                   
                  toast.error(`Push failed: ${(err as any)?.message ?? 'unknown'}`);
                }
              }}
              disabled={legacyPush.isPending}
              className="mt-2 w-full inline-flex items-center justify-center gap-1 rounded-md bg-[color:var(--primary)] px-2 py-1 text-[10px] font-medium text-[color:var(--primary-foreground)] disabled:opacity-50"
            >
              <ArrowUpOnSquareIcon className="size-3" />
              {legacyPush.isPending ? 'Pushing…' : 'Push cutlist (legacy)'}
            </button>
          </details>
        )}
      </div>

      <div className="border-t border-[color:var(--border)] px-3 py-1.5 text-[10px] text-[color:var(--muted-foreground)] flex items-center gap-1">
        <CloudIcon className="size-3" />
        Auto-sync · debounced 300 ms (structure) / 800 ms (cutlist)
      </div>
    </div>
  );
}

interface SectionProps {
  step: number;
  title: string;
  desc: string;
  done: boolean;
  locked?: boolean;
  children: React.ReactNode;
}

function Section({ step, title, desc, done, locked, children }: SectionProps) {
  return (
    <section className={locked ? 'opacity-50 pointer-events-none' : ''}>
      <header className="flex items-center gap-1.5 mb-1">
        {done ? (
          <CheckCircleIcon className="size-3.5 text-emerald-500" />
        ) : (
          <ExclamationTriangleIcon className="size-3.5 text-amber-500" />
        )}
        <span className="font-semibold">
          {step}. {title}
        </span>
      </header>
      <p className="text-[10px] text-[color:var(--muted-foreground)] mb-1.5">{desc}</p>
      {children}
    </section>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'muted' | 'info' | 'danger';
}) {
  const toneClass =
    tone === 'danger'
      ? 'border-rose-500/30 bg-rose-500/5 text-rose-700'
      : tone === 'info'
        ? 'border-sky-500/30 bg-sky-500/5 text-sky-700'
        : 'border-[color:var(--border)] bg-[color:var(--muted)] text-[color:var(--muted-foreground)]';
  return (
    <div className={`rounded-md border px-2 py-1 ${toneClass}`}>
      <div className="text-base font-semibold leading-none">{value}</div>
      <div className="text-[9px] uppercase tracking-wide opacity-70">{label}</div>
    </div>
  );
}
