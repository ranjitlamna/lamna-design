import { useState } from 'react';
import { toast } from 'sonner';
import { useAdminApiKeys, useCreateAdminApiKey, useRevokeAdminApiKey } from '../hooks/useAdmin';

export default function AdminApiKeysPage() {
  const q = useAdminApiKeys();
  const create = useCreateAdminApiKey();
  const revoke = useRevokeAdminApiKey();
  const [name, setName] = useState('Integrator');
  const [plaintext, setPlaintext] = useState<string | null>(null);

  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">API keys</h2>
      <p className="text-sm text-slate-600">
        Integrators send <code className="font-mono text-xs">Authorization: Bearer lmk_…</code>. The secret is shown
        once. JWT login still works.
      </p>
      <form
        className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-4"
        data-testid="admin-api-keys"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const row = await create.mutateAsync({ name });
            setPlaintext(row.key ?? null);
            toast.success('Key created — copy it now');
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Create failed');
          }
        }}
      >
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Name</span>
          <input
            data-testid="admin-api-key-name"
            className="rounded border border-slate-200 px-2 py-1.5 text-sm"
            value={name}
            onChange={(ev) => setName(ev.target.value)}
          />
        </label>
        <button
          type="submit"
          data-testid="admin-api-key-create"
          disabled={create.isPending}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {create.isPending ? 'Creating…' : 'Create key'}
        </button>
      </form>
      {plaintext ? (
        <p
          data-testid="admin-api-key-secret"
          className="break-all rounded border border-amber-300 bg-amber-50 px-3 py-2 font-mono text-xs"
        >
          {plaintext}
        </p>
      ) : null}
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b text-xs uppercase tracking-wide text-slate-500">
            <th className="py-2">Name</th>
            <th>Prefix</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {(q.data ?? []).map((k) => (
            <tr key={k.id} className="border-b border-slate-100">
              <td className="py-2">{k.name}</td>
              <td className="font-mono text-xs">{k.prefix}</td>
              <td>{k.revokedAt ? 'revoked' : 'active'}</td>
              <td>
                {!k.revokedAt ? (
                  <button
                    type="button"
                    className="text-xs text-red-700"
                    onClick={() => void revoke.mutateAsync(k.id)}
                  >
                    Revoke
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
