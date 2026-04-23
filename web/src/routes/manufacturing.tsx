import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useNavigate, useParams } from 'react-router-dom';
import { generateCutlist } from '@lamna/parametric';
import type { BoardSpec } from '@lamna/parametric';
import { useDesign } from '../hooks/useDesigns';
import { useNesting } from '../hooks/useNesting';
import { useMaterials } from '../hooks/useMaterials';
import { RenderPanel } from '../components/workspace/RenderPanel';
import type { Module } from '@lamna/types';
import { downloadServerCncBundle, useCncFormats } from '../services/cnc';

const DEFAULT_BOARD = { width: 1220, length: 2440, kerf: 4 };

export default function ManufacturingRoute() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const designQ = useDesign(id ?? null);
  const materialsQ = useMaterials();
  const nesting = useNesting();
  const [boardSize, setBoardSize] = useState(DEFAULT_BOARD);
  const [cncBundleBusy, setCncBundleBusy] = useState(false);
  const cncFormats = useCncFormats();
  const cncEnabled = (cncFormats.data?.enabled?.length ?? 0) > 0;

  const modules: Module[] = useMemo(
    () => designQ.data?.state.rooms.flatMap((r) => r.modules) ?? [],
    [designQ.data]
  );
  const cutlist = useMemo(() => generateCutlist(modules), [modules]);

  // Build one board spec per (material+thickness) pair found in the cutlist.
  const boards: BoardSpec[] = useMemo(() => {
    const seen = new Map<string, BoardSpec>();
    for (const r of cutlist) {
      const k = `${r.material}|${r.thick}`;
      if (!seen.has(k)) {
        seen.set(k, { material: r.material, thick: r.thick, ...boardSize });
      }
    }
    return Array.from(seen.values());
  }, [cutlist, boardSize]);

  const onNest = () => nesting.mutate({ rows: cutlist, boards });

  // BOQ: aggregate by material with sqm + price.
  const boq = useMemo(() => {
    const sqmByMaterial = new Map<string, number>();
    for (const r of cutlist) {
      const sqm = (r.width * r.length * r.copies) / 1_000_000;
      sqmByMaterial.set(r.material, (sqmByMaterial.get(r.material) ?? 0) + sqm);
    }
    return Array.from(sqmByMaterial.entries()).map(([name, sqm]) => {
      const price = materialsQ.data?.find((m) => m.name === name)?.pricePerSqm ?? 0;
      return { material: name, sqm, total: sqm * price, pricePerSqm: price };
    });
  }, [cutlist, materialsQ.data]);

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
        <RenderPanel designId={id} />
        <section className="bg-white rounded-lg border border-slate-200 p-4">
          <h2 className="font-medium mb-3">Bill of Quantities</h2>
          {boq.length === 0 ? (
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
                {boq.map((b) => (
                  <tr key={b.material} className="border-t border-slate-100">
                    <td className="py-1">{b.material}</td>
                    <td className="text-right py-1 font-mono">{b.sqm.toFixed(2)}</td>
                    <td className="text-right py-1 font-mono">{b.pricePerSqm.toFixed(2)}</td>
                    <td className="text-right py-1 font-mono">{b.total.toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="border-t border-slate-300 font-semibold">
                  <td className="py-1.5">Total</td>
                  <td colSpan={2}></td>
                  <td className="text-right py-1.5 font-mono">
                    {boq.reduce((s, b) => s + b.total, 0).toFixed(2)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </section>

        <section className="bg-white rounded-lg border border-slate-200 p-4">
          <h2 className="font-medium mb-3">Board nesting</h2>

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
              <p className="text-sm text-slate-600">
                {nesting.data.boards.length} board(s),{' '}
                {nesting.data.unplaced.length > 0
                  ? `${nesting.data.unplaced.length} panel(s) didn't fit`
                  : 'all panels placed'}
                .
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
                {nesting.data.boards.map((b, i) => (
                  <li key={i} className="border border-slate-200 rounded p-2">
                    <div className="text-xs text-slate-500 mb-1">
                      Board {i + 1} · {b.board.material} · {b.board.thick}mm ·{' '}
                      {(b.utilization * 100).toFixed(1)}% used · {b.placed.length} panels
                    </div>
                    <BoardPreview layout={b} />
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
                ))}
              </ul>
            </div>
          )}
        </section>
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
