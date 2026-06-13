import { Link } from 'react-router-dom';
import { useLpBoqSections, useLpDesignLinks } from '../../../hooks/useLamnaPlus';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useWorkspaceStore } from '../../../stores/workspace.store';

/** Plus-linked BOQ total + unlinked CTA (R7-P1.3). */
export function BoqSummaryBlock({ compact = false }: { compact?: boolean }) {
  const designId = useOptionalDesignId();
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const linksQ = useLpDesignLinks(designId ?? null);
  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;
  const lpBoqQ = useLpBoqSections(lpProjectId);
  const total = (lpBoqQ.data ?? []).reduce((sum, s) => sum + (s.totalValue ?? 0), 0);

  if (!designId) return null;

  if (!lpProjectId) {
    return (
      <div
        className={`rounded-md border border-amber-300/60 bg-amber-50/80 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100 ${
          compact ? 'p-2 text-[10px]' : 'p-3 text-[11px]'
        }`}
        data-testid="boq-link-cta"
      >
        <p className="font-medium">Link project for priced BOQ</p>
        <p className="mt-0.5 opacity-90 leading-snug">
          Connect this design to LamnaPlus to show live ₹ totals from the production BOQ.
        </p>
        <button
          type="button"
          onClick={() => openPanel('lamnaplus', { toggle: false })}
          className="mt-2 rounded border border-amber-400/60 bg-white/80 px-2 py-1 text-[10px] font-semibold hover:bg-amber-100/60 dark:bg-black/20"
        >
          Link LamnaPlus project
        </button>
      </div>
    );
  }

  return (
    <div
      className={`rounded-md border border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:bg-emerald-950/20 dark:text-emerald-100 ${
        compact ? 'p-2 text-[10px]' : 'p-3 text-[11px]'
      }`}
      data-testid="boq-priced-summary"
    >
      <p className="font-medium">Plus BOQ · project #{lpProjectId}</p>
      {lpBoqQ.isLoading ? (
        <p className="mt-0.5 opacity-80">Loading sections…</p>
      ) : (
        <>
          <p className="mt-0.5 font-mono text-sm font-semibold">₹{total.toFixed(2)}</p>
          {!compact && (lpBoqQ.data ?? []).length > 0 ? (
            <ul className="mt-1 max-h-20 overflow-y-auto space-y-0.5 opacity-90">
              {(lpBoqQ.data ?? []).slice(0, 6).map((s) => (
                <li key={s.id ?? s.name} className="flex justify-between gap-2">
                  <span className="truncate">{s.name}</span>
                  <span className="font-mono shrink-0">₹{s.totalValue.toFixed(0)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      <Link
        to={`/manufacturing/${designId}`}
        className="mt-2 inline-block text-[10px] font-semibold underline"
      >
        Open manufacturing BOQ
      </Link>
    </div>
  );
}
