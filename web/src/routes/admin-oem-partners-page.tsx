import { useState } from 'react';
import { toast } from 'sonner';
import { useAdminOemPartners, useCreateAdminOemPartner } from '../hooks/useAdmin';

export default function AdminOemPartnersPage() {
  const q = useAdminOemPartners();
  const create = useCreateAdminOemPartner();
  const [name, setName] = useState('');
  const [machineSerial, setMachineSerial] = useState('');

  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">OEM partners</h2>
      <p className="text-sm text-slate-600">
        Field-kit registry for machine serials. Maestro CI round-trip stays Plus-owned.
      </p>
      <form
        className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-4"
        data-testid="admin-oem-partners"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await create.mutateAsync({
              name,
              machineSerial: machineSerial.trim() || undefined,
            });
            setName('');
            setMachineSerial('');
            toast.success('Partner added');
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Create failed');
          }
        }}
      >
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Name</span>
          <input
            className="rounded border border-slate-200 px-2 py-1.5 text-sm"
            value={name}
            onChange={(ev) => setName(ev.target.value)}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Machine serial</span>
          <input
            className="rounded border border-slate-200 px-2 py-1.5 text-sm"
            value={machineSerial}
            onChange={(ev) => setMachineSerial(ev.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={create.isPending || !name.trim()}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {create.isPending ? 'Saving…' : 'Add partner'}
        </button>
      </form>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b text-xs uppercase tracking-wide text-slate-500">
            <th className="py-2">Name</th>
            <th>Serial</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {(q.data ?? []).map((row) => (
            <tr key={row.id} className="border-b border-slate-100">
              <td className="py-2">{row.name}</td>
              <td className="font-mono text-xs">{row.machineSerial ?? '—'}</td>
              <td>{row.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
