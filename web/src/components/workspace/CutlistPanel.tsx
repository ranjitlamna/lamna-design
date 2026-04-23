import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { generateCutlist, applyMfgRules, summariseRuleApplication } from '@lamna/parametric';
import type { EnrichedCutlistRow } from '@lamna/parametric';
import type { CutlistRow } from '@lamna/types';
import { useDesignStore, moduleSignature } from '../../stores/design.store';
import { exportCutlistCsv } from '../../services/cutlist';
import {
  downloadServerCncBundle,
  exportVendorBundle,
  useCncFormats,
  VENDOR_OPTIONS,
} from '../../services/cnc';
import type { CncVendor } from '@lamna/parametric';
import { downloadLabelsPdf } from '../../services/labels';
import { downloadQuotePdf } from '../../services/quote';
import {
  ArrowDownTrayIcon,
  QrCodeIcon,
  DocumentTextIcon,
  CloudArrowUpIcon,
} from '@heroicons/react/24/outline';
import { useWorkspaceStore } from '../../stores/workspace.store';

export function CutlistPanel() {
  // IMPORTANT: subscribe only with selectors that return stable values.
  // Returning a fresh array (e.g. `rooms.flatMap(...)`) from a selector — even
  // wrapped in `useShallow` — causes infinite re-renders because Zustand's
  // shallow comparator does `Object.is` on each top-level value, and a freshly
  // built array is never `Object.is`-equal to the previous one.
  const signature = useDesignStore((s) => moduleSignature(s.state));
  const designName = useDesignStore((s) => s.state.designName);
  const mfgRules = useDesignStore((s) => s.state.mfgRules);
  const displayLengthUnit = useWorkspaceStore((s) => s.displayLengthUnit);

  const baseRows = useMemo(
    () => {
      const modules = useDesignStore.getState().state.rooms.flatMap((r) => r.modules);
      return generateCutlist(modules);
    },
    // signature is the actual dependency - only recompute when modules change shape
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature]
  );

  // Run the mfg-rules pipeline over the cutlist whenever rules or rows
  // change. Pure / cheap; rule evaluation is O(rows × rules).
  const rows: EnrichedCutlistRow[] = useMemo(
    () => applyMfgRules(baseRows, mfgRules ?? []),
    [baseRows, mfgRules]
  );
  const coverage = useMemo(() => summariseRuleApplication(rows), [rows]);
  const flaggedCount = useMemo(
    () => rows.filter((r) => r.reviewFlags && r.reviewFlags.length > 0).length,
    [rows]
  );
  const publishBlockedCount = useMemo(
    () => rows.filter((r) => r.publishBlockReasons && r.publishBlockReasons.length > 0).length,
    [rows]
  );
  const ruleNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of mfgRules ?? []) map[r.id] = r.name;
    return map;
  }, [mfgRules]);

  const [search, setSearch] = useState('');
  const [materialFilter, setMaterialFilter] = useState('');
  const [thickFilter, setThickFilter] = useState<number | ''>('');
  const [cncBundleBusy, setCncBundleBusy] = useState(false);
  const cncFormats = useCncFormats();
  const cncEnabled = (cncFormats.data?.enabled?.length ?? 0) > 0;

  const materials = useMemo(() => {
    return Array.from(new Set(rows.map((r) => r.material))).sort();
  }, [rows]);
  const thicknesses = useMemo(() => {
    return Array.from(new Set(rows.map((r) => r.thick))).sort((a, b) => a - b);
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (materialFilter && r.material !== materialFilter) return false;
      if (thickFilter !== '' && r.thick !== thickFilter) return false;
      if (
        q &&
        !r.panel.toLowerCase().includes(q) &&
        !r.material.toLowerCase().includes(q) &&
        !(r.info ?? '').toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [rows, search, materialFilter, thickFilter]);

  const totalPanels = filteredRows.reduce((sum, r) => sum + r.copies, 0);

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[color:var(--border)] bg-[color:var(--card)]">
        <p className="text-[11px] text-[color:var(--muted-foreground)] tabular-nums">
          {filteredRows.length}/{rows.length} panel(s) · {totalPanels} total
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              exportCutlistCsv(rows, `${designName || 'cutlist'}.csv`, 'human', {
                displayUnit: displayLengthUnit,
              })
            }
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[color:var(--border)] hover:bg-[color:var(--muted)] disabled:opacity-50"
          >
            <ArrowDownTrayIcon className="size-3" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportCutlistCsv(rows, `${designName || 'cutlist'}.tsv`, 'machine')}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[color:var(--border)] hover:bg-[color:var(--muted)] disabled:opacity-50"
            title="Tab-separated, no headers - for older CNC software"
          >
            <ArrowDownTrayIcon className="size-3" />
            CNC TSV
          </button>
          <select
            disabled={rows.length === 0}
            defaultValue=""
            onChange={(e) => {
              const vendor = e.target.value as CncVendor | '';
              if (!vendor) return;
              exportVendorBundle(
                rows,
                vendor,
                { project: designName, author: 'lamna' },
                `${designName || 'cnc'}-${vendor}.txt`
              );
              e.currentTarget.value = '';
            }}
            className="text-[11px] px-2 py-1 rounded-md border border-[color:var(--border)] bg-[color:var(--background)] hover:bg-[color:var(--muted)] disabled:opacity-50"
            title="Export CNC bundle for a specific machine vendor"
          >
            <option value="">CNC export…</option>
            {VENDOR_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={rows.length === 0 || cncBundleBusy || !cncEnabled}
            title={
              cncEnabled
                ? `POST /cnc/bundle — allowed: ${(cncFormats.data?.enabled ?? []).join(', ')}`
                : 'No CNC formats enabled (CNC_EXPORT_FORMATS on server).'
            }
            onClick={async () => {
              setCncBundleBusy(true);
              try {
                await downloadServerCncBundle(rows as CutlistRow[], {
                  project: designName ?? undefined,
                });
                toast.success('Server CAM bundle downloaded');
              } catch {
                toast.error('Server CAM bundle failed (check role or CNC_EXPORT_FORMATS)');
              } finally {
                setCncBundleBusy(false);
              }
            }}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[color:var(--border)] hover:bg-[color:var(--muted)] disabled:opacity-50"
          >
            {cncBundleBusy ? '…' : 'API CAM'}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await downloadLabelsPdf(rows, `${designName || 'labels'}.pdf`, {
                  project: designName,
                  title: `${designName} labels`,
                  displayUnit: displayLengthUnit,
                });
              } catch {
                toast.error('Failed to generate labels');
              }
            }}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[color:var(--border)] hover:bg-[color:var(--muted)] disabled:opacity-50"
            title="Printable A4 panel labels with QR codes"
          >
            <QrCodeIcon className="size-3" />
            Labels
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const ds = useDesignStore.getState();
                await downloadQuotePdf(
                  {
                    designState: ds.state,
                    rows,
                    customer: { name: 'Customer' },
                    org: { name: 'Lamna Design' },
                    displayLengthNote:
                      displayLengthUnit === 'mm'
                        ? undefined
                        : `Workspace length display: ${displayLengthUnit} (CSV/labels use this where shown; quantities remain mm / m²).`,
                  },
                  `${designName || 'quote'}.pdf`
                );
              } catch {
                toast.error('Failed to generate quote');
              }
            }}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[color:var(--border)] hover:bg-[color:var(--muted)] disabled:opacity-50"
            title="Client quote / presentation PDF"
          >
            <DocumentTextIcon className="size-3" />
            Quote
          </button>
          <PushToLamnaPlusButton disabled={rows.length === 0} />
        </div>
      </div>
      {(mfgRules?.length ?? 0) > 0 && rows.length > 0 && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-1 border-b border-[color:var(--border)] text-[11px] ${
            publishBlockedCount > 0
              ? 'bg-red-500/10 text-red-950'
              : flaggedCount > 0
                ? 'bg-amber-500/10 text-amber-900'
                : 'bg-emerald-500/10 text-emerald-900'
          }`}
        >
          <span>
            <strong>{publishBlockedCount}</strong> WO-blocked · <strong>{flaggedCount}</strong> flagged ·{' '}
            {Object.keys(coverage).length} rule
            {Object.keys(coverage).length === 1 ? '' : 's'} fired
          </span>
          <span className="font-mono text-[10px] truncate max-w-[60%]" title={JSON.stringify(coverage)}>
            {Object.entries(coverage)
              .slice(0, 4)
              .map(([id, n]) => `${ruleNameById[id] ?? id.slice(-6)}×${n}`)
              .join(' · ')}
            {Object.keys(coverage).length > 4 ? ' …' : ''}
          </span>
        </div>
      )}
      {rows.length > 0 && (
        <div className="flex items-center gap-1 px-3 py-1 border-b border-[color:var(--border)] bg-[color:var(--card)]">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search panel / material…"
            className="ws-input h-6 text-[11px] flex-1"
          />
          <select
            value={materialFilter}
            onChange={(e) => setMaterialFilter(e.target.value)}
            className="ws-input h-6 text-[11px] max-w-[120px]"
          >
            <option value="">All materials</option>
            {materials.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={thickFilter}
            onChange={(e) => setThickFilter(e.target.value === '' ? '' : Number(e.target.value))}
            className="ws-input h-6 text-[11px]"
          >
            <option value="">All thk</option>
            {thicknesses.map((t) => (
              <option key={t} value={t}>
                {t}mm
              </option>
            ))}
          </select>
          {(search || materialFilter || thickFilter !== '') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setMaterialFilter('');
                setThickFilter('');
              }}
              className="text-[10px] px-1.5 rounded hover:bg-[color:var(--muted)]"
              title="Clear filters"
            >
              ×
            </button>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="p-4 text-xs text-[color:var(--muted-foreground)]">
          Add modules to see panels.
        </p>
      ) : (
        <div className="flex-1 overflow-auto">
          <table className="w-full text-[11px]">
            <thead className="text-[color:var(--muted-foreground)] sticky top-0 bg-[color:var(--card)] border-b border-[color:var(--border)]">
              <tr>
                <th className="text-left px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">Panel</th>
                <th className="text-right px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">Qty</th>
                <th className="text-right px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">Thk</th>
                <th className="text-right px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">W</th>
                <th className="text-right px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">L</th>
                <th className="text-left px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">Material</th>
                <th className="text-left px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">Edges</th>
                <th className="text-left px-3 py-1.5 font-semibold uppercase tracking-wider text-[10px]">Mfg</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, i) => {
                const enriched = r as EnrichedCutlistRow;
                const flagged = (enriched.reviewFlags?.length ?? 0) > 0;
                const blocked = (enriched.publishBlockReasons?.length ?? 0) > 0;
                return (
                  <tr
                    key={`${r.panel}-${i}`}
                    className={`border-b border-[color:var(--border)]/40 hover:bg-[color:var(--muted)]/40 ${
                      blocked ? 'bg-red-500/5' : flagged ? 'bg-amber-500/5' : ''
                    }`}
                  >
                    <td className="px-3 py-1">{r.panel}</td>
                    <td className="px-3 py-1 text-right font-mono">{r.copies}</td>
                    <td className="px-3 py-1 text-right font-mono">{r.thick}</td>
                    <td className="px-3 py-1 text-right font-mono">{r.width}</td>
                    <td className="px-3 py-1 text-right font-mono">{r.length}</td>
                    <td className="px-3 py-1">{r.material}</td>
                    <td className="px-3 py-1 font-mono text-[color:var(--muted-foreground)]">
                      {r.f}/{r.b}/{r.l}/{r.r}
                    </td>
                    <td className="px-3 py-1 text-[10px] text-[color:var(--muted-foreground)]">
                      {enriched.premillMm !== undefined && (
                        <span className="mr-1" title="Premill">PM:{enriched.premillMm}</span>
                      )}
                      {enriched.connectorSku && (
                        <span className="mr-1" title="Connector">{enriched.connectorSku}</span>
                      )}
                      {enriched.hardwareSku && (
                        <span className="mr-1" title="Hardware">{enriched.hardwareSku}</span>
                      )}
                      {enriched.cncTags?.map((t) => (
                        <span key={t} className="mr-1 rounded bg-[color:var(--muted)] px-1">{t}</span>
                      ))}
                      {blocked && (
                        <span
                          className="rounded bg-red-500/30 px-1 text-red-900 mr-1"
                          title={enriched.publishBlockReasons?.join(', ')}
                        >
                          ⛔ WO block
                        </span>
                      )}
                      {flagged && (
                        <span className="rounded bg-amber-500/30 px-1 text-amber-900" title={enriched.reviewFlags?.join(', ')}>
                          ⚑ review
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * Quick shortcut: opens the dedicated LamnaPlus dock panel where the user can
 * link their project/space, map materials, and push the current cutlist into
 * LamnaPlus's `/cutlists` endpoint.
 */
function PushToLamnaPlusButton({ disabled }: { disabled: boolean }) {
  const setPanelVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const setPanelCollapsed = useWorkspaceStore((s) => s.setPanelCollapsed);
  return (
    <button
      type="button"
      onClick={() => {
        setPanelVisible('lamnaplus', true);
        setPanelCollapsed('lamnaplus', false);
      }}
      disabled={disabled}
      className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[color:var(--border)] hover:bg-[color:var(--muted)] disabled:opacity-50"
      title="Push this cutlist to LamnaPlus"
    >
      <CloudArrowUpIcon className="size-3" />
      LamnaPlus
    </button>
  );
}
