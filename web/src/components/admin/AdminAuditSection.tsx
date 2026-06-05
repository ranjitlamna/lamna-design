import { Fragment, useState } from 'react';
import { useAdminAuditInfinite } from '../../hooks/useAdmin';

export function AdminAuditSection() {
  const [actionFilter, setActionFilter] = useState<string>('');
  const [subjectTypeFilter, setSubjectTypeFilter] = useState<string>('');
  const [auditExpandId, setAuditExpandId] = useState<string | null>(null);
  const audit = useAdminAuditInfinite(
    actionFilter || subjectTypeFilter
      ? {
          ...(actionFilter ? { action: actionFilter } : {}),
          ...(subjectTypeFilter ? { subjectType: subjectTypeFilter } : {}),
        }
      : undefined
  );

  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="font-medium">Audit log</h2>
        <div className="flex flex-wrap items-center gap-2 justify-end">
          <select
            value={subjectTypeFilter}
            onChange={(e) => setSubjectTypeFilter(e.target.value)}
            className="text-xs border border-slate-200 rounded px-2 py-1"
          >
            <option value="">All subjects</option>
            <option value="Design">Design</option>
            <option value="RenderJob">RenderJob</option>
            <option value="CatalogItem">CatalogItem</option>
            <option value="WorkOrder">WorkOrder</option>
          </select>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="text-xs border border-slate-200 rounded px-2 py-1"
          >
            <option value="">All actions</option>
            <option value="design.create">design.create</option>
            <option value="design.update">design.update</option>
            <option value="design.delete">design.delete</option>
            <option value="render.enqueue">render.enqueue</option>
            <option value="custom_module.upload">custom_module.upload</option>
            <option value="design_template.create">design_template.*</option>
            <option value="webhook.create">webhook.*</option>
            <option value="webhook.delivery_retry">webhook.delivery_retry</option>
          </select>
        </div>
      </div>
      {audit.isLoading ? (
        <p className="text-sm text-slate-400">Loading...</p>
      ) : (audit.data?.pages.flatMap((p) => p.items) ?? []).length === 0 ? (
        <p className="text-sm text-slate-400">
          No audit entries match. Actions from designers and production appear here once the org is active.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="overflow-auto max-h-[min(70vh,32rem)]">
            <table className="w-full text-xs">
              <thead className="text-slate-500 sticky top-0 bg-white">
                <tr>
                  <th className="text-left py-1 w-8" />
                  <th className="text-left py-1">When</th>
                  <th className="text-left py-1">Actor</th>
                  <th className="text-left py-1">Action</th>
                  <th className="text-left py-1">Subject</th>
                </tr>
              </thead>
              <tbody>
                {audit.data?.pages.flatMap((p) => p.items).map((a) => (
                  <Fragment key={a.id}>
                    <tr className="border-t border-slate-100">
                      <td className="py-1">
                        <button
                          type="button"
                          className="text-slate-400 hover:text-slate-700"
                          title="Toggle meta JSON"
                          onClick={() => setAuditExpandId((x) => (x === a.id ? null : a.id))}
                        >
                          {auditExpandId === a.id ? '▼' : '▶'}
                        </button>
                      </td>
                      <td className="py-1 font-mono text-slate-500">
                        {new Date(a.createdAt).toLocaleString()}
                      </td>
                      <td className="py-1 font-mono">{a.actorId.slice(0, 8)}</td>
                      <td className="py-1">{a.action}</td>
                      <td className="py-1 font-mono text-slate-500">
                        {a.subjectType}/{a.subjectId.slice(0, 12)}
                      </td>
                    </tr>
                    {auditExpandId === a.id && a.meta && (
                      <tr className="bg-slate-50">
                        <td />
                        <td colSpan={4} className="pb-2 pr-2">
                          <pre className="text-[10px] leading-snug whitespace-pre-wrap break-all max-h-40 overflow-auto">
                            {JSON.stringify(a.meta, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {audit.hasNextPage && (
            <button
              type="button"
              disabled={audit.isFetchingNextPage}
              onClick={() => void audit.fetchNextPage()}
              className="text-xs px-3 py-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {audit.isFetchingNextPage ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
