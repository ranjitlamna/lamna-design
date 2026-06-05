import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { designApi } from '../lib/api';

function monthKey(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default function AdminMesUsagePage() {
  const [month, setMonth] = useState(monthKey());
  const q = useQuery({
    queryKey: ['admin-mes-usage', month],
    queryFn: async () => {
      const res = await designApi.get<{
        from: string;
        to: string;
        items: Array<{
          id: string;
          kind: string;
          subjectId: string | null;
          quantity: number;
          unitCost: number | null;
          meta: string | null;
          recordedAt: string;
        }>;
      }>(`/admin/mes-usage?month=${encodeURIComponent(month)}`);
      return res.data;
    },
  });

  const downloadCsv = () => {
    const items = q.data?.items ?? [];
    const head = 'id,kind,subjectId,quantity,unitCost,recordedAt,meta\n';
    const body = items
      .map((r) =>
        [r.id, r.kind, r.subjectId ?? '', r.quantity, r.unitCost ?? '', r.recordedAt, r.meta ?? ''].map(csvEsc).join(',')
      )
      .join('\n');
    const blob = new Blob([head + body], { type: 'text/csv;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `mes-usage-${month}.csv`;
    a.click();
    URL.revokeObjectURL(u);
  };

  return (
    <div className="p-6 max-w-5xl">
      <h1 className="text-lg font-semibold text-slate-900 mb-2">MES usage (BI-Mf2)</h1>
      <p className="text-sm text-slate-500 mb-4">Billable events: WO, transitions, panel cuts, renders, etc.</p>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <label className="text-sm text-slate-600">
          Month (UTC){' '}
          <input
            type="month"
            className="border border-slate-200 rounded px-2 py-1 text-sm"
            value={month}
            onChange={(e) => setMonth(e.target.value || monthKey())}
          />
        </label>
        <button
          type="button"
          onClick={downloadCsv}
          className="text-sm px-3 py-1 rounded border border-slate-200 hover:bg-slate-50"
        >
          Download CSV
        </button>
      </div>
      {q.isLoading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : (
        <div className="overflow-auto border border-slate-200 rounded max-h-[480px]">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 sticky top-0">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Kind</th>
                <th className="p-2">Subject</th>
                <th className="p-2">Qty</th>
                <th className="p-2">Meta</th>
              </tr>
            </thead>
            <tbody>
              {(q.data?.items ?? []).map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="p-2 font-mono text-slate-500 whitespace-nowrap">{r.recordedAt}</td>
                  <td className="p-2">{r.kind}</td>
                  <td className="p-2 font-mono max-w-[120px] truncate" title={r.subjectId ?? ''}>
                    {r.subjectId ?? '—'}
                  </td>
                  <td className="p-2">{r.quantity}</td>
                  <td className="p-2 max-w-xs truncate" title={r.meta ?? ''}>
                    {r.meta ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function csvEsc(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
