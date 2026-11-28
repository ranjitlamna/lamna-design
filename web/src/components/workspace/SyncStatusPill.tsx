/**
 * SyncStatusPill — surfaces LamnaPlus live-sync state in the topbar.
 * Hidden until a LamnaPlus project is linked (linking is done from the
 * LamnaPlus dock panel, not the header).
 *
 * States (in priority order):
 *   - "failed":   one or more outbox entries permanently failed → red.
 *   - "syncing":  one or more pending/inflight entries → amber, animated.
 *   - "synced":   no queue, last-sync timestamp recent → green.
 *   - "idle":     no queue, no recent sync → muted.
 */

import { useMemo } from 'react';
import {
  ArrowPathIcon,
  CheckCircleIcon,
  CloudArrowUpIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import {
  useLpDesignLinks,
  useLpMaterials,
  useLpRetryFailed,
  useLpSyncStatus,
} from '../../hooks/useLamnaPlus';
import { useWorkspaceStore } from '../../stores/workspace.store';

interface Props {
  designId: string;
}

export function SyncStatusPill({ designId }: Props) {
  const linksQ = useLpDesignLinks(designId);
  const statusQ = useLpSyncStatus({ refetchIntervalMs: 5000 });
  const retry = useLpRetryFailed();
  const setPanelVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const setPanelCollapsed = useWorkspaceStore((s) => s.setPanelCollapsed);

  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId ?? null;
  const materials = useLpMaterials(lpProjectId ? Number(lpProjectId) : null);
  const lastSyncAt = linksQ.data?.design?.lamnaPlusLastSyncAt;

  const view = useMemo(() => {
    if (!lpProjectId) return null;
    const s = statusQ.data;
    if (s && s.failed > 0) {
      return {
        kind: 'failed' as const,
        icon: ExclamationTriangleIcon,
        label: `${s.failed} failed${s.pending ? ` · ${s.pending} pending` : ''}`,
        color: 'text-red-700 bg-red-500/10 border-red-500/30 hover:bg-red-500/20',
        title:
          (s.lastError ? `${s.lastError.kind}: ${s.lastError.message}` : 'One or more sync writes failed.') +
          ' — click to retry',
      };
    }
    if (materials.isError || statusQ.isError) {
      return {
        kind: 'unavailable' as const, icon: ExclamationTriangleIcon,
        label: materials.isError ? 'Plus materials unavailable' : 'Plus sync status unavailable',
        color: 'text-amber-800 bg-amber-500/10 border-amber-500/30',
        title: materials.isError ? 'Project stock could not be loaded. Click to retry the material list.'
          : 'The sync status could not be checked. Click to retry.',
      };
    }
    if (materials.isPending || statusQ.isPending) {
      return { kind: 'syncing' as const, icon: ArrowPathIcon, label: 'Checking LamnaPlus',
        color: 'text-[color:var(--muted-foreground)] border-[color:var(--border)]', title: 'Checking project materials and sync status' };
    }
    if (s && (s.pending > 0 || s.inflight > 0)) {
      const total = s.pending + s.inflight;
      return {
        kind: 'syncing' as const,
        icon: ArrowPathIcon,
        label: `Syncing ${total}`,
        color: 'text-amber-700 bg-amber-500/10 border-amber-500/30',
        title: `${total} change${total === 1 ? '' : 's'} queued for LamnaPlus`,
      };
    }
    if (lastSyncAt) {
      return {
        kind: 'synced' as const,
        icon: CheckCircleIcon,
        label: `Synced ${formatRelative(lastSyncAt)}`,
        color: 'text-emerald-700 bg-emerald-500/10 border-emerald-500/30',
        title: `Last synced to LamnaPlus at ${new Date(lastSyncAt).toLocaleString()}`,
      };
    }
    return {
      kind: 'idle' as const,
      icon: CloudArrowUpIcon,
      label: 'LamnaPlus ready',
      color:
        'text-[color:var(--muted-foreground)] bg-[color:var(--muted)]/40 border-[color:var(--border)]',
      title: 'LamnaPlus linked. Sync runs automatically as you design.',
    };
  }, [lpProjectId, statusQ.data, statusQ.isError, statusQ.isPending, materials.isError, materials.isPending, lastSyncAt]);

  if (!view) return null;
  const v = view;

  const Icon = v.icon;
  const isAnimated = v.kind === 'syncing';

  function openLamnaPlusPanel() {
    setPanelVisible('lamnaplus', true);
    setPanelCollapsed('lamnaplus', false);
  }
  function onClick() {
    if (v.kind === 'unavailable') {
      if (materials.isError) void materials.refetch();
      if (statusQ.isError) void statusQ.refetch();
      return;
    }
    if (v.kind === 'failed') {
      retry.mutate();
      return;
    }
    openLamnaPlusPanel();
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={v.title}
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${v.color}`}
    >
      <Icon className={`size-3.5 ${isAnimated ? 'animate-spin' : ''}`} />
      <span className="hidden md:inline">{v.label}</span>
    </button>
  );
}

function formatRelative(iso: string): string {
  const dt = new Date(iso).getTime();
  const diff = Date.now() - dt;
  if (diff < 5_000) return 'just now';
  if (diff < 60_000) return `${Math.round(diff / 1000)}s ago`;
  if (diff < 3600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3600_000)}h ago`;
  return new Date(iso).toLocaleDateString();
}
