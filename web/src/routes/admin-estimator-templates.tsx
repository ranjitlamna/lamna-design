import { useQuery } from '@tanstack/react-query';
import { designApi } from '../lib/api';

interface TemplateRow {
  roomType: string;
  lines: unknown[];
}

export default function AdminEstimatorTemplatesPage() {
  const templates = useQuery({
    queryKey: ['admin-estimator-templates'],
    queryFn: async () => {
      const res = await designApi.get<{ items: TemplateRow[]; error?: string }>('/admin/estimator-templates');
      return res.data;
    },
  });

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Estimator templates</h2>
        <p className="text-sm text-slate-500 mt-1">
          Room lines stored on Lamna Plus. A closed wall polygon becomes one room in the model.
        </p>
      </div>
      {templates.isLoading ? <p className="text-sm text-slate-400">Loading...</p> : null}
      {templates.isError ? (
        <p className="text-sm text-amber-700">Plus did not return estimator templates.</p>
      ) : null}
      {templates.data?.error ? <p className="text-sm text-amber-700">{templates.data.error}</p> : null}
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {(templates.data?.items ?? []).map((row) => (
          <li key={row.roomType} className="px-4 py-3 flex items-center justify-between gap-4">
            <span className="font-medium text-slate-800">{row.roomType}</span>
            <span className="text-xs text-slate-500">{row.lines.length} lines</span>
          </li>
        ))}
        {!templates.isLoading && (templates.data?.items ?? []).length === 0 ? (
          <li className="px-4 py-6 text-sm text-slate-500">No estimator templates on this organisation.</li>
        ) : null}
      </ul>
    </div>
  );
}
