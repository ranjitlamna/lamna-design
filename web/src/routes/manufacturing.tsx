import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { classifyMaterialRate, formatMaterialAmount, formatMaterialRate } from '../lib/materialRate';
import { useNavigate, useParams } from 'react-router-dom';
import { ruledCutlistFromState, boardSpecsFromCatalog, FALLBACK_BOARD_SIZE, nestBoardLabel } from '@lamna/parametric';
import type { BoardSpec } from '@lamna/parametric';
import { useDesign } from '../hooks/useDesigns';
import { useNesting, TRUESHAPE_ALGORITHM_ID } from '../hooks/useNesting';
import { GuillotineNestingBoard, downloadGuillotineCutSheet, downloadBoardLayoutPdf } from '../components/workspace/GuillotineNestingBoard';
import type { GuillotineBoardLayout } from '@lamna/parametric';
import { useDesignMaterials } from '../hooks/useMaterials';
import { useLpBoqSections, useLpDesignLinks } from '../hooks/useLamnaPlus';
import { RenderPanel } from '../components/workspace/RenderPanel';
import { downloadServerCncBundle, useCncFormats } from '../services/cnc';
import { useComments } from '../hooks/useComments';
import type { Comment } from '@lamna/types';

const MATERIAL_RATE_FALLBACK: Record<string, number> = {
  'mdf-18': 950,
  plywood: 1450,
  'white laminate': 1100,
};

const FALLBACK_BOARD = FALLBACK_BOARD_SIZE;

