/** BI-A1 — placeholder section with roadmap pointer until the full surface ships. */
export function AdminComingSoon({
  title,
  body,
  roadmapId,
}: {
  title: string;
  body: string;
  roadmapId?: string;
}) {
  return (
    <section className="max-w-lg rounded-lg border border-dashed border-slate-300 bg-white p-6">
      <h2 className="text-lg font-semibold text-slate-800">{title}</h2>
      <p className="mt-2 text-sm text-slate-600">{body}</p>
      {roadmapId && (
        <p className="mt-4 text-xs text-slate-500">
          Tracked as <span className="font-mono text-slate-700">{roadmapId}</span> on{' '}
          <code className="rounded bg-slate-100 px-1">comparison/lamna-master-roadmap.md</code>.
        </p>
      )}
    </section>
  );
}
