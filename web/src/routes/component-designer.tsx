import { useNavigate } from 'react-router-dom';

/** WS-P2-17 — placeholder shell for org custom module / panel-graph authoring. */
export default function ComponentDesignerRoute() {
  const nav = useNavigate();
  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <h1 className="text-xl font-semibold mb-2">Component designer</h1>
      <p className="text-sm text-slate-600 max-w-xl mb-6">
        Panel-graph editor and publish to org catalog will live here. Server route:{' '}
        <code className="text-xs bg-slate-100 px-1 rounded">POST /custom-modules/publish-to-org-catalog</code>
      </p>
      <button
        type="button"
        className="text-sm px-3 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50"
        onClick={() => nav('/projects')}
      >
        Back to projects
      </button>
    </div>
  );
}