export default function ManufacturingRoute() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const designQ = useDesign(id ?? null);
  const linksQ = useLpDesignLinks(id ?? null);
  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;
  const lpBoqQ = useLpBoqSections(lpProjectId);
  const materialsQ = useDesignMaterials(id ?? null);
  const nesting = useNesting();
  const [machine, setMachine] = useState<'cnc-router' | 'beam-saw' | 'panel-saw'>('cnc-router');
  const [trueShape, setTrueShape] = useState(false);
  const [boardSize, setBoardSize] = useState(FALLBACK_BOARD);
  const [cncBundleBusy, setCncBundleBusy] = useState(false);
  const cncFormats = useCncFormats();
  const cncEnabled = (cncFormats.data?.enabled?.length ?? 0) > 0;
  const commentsQ = useComments(id ?? null);

  const factoryComments = useMemo(
    () => (commentsQ.data ?? []).filter((c) => c.anchorCutlistPanel?.trim()),
    [commentsQ.data]
  );

  const commentsByPanel = useMemo(() => {
    const map = new Map<string, Comment[]>();
    for (const c of factoryComments) {
      const key = c.anchorCutlistPanel!.trim();
      const list = map.get(key) ?? [];
      list.push(c);
      map.set(key, list);
    }
    return map;
  }, [factoryComments]);

  const cutlist = useMemo(
    () => (designQ.data?.state ? ruledCutlistFromState(designQ.data.state) : []),
    [designQ.data]
  );

  const boards: BoardSpec[] = useMemo(
    () =>
      boardSpecsFromCatalog(
        cutlist,
        materialsQ.data?.map((m) => ({ name: m.name, boardSizes: m.boardSizes })),
        boardSize
      ),
    [cutlist, materialsQ.data, boardSize]
  );

  const onNest = () =>
    nesting.mutate(
      {
        rows: cutlist,
        boards,
        machine,
        algorithm: trueShape && machine === 'cnc-router' ? TRUESHAPE_ALGORITHM_ID : undefined,
      },
      {
        onSuccess: (result) => {
          if (result.source === 'local' && result.fallbackReason) {
            toast.warning(result.fallbackReason);
          }
        },
        onError: (err) => {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
            'Nesting failed — check the cutlist rows and board sizes.';
          toast.error(msg);
        },
      }
    );

  // Design-time sqm preview (not production BOQ — Plus owns BOQ when linked).
  const designBoqPreview = useMemo(() => {
    const sqmByMaterial = new Map<string, number>();
    for (const r of cutlist) {
      const sqm = (r.width * r.length * r.copies) / 1_000_000;
      sqmByMaterial.set(r.material, (sqmByMaterial.get(r.material) ?? 0) + sqm);
    }
    return Array.from(sqmByMaterial.entries()).map(([name, sqm]) => {
      const plus = materialsQ.data?.find((m) => m.name === name)?.pricePerSqm;
      const rated = classifyMaterialRate(plus, MATERIAL_RATE_FALLBACK[name.toLowerCase()]);
      return {
        material: name,
        sqm,
        status: rated.status,
        pricePerSqm: rated.rate,
        total: rated.rate == null ? null : sqm * rated.rate,
      };
    });
  }, [cutlist, materialsQ.data]);

  const lpBoqTotal = useMemo(
    () => (lpBoqQ.data ?? []).reduce((sum, s) => sum + (s.totalValue ?? 0), 0),
    [lpBoqQ.data]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash !== '#boq') return;
    let tries = 0;
    let timer: number | undefined;
    const pin = () => {
      const el = document.getElementById('boq');
      if (el) {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
      if (tries++ < 8) timer = window.setTimeout(pin, 80);
    };
    pin();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [id, designQ.isLoading, lpBoqQ.isLoading]);

  if (!id) return <div className="p-6">Missing design id.</div>;
  if (designQ.isLoading) return <div className="p-6">Loading design...</div>;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between bg-white border-b border-slate-200 px-6 py-4">
        <div>
          <h1 className="text-xl font-semibold">Manufacturing</h1>
          <p className="text-xs text-slate-500">{designQ.data?.name}</p>
        </div>
        <button
          onClick={() => navigate(`/design/${id}`)}
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          ← Back to design
        </button>
      </header>

      <main className="p-6 grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 max-w-7xl mx-auto">
        <section
          id="boq"
          className="bg-white rounded-lg border border-slate-200 p-4 lg:col-span-2 xl:col-span-3 scroll-mt-4"
        >
          <h2 className="font-medium mb-1">Bill of Quantities</h2>
          {lpProjectId ? (
            <>
              <p className="text-[11px] text-slate-500 mb-3">
                Production BOQ from LamnaPlus project #{lpProjectId} (system of record).
              </p>
              {lpBoqQ.isLoading ? (
                <p className="text-sm text-slate-500">Loading Plus BOQ…</p>
              ) : (lpBoqQ.data ?? []).length === 0 || lpBoqTotal === 0 ? (
                <>
                  <p className="text-sm text-slate-500 mb-3">
                    {lpBoqTotal === 0 && (lpBoqQ.data ?? []).length > 0
                      ? 'Plus sections are ₹0 — Design material preview below until factory rates land.'
                      : 'No priced BOQ sections in Plus yet — Design material preview below.'}
                  </p>
                  {designBoqPreview.length === 0 ? (
                    <p className="text-sm text-slate-500">No materials in this design yet.</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="text-slate-500 text-xs uppercase">
                        <tr>
                          <th className="text-left py-1">Material</th>
                          <th className="text-right py-1">Area (m²)</th>
                          <th className="text-right py-1">₹ / m²</th>
                          <th className="text-right py-1">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {designBoqPreview.map((b) => (
                          <tr key={b.material} className="border-t border-slate-100">
                            <td className="py-1">{b.material}</td>
                            <td className="text-right py-1 font-mono">{b.sqm.toFixed(2)}</td>
                            <td className="text-right py-1 font-mono">{formatMaterialRate(b.status, b.pricePerSqm)}</td>
                            <td className="text-right py-1 font-mono">{formatMaterialAmount(b.status, b.total)}</td>
                          </tr>
                        ))}
                        <tr className="border-t border-slate-300 font-semibold">
                          <td className="py-1.5">Preview total</td>
                          <td colSpan={2}></td>
                          <td className="text-right py-1.5 font-mono">
                            {designBoqPreview.reduce((s, b) => s + (b.total ?? 0), 0).toFixed(2)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                </>
              ) : (
                <div className="space-y-3 text-sm">
                  {(lpBoqQ.data ?? []).map((section) => (
                    <div key={String(section.id)} className="border-t border-slate-100 pt-2">
                      <div className="flex justify-between font-medium">
                        <span>{section.name}</span>
                        <span className="font-mono">₹{section.totalValue.toFixed(2)}</span>
                      </div>
                      {section.items.length > 0 && (
                        <ul className="mt-1 text-xs text-slate-600 space-y-0.5">
                          {section.items.slice(0, 6).map((it) => (
                            <li key={it.id} className="flex justify-between gap-2">
                              <span className="truncate">{it.name}</span>
                              <span className="font-mono shrink-0">
                                {it.quantity} × ₹{it.value.toFixed(2)}
                              </span>
                            </li>
                          ))}
                          {section.items.length > 6 && (
                            <li className="text-slate-400">+{section.items.length - 6} more…</li>
                          )}
                        </ul>
                      )}
                    </div>
                  ))}
                  <div className="border-t border-slate-300 pt-2 flex justify-between font-semibold">
                    <span>Total</span>
                    <span className="font-mono">₹{lpBoqTotal.toFixed(2)}</span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-[11px] text-amber-700 mb-3">
                Link this design to a LamnaPlus project for the production BOQ. Table below is a
                design-time material preview only.
              </p>
              {designBoqPreview.length === 0 ? (
                <p className="text-sm text-slate-500">No materials in this design yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="text-left py-1">Material</th>
                      <th className="text-right py-1">Area (m²)</th>
                      <th className="text-right py-1">₹ / m²</th>
                      <th className="text-right py-1">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {designBoqPreview.map((b) => (
                      <tr key={b.material} className="border-t border-slate-100">
                        <td className="py-1">{b.material}</td>
                        <td className="text-right py-1 font-mono">{b.sqm.toFixed(2)}</td>
                        <td className="text-right py-1 font-mono">{formatMaterialRate(b.status, b.pricePerSqm)}</td>
                        <td className="text-right py-1 font-mono">{formatMaterialAmount(b.status, b.total)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-slate-300 font-semibold">
                      <td className="py-1.5">Preview total</td>
                      <td colSpan={2}></td>
                      <td className="text-right py-1.5 font-mono">
                        {designBoqPreview.reduce((s, b) => s + (b.total ?? 0), 0).toFixed(2)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}
            </>
          )}
        </section>

        <section className="bg-white rounded-lg border border-slate-200 p-4 lg:col-span-2">
          <h2 className="font-medium mb-1">Design comments (factory)</h2>
          <p className="text-[11px] text-slate-500 mb-3">
            Comments anchored to cutlist panels in the design workspace appear here for shop review.
          </p>
          {commentsQ.isLoading ? (
            <p className="text-sm text-slate-500">Loading comments…</p>
          ) : factoryComments.length === 0 ? (
            <p className="text-sm text-slate-500">No factory-anchored comments yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {factoryComments.map((c) => (
                <li key={c.id} className="border border-slate-100 rounded px-2 py-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded">
                      {c.anchorCutlistPanel}
                    </span>
                    {c.anchorWorkOrderId ? (
                      <span className="font-mono">WO {c.anchorWorkOrderId.slice(0, 8)}</span>
                    ) : null}
                    <span>{c.authorName ?? 'Designer'}</span>
                    {c.resolved ? (
                      <span className="text-slate-400">resolved</span>
                    ) : (
                      <span className="text-amber-600">open</span>
                    )}
                  </div>
                  <p className="mt-1 text-slate-800">{c.body}</p>
                </li>
              ))}
            </ul>
          )}

          {cutlist.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <h3 className="text-xs font-medium text-slate-600 mb-2 uppercase tracking-wide">
                Cutlist · comment chips
              </h3>
              <div className="max-h-48 overflow-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="text-left py-1 pr-2">Panel</th>
                      <th className="text-right py-1 pr-2">Size</th>
                      <th className="text-left py-1">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cutlist.slice(0, 80).map((row, idx) => {
                      const panelComments = commentsByPanel.get(row.panel) ?? [];
                      return (
                        <tr key={`${row.panel}-${idx}`} className="border-t border-slate-50">
                          <td className="py-1 pr-2">{row.panel}</td>
                          <td className="text-right py-1 pr-2 font-mono whitespace-nowrap">
                            {row.width}×{row.length}×{row.thick}
                          </td>
                          <td className="py-1">
                            {panelComments.length > 0 ? (
                              <span
                                className="inline-flex items-center gap-1 rounded bg-teal-50 text-teal-800 px-1.5 py-0.5"
                                title={panelComments.map((c) => c.body).join('\n')}
                              >
                                design comment · {panelComments.length}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {cutlist.length > 80 && (
                  <p className="text-[10px] text-slate-400 mt-1">+{cutlist.length - 80} more rows…</p>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="bg-white rounded-lg border border-slate-200 p-4">
          <h2 className="font-medium mb-3">Board nesting</h2>

          <label className="block space-y-1 text-sm mb-3">
            <span className="text-slate-500 text-xs">Machine</span>
            <select
              value={machine}
              onChange={(e) => setMachine(e.target.value as typeof machine)}
              className="w-full max-w-xs px-2 py-1 border border-slate-200 rounded"
            >
              <option value="cnc-router">CNC router (free-form nesting)</option>
              <option value="beam-saw">Beam saw (guillotine rip + crosscut)</option>
              <option value="panel-saw">Panel saw (head cuts allowed)</option>
            </select>
          </label>

          {machine === 'cnc-router' && (
            <label className="flex items-center gap-2 text-sm mb-3">
              <input
                type="checkbox"
                checked={trueShape}
                onChange={(e) => setTrueShape(e.target.checked)}
              />
              <span>True-shape nesting (rotation optimization)</span>
            </label>
          )}

          <div className="grid grid-cols-3 gap-2 text-sm mb-3">
            <label className="space-y-1">
              <span className="text-slate-500 text-xs">Board width (mm)</span>
              <input
                type="number"
                value={boardSize.width}
                onChange={(e) =>
                  setBoardSize((b) => ({ ...b, width: Number(e.target.value) || 0 }))
                }
                className="w-full px-2 py-1 border border-slate-200 rounded"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 text-xs">Board length (mm)</span>
              <input
                type="number"
                value={boardSize.length}
                onChange={(e) =>
                  setBoardSize((b) => ({ ...b, length: Number(e.target.value) || 0 }))
                }
                className="w-full px-2 py-1 border border-slate-200 rounded"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 text-xs">Kerf (mm)</span>
              <input
                type="number"
                value={boardSize.kerf}
                onChange={(e) =>
                  setBoardSize((b) => ({ ...b, kerf: Number(e.target.value) || 0 }))
                }
                className="w-full px-2 py-1 border border-slate-200 rounded"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onNest}
              disabled={cutlist.length === 0 || nesting.isPending}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-sm rounded"
            >
              {nesting.isPending ? 'Computing...' : 'Run nesting'}
            </button>
            <button
              type="button"
              disabled={cutlist.length === 0 || cncBundleBusy || !cncEnabled}
              title={
                cncEnabled
                  ? `POST /cnc/bundle — ${(cncFormats.data?.enabled ?? []).join(', ')}`
                  : 'No CNC formats enabled on server (CNC_EXPORT_FORMATS).'
              }
              onClick={async () => {
                setCncBundleBusy(true);
                try {
                  await downloadServerCncBundle(cutlist, {
                    project: designQ.data?.name,
                    designId:id, designRevision:designQ.data?.currentRevision,
                  });
                  toast.success('Server CAM bundle downloaded');
                } catch {
                  toast.error('Server CAM bundle failed (role or CNC_EXPORT_FORMATS)');
                } finally {
                  setCncBundleBusy(false);
                }
              }}
              className="px-3 py-2 border border-slate-300 text-sm rounded hover:bg-slate-100 disabled:opacity-50"
            >
              {cncBundleBusy ? '…' : 'API CAM bundle'}
            </button>
          </div>

          {nesting.data && (
            <div className="mt-4 space-y-3">
              {nesting.data.source === 'local' && (
                <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-700">
                  Offline preview — LamnaPlus optimizer unreachable. This run isn’t recorded factory-side;
                  re-run when back online.
                </p>
              )}
              <p className="text-sm text-slate-600">
                Design nesting estimate: {nesting.data.boards.length} board(s),{' '}
                {nesting.data.unplaced.length > 0
                  ? `${nesting.data.unplaced.length} panel(s) didn't fit`
                  : 'all panels placed'}
                . Use the saved LamnaPlus requirements for procurement.
              </p>
              {nesting.data.summary && (
                <p className="text-xs text-slate-700 bg-slate-100 rounded px-2 py-1.5">
                  <strong>Overall sheet use:</strong>{' '}
                  {(nesting.data.summary.overallUtilization * 100).toFixed(1)}% ·{' '}
                  <span className="text-slate-500">
                    {nesting.data.summary.placedRectCount} nested rects · waste footprint ≈{' '}
                    {(
                      (nesting.data.summary.totalBoardAreaMm2 - nesting.data.summary.totalPlacedAreaMm2) /
                      1_000_000
                    ).toFixed(2)}{' '}
                    m² board − placed
                  </span>
                </p>
              )}
              <ul className="space-y-2">
                {nesting.data.boards.map((b, i) => {
                  const isGuillotine =
                    (machine === 'beam-saw' || machine === 'panel-saw') &&
                    'cuts' in b &&
                    Array.isArray((b as GuillotineBoardLayout).cuts);
                  const label = nestBoardLabel(b, i);
                  return (
                    <li key={i} className="border border-slate-200 rounded p-2">
                      {isGuillotine ? (
                        <GuillotineNestingBoard layout={b as GuillotineBoardLayout} boardLabel={label} />
                      ) : (
                        <>
                          <div className="text-xs text-slate-500 mb-1">{label}</div>
                          <BoardPreview layout={b} />
                        </>
                      )}
                      {b.remnants && b.remnants.length > 0 && (
                        <ul className="mt-1.5 text-[10px] text-slate-600 space-y-0.5 list-disc list-inside">
                          <li className="list-none font-medium text-slate-500 -ml-0.5">Remnant hints</li>
                          {b.remnants.map((rm, j) => (
                            <li key={j}>
                              ~{Math.round(rm.w)}×{Math.round(rm.h)} mm off-cut (
                              {(rm.areaMm2 / 1_000_000).toFixed(2)} m²)
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              {(machine === 'beam-saw' || machine === 'panel-saw') && nesting.data.boards.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadBoardLayoutPdf(
                        nesting.data!.boards as GuillotineBoardLayout[],
                        'board-layouts.pdf'
                      ).catch(() => undefined)
                    }
                    className="px-3 py-1.5 border border-slate-300 text-xs rounded hover:bg-slate-100"
                  >
                    Download board PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadGuillotineCutSheet(
                        nesting.data!.boards as GuillotineBoardLayout[],
                        'cut-sheets.html'
                      )
                    }
                    className="px-3 py-1.5 border border-slate-300 text-xs rounded hover:bg-slate-100"
                  >
                    Print cut sheets (HTML)
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        <div className="lg:col-span-2 xl:col-span-3" data-testid="manufacturing-renders">
          <RenderPanel designId={id} />
        </div>
      </main>
    </div>
  );
}

function BoardPreview({ layout }: { layout: import('@lamna/parametric').BoardLayout }) {
  const W = 320;
  const H = 160;
  const sx = W / layout.board.length;
  const sy = H / layout.board.width;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32 bg-slate-50 border border-slate-200">
      {layout.placed.map((r, i) => (
        <g key={i}>
          <rect
            x={r.x * sx}
            y={r.y * sy}
            width={r.w * sx}
            height={r.h * sy}
            fill="#bfdbfe"
            stroke="#1d4ed8"
            strokeWidth={0.5}
          />
          <text
            x={r.x * sx + 2}
            y={r.y * sy + 8}
            fontSize="6"
            fill="#1e3a8a"
            style={{ pointerEvents: 'none' }}
          >
            {r.panel}
          </text>
        </g>
      ))}
    </svg>
  );
}
