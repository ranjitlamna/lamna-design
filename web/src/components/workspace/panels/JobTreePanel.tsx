import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { generateCutlist, resolveWorkscopeRooms } from '@lamna/parametric';
import type { CutlistRow } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { boundsForModule } from '../../../lib/planBounds';
import { planEntityKey } from '../../../lib/planEntityHide';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useWorkOrders, useWorkOrderCoverage } from '../../../hooks/useWorkOrders';
import { usePublishToFactory } from '../../../hooks/usePublishToFactory';
import { moduleDisplayName } from '../../../lib/moduleDisplayName';

type JobNodeStatus = 'draft' | 'quoted' | 'pushed' | 'nested' | 'cut' | 'assembled';

const STATUS_TONE: Record<JobNodeStatus, string> = {
  draft: 'bg-zinc-200 text-zinc-700',
  quoted: 'bg-sky-100 text-sky-800',
  pushed: 'bg-amber-100 text-amber-900',
  nested: 'bg-violet-100 text-violet-900',
  cut: 'bg-emerald-100 text-emerald-900',
  assembled: 'bg-indigo-100 text-indigo-900',
};

function StatusChip({ status }: { status: JobNodeStatus }) {
  return (
    <span className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold uppercase ${STATUS_TONE[status]}`}>
      {status}
    </span>
  );
}

function panelRowKey(r: Pick<CutlistRow, 'panel' | 'length' | 'width' | 'thick' | 'material'>): string {
  return `${r.panel}|${r.length}|${r.width}|${r.thick}|${r.material}`;
}

function moduleCutRatio(parts: CutlistRow[], cutKeys: Set<string>): number {
  if (parts.length === 0) return 0;
  const keys = parts.map(panelRowKey);
  const cut = keys.filter((k) => cutKeys.has(k)).length;
  return cut / keys.length;
}

function resolveStatus(
  woState: string | undefined,
  cutRatio: number,
  hasWo: boolean
): JobNodeStatus {
  if (!hasWo) return 'draft';
  if (woState === 'shipped' || woState === 'dispatch' || woState === 'qc' || woState === 'assembly') return 'assembled';
  if (woState === 'edging' || woState === 'drilling' || cutRatio >= 1) return 'cut';
  if (cutRatio > 0) return 'cut';
  if (woState === 'cutting' || woState === 'draft') return 'pushed';
  return 'pushed';
}

/** CV-style job tree: design → rooms → modules → parts (B2.1). */
export function JobTreePanel() {
  const designId = useOptionalDesignId();
  const state = useDesignStore((s) => s.state);
  const orderRooms = useMemo(() => resolveWorkscopeRooms(state), [state]);
  const revision = useDesignStore((s) => s.revision);
  const [openRooms, setOpenRooms] = useState<Set<string>>(() => new Set(orderRooms.map((r) => r.id)));
  const [confirmOpen, setConfirmOpen] = useState(false);

  const woQ = useWorkOrders();
  const workOrder = useMemo(
    () =>
      designId
        ? woQ.data?.find(
            (w) =>
              w.designId === designId &&
              (w.pinnedDesignRevision == null || w.pinnedDesignRevision === revision)
          ) ?? woQ.data?.find((w) => w.designId === designId)
        : undefined,
    [designId, revision, woQ.data]
  );

  const coverageQ = useWorkOrderCoverage(workOrder?.id ?? null);
  const cutKeys = useMemo(
    () => new Set(coverageQ.data?.cutPanelKeys ?? []),
    [coverageQ.data?.cutPanelKeys]
  );
  const cutCount = coverageQ.data?.cutCount ?? 0;
  const totalPanels = coverageQ.data?.rowCount ?? 0;
  const cutRatio = totalPanels > 0 ? Math.min(1, cutCount / totalPanels) : 0;
  const rootStatus = resolveStatus(workOrder?.state, cutRatio, !!workOrder);

  const publish = usePublishToFactory(designId ?? '');

  const partsByModule = useMemo(() => {
    const map = new Map<string, ReturnType<typeof generateCutlist>>();
    for (const room of orderRooms) {
      for (const mod of room.modules) {
        map.set(mod.id, generateCutlist([mod]));
      }
    }
    return map;
  }, [orderRooms]);

  const totalPartRows = useMemo(
    () => [...partsByModule.values()].reduce((n, rows) => n + rows.length, 0),
    [partsByModule]
  );

  if (!designId) {
    return <p className="p-3 text-xs text-[color:var(--muted-foreground)]">Open a design to view the job tree.</p>;
  }

  const onRelease = async () => {
    setConfirmOpen(false);
    const r = await publish.mutateAsync({});
    if (r.releaseError) {
      toast.warning(`Handoff queued — Plus release failed: ${r.releaseError}`);
    }
  };

  return (
    <div className="flex flex-col gap-2 p-2 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold truncate">{state.designName ?? 'Design'}</div>
          <div className="text-[color:var(--muted-foreground)]">
            r{revision} · {orderRooms.length} rooms · {totalPartRows} part rows
          </div>
        </div>
        <StatusChip status={rootStatus} />
      </div>

      <button
        type="button"
        disabled={publish.isPending}
        onClick={() => setConfirmOpen(true)}
        className="rounded border border-[color:var(--primary)] bg-[color:var(--primary)] px-2 py-1 text-[11px] font-semibold text-[color:var(--primary-foreground)] disabled:opacity-50"
      >
        {workOrder ? 'Re-publish to factory' : 'Publish to factory'}
      </button>

      {confirmOpen ? (
        <div className="rounded border border-[color:var(--border)] bg-[color:var(--muted)]/40 p-2 space-y-2">
          <p>This will create or update:</p>
          <ul className="list-disc pl-4 text-[color:var(--muted-foreground)]">
            <li>Production handoff pinned to revision {revision}</li>
            <li>Work order + full cutlist push to linked LamnaPlus project</li>
            <li>Label batch for shop floor scans</li>
            <li>Guillotine layout run in LamnaPlus (beam saw)</li>
          </ul>
          <div className="flex gap-2">
            <button type="button" className="rounded border px-2 py-0.5" onClick={() => setConfirmOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="rounded bg-[color:var(--primary)] px-2 py-0.5 text-[color:var(--primary-foreground)]"
              onClick={() => void onRelease()}
            >
              Confirm publish
            </button>
          </div>
        </div>
      ) : null}

      {publish.isError ? (
        <p className="text-red-600 text-[10px]">{(publish.error as Error)?.message ?? 'Publish failed'}</p>
      ) : null}
      {publish.isSuccess && publish.data?.release ? (
        <p className="text-emerald-700 text-[10px]">
          Published · WO {publish.data.release.workOrderId.slice(-8)}
          {publish.data.release.idempotent ? ' (updated)' : ''}
        </p>
      ) : null}

      <div className="max-h-[360px] overflow-y-auto border-t border-[color:var(--border)] pt-1">
        {orderRooms.map((room) => {
          const open = openRooms.has(room.id);
          return (
            <div key={room.id}>
              <button
                type="button"
                className="flex w-full items-center gap-1 rounded px-1 py-0.5 font-medium hover:bg-[color:var(--muted)]"
                onClick={() =>
                  setOpenRooms((prev) => {
                    const next = new Set(prev);
                    if (next.has(room.id)) next.delete(room.id);
                    else next.add(room.id);
                    return next;
                  })
                }
              >
                {open ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
                {room.name}
                <span className="ml-auto text-[color:var(--muted-foreground)]">{room.modules.length} mod</span>
              </button>
              {open
                ? room.modules.map((mod) => {
                    const parts = partsByModule.get(mod.id) ?? [];
                    const modStatus = resolveStatus(
                      workOrder?.state,
                      moduleCutRatio(parts, cutKeys),
                      !!workOrder
                    );
                    const select = () => {
                      useDesignStore.getState().selectRoom(room.id);
                      useWorkspaceStore.getState().select({ kind: 'module', id: mod.id, parentId: room.id });
                      useWorkspaceStore.getState().requestZoomExtents(boundsForModule(mod));
                    };
                    return (
                      <div key={mod.id} className="pl-4">
                        <button
                          type="button"
                          className="flex w-full items-center gap-1 truncate rounded px-1 py-0.5 hover:bg-[color:var(--muted)]"
                          onClick={select}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            useDesignStore.getState().isolatePlanSelection(room.id, [
                              planEntityKey('module', mod.id, room.id),
                            ]);
                            select();
                          }}
                        >
                          <span className="truncate flex-1 text-left">{moduleDisplayName(mod)}</span>
                          <StatusChip status={modStatus} />
                        </button>
                        <ul className="pl-3 text-[color:var(--muted-foreground)]">
                          {parts.slice(0, 6).map((p) => (
                            <li key={`${mod.id}-${p.panel}-${p.length}`} className="truncate">
                              {p.panel} · {p.length}×{p.width}×{p.thick}
                            </li>
                          ))}
                          {parts.length > 6 ? <li>… +{parts.length - 6} more</li> : null}
                        </ul>
                      </div>
                    );
                  })
                : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
