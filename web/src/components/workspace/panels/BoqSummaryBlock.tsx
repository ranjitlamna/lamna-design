import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import { useLpBoqSections, useLpDesignLinks } from '../../../hooks/useLamnaPlus';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { resolveWorkscopeRooms, unifiedBoqMaterials } from '@lamna/parametric';
import { previewBoqAreaSqm, previewBoqTotalInr } from '../../../lib/previewBoq';

/** Plus-linked BOQ total + org preview fallback when unlinked (P1.7). */
export function BoqSummaryBlock({ compact = false }: { compact?: boolean }) {
  const designId = useOptionalDesignId();
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const designState = useDesignStore((s) => s.state);
  const linksQ = useLpDesignLinks(designId ?? null);
  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;
  const lpBoqQ = useLpBoqSections(lpProjectId);
  const plusTotal = (lpBoqQ.data ?? []).reduce((sum, s) => sum + (s.totalValue ?? 0), 0);

  const previewTotal = useMemo(() => previewBoqTotalInr(designState), [designState]);
  const previewArea = useMemo(() => previewBoqAreaSqm(designState), [designState]);
  const materialLines = useMemo(
    () => unifiedBoqMaterials(resolveWorkscopeRooms(designState)),
    [designState]
  );

  if (!designId) return null;

  if (!lpProjectId) {
    return (
      <div
        className={`rounded-md border border-amber-300/60 bg-amber-50/80 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100 ${
          compact ? 'p-2 text-[10px]' : 'p-3 text-[11px]'
        }`}
        data-testid="boq-link-cta"
      >
        <p className="font-medium">Material preview (org rates)</p>
        <p className="mt-0.5 font-mono text-sm font-semibold" data-testid="boq-preview-total">
          ₹{previewTotal.toFixed(2)}
        </p>
        <p className="mt-0.5 opacity-90 leading-snug">
          {previewArea.toFixed(1)} m² panel area · preview only until Plus project linked.
        </p>
        {materialLines.length > 0 ? (
          <ul className="mt-1 space-y-0.5 font-mono text-[10px]" data-testid="boq-materials-block">
            {materialLines.map((m) => (
              <li key={`${m.material}|${m.thick}`}>
                {m.material} {m.thick}mm · {m.areaM2.toFixed(2)} m² · {m.sheets}{' '}
                {m.sheets === 1 ? 'sheet' : 'sheets'}
              </li>
            ))}
          </ul>
        ) : null}
        <button
          type="button"
          onClick={() => openPanel('lamnaplus', { toggle: false })}
          className="mt-2 rounded border border-amber-400/60 bg-white/80 px-2 py-1 text-[10px] font-semibold hover:bg-amber-100/60 dark:bg-black/20"
        >
          Link LamnaPlus for live BOQ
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
          <p className="mt-0.5 font-mono text-sm font-semibold">
            ₹{(plusTotal > 0 ? plusTotal : previewTotal).toFixed(2)}
          </p>
          {plusTotal === 0 && previewTotal > 0 ? (
            <p className="mt-0.5 text-[10px] leading-snug opacity-90">
              Plus has no priced lines yet — showing Design material preview until factory rates land.
            </p>
          ) : null}
          {!compact && plusTotal > 0 && (lpBoqQ.data ?? []).length > 0 ? (
            <ul className="mt-1 max-h-20 overflow-y-auto space-y-0.5 opacity-90">
              {(lpBoqQ.data ?? []).slice(0, 6).map((s) => (
                <li key={s.id ?? s.name} className="flex justify-between gap-2">
                  <span className="truncate">{s.name}</span>
                  <span className="font-mono shrink-0">₹{s.totalValue.toFixed(0)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {materialLines.length > 0 ? (
            <ul className="mt-1 space-y-0.5 font-mono text-[10px]" data-testid="boq-materials-block">
              {materialLines.map((m) => (
                <li key={`${m.material}|${m.thick}`}>
                  {m.material} {m.thick}mm · {m.areaM2.toFixed(2)} m² · {m.sheets}{' '}
                  {m.sheets === 1 ? 'sheet' : 'sheets'}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      <Link
        to={`/manufacturing/${designId}#boq`}
        className="mt-2 inline-block text-[10px] font-semibold underline"
      >
        Open manufacturing BOQ
      </Link>
    </div>
  );
}
