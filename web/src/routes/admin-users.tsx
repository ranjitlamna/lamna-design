import { useState } from 'react';
import axios from 'axios';
import { authApi } from '../lib/api';
import { Link } from 'react-router-dom';
import { useAdminUsers } from '../hooks/useAdmin';

function RoleChange() {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setSending(true);
    setStatus('');
    try {
      await authApi.post('/users/design-role', fields);
      setStatus('Role updated for this organization.');
    } catch (error) {
      setStatus(axios.isAxiosError(error) ? error.response?.data?.error ?? 'Could not reach LamnaPlus.' : 'Could not change the role.');
    } finally {
      setSending(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2">
      <h3 className="font-medium sm:col-span-2">Change a member role</h3>
      <label className="text-sm">Email<input name="email" type="email" required className="block w-full rounded border px-2 py-1.5" /></label>
      <label className="text-sm">Role
        <select name="role" className="block w-full rounded border px-2 py-1.5">
          <option value="designer">Designer</option>
          <option value="production">Production</option>
          <option value="admin">Administrator</option>
        </select>
      </label>
      <button disabled={sending} className="rounded border px-3 py-2 text-sm">{sending ? 'Saving…' : 'Update role'}</button>
      <p role="status" className="text-sm self-center">{status}</p>
    </form>
  );
}

export default function AdminUsersPage() {
  const users = useAdminUsers();
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  async function invite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setSending(true);
    setStatus('');
    try {
      await authApi.post('/users/design-invitations', fields);
      setStatus('Invitation sent. The designer has 30 minutes to set a password.');
      form.reset();
      await users.refetch();
    } catch (error) {
      setStatus(axios.isAxiosError(error) ? error.response?.data?.error ?? 'Could not reach LamnaPlus.' : 'Could not send invitation.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Users & roles</h2>
        <p className="text-sm text-slate-500 mt-1">
          Invite a designer to your LamnaPlus organization.
        </p>
      </div>

      <form onSubmit={invite} className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2">
        <h3 className="font-medium sm:col-span-2">Invite a designer</h3>
        {([['firstName','First name','text'], ['lastName','Last name','text'], ['email','Email','email'], ['phone','Phone','tel']] as const).map(([name,label,type]) => (
          <label key={name} className="text-sm">{label}<input name={name} type={type} required className="block w-full rounded border px-2 py-1.5" /></label>
        ))}
        <button disabled={sending} className="rounded bg-blue-700 px-3 py-2 text-sm text-white">{sending ? 'Sending…' : 'Send invitation'}</button>
        <p role="status" className="text-sm self-center">{status}</p>
      </form>
      <RoleChange />
      <section className="bg-white rounded-lg border border-slate-200 p-4">
        <h3 className="font-medium text-slate-800 mb-3">Members</h3>
        {users.isLoading ? (
          <p className="text-sm text-slate-400">Loading...</p>
        ) : (users.data ?? []).length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-200 bg-slate-50/80 p-6 text-center">
            <p className="text-sm text-slate-600">No members returned for this org.</p>
            <p className="text-xs text-slate-500 mt-2">
              Members appear after their first Design sign-in. View organization activity in{' '}
              <Link to="/admin/audit" className="text-blue-700 hover:underline">
                Audit log
              </Link>
              .
            </p>
          </div>
        ) : (
          <ul className="text-sm divide-y divide-slate-100 max-h-[min(60vh,24rem)] overflow-auto">
            {(users.data ?? []).map((u) => (
              <li key={u.id} className="py-2 flex items-center justify-between gap-4">
                <span className="truncate font-medium text-slate-800">{u.fullName ?? u.email ?? u.id}</span>
                <span className="text-xs text-slate-500 shrink-0 font-mono">{u.roles.join(', ') || '—'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
