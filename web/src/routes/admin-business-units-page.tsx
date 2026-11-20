import { useState } from 'react';
import { toast } from 'sonner';
import { useAdminBusinessUnits, useCreateAdminBusinessUnit } from '../hooks/useAdmin';

export default function AdminBusinessUnitsPage() {
  const q = useAdminBusinessUnits();
  const create = useCreateAdminBusinessUnit();
  const [name, setName] = useState('');

  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">Business units</h2>
      <p className="text-sm text-slate-600">
        Optional branches under this org. Project and catalog lists stay org-wide unless you pass{' '}
        <code className="font-mono text-xs">?businessUnitId=</code>.
      </p>
      <form
        className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-4"
        data-testid="admin-business-units"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await create.mutateAsync({ name });
            setName('');
            toast.success('Business unit created');
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Create failed');
          }
        }}
      >
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Name</span>
          <input
            data-testid="admin-bu-name"
            className="rounded border border-slate-200 px-2 py-1.5 text-sm"
            value={name}
            onChange={(ev) => setName(ev.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={create.isPending || !name.trim()}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {create.isPending ? 'Creating…' : 'Add unit'}
        </button>
      </form>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b text-xs uppercase tracking-wide text-slate-500">
            <th className="py-2">Name</th>
            <th>Slug</th>
          </tr>
        </thead>
        <tbody>
          {(q.data ?? []).map((row) => (
            <tr key={row.id} className="border-b border-slate-100">
              <td className="py-2">{row.name}</td>
              <td className="font-mono text-xs">{row.slug}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
