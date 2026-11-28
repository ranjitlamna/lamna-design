import { useQuery, useMutation } from '@tanstack/react-query';
import { authApi } from '../lib/api';
import { useRenderCredits } from '../hooks/useRender';
import { billingStatusMessage } from '../lib/billingConnection';
import { useAuthStore } from '../stores/auth.store';

interface Billing {
  seats: { used: number; limit: number | null };
  provider: 'unconfigured' | 'stripe';
  subscriptions?: { id: string; name: string; status: string; quantity?: number }[];
  invoices?: { id: string; number: string | null; status: string; issuedAt: number; url: string | null }[];
}

export default function AdminBillingPage() {
  const credits = useRenderCredits();
  const org = useAuthStore(s => s.user?.orgId);
  const billing = useQuery({ queryKey: ['design-billing', org], queryFn: async () =>
    (await authApi.get<Billing>('/organizations/design-billing')).data, enabled: Boolean(org), retry: false });
  const portal = useMutation({ mutationFn: async () =>
    (await authApi.post<{url: string}>('/organizations/design-billing/portal')).data,
    onSuccess: ({ url }) => { if (new URL(url).protocol === 'https:') window.location.assign(url); } });
  const data = billing.data;
  return <main className="max-w-3xl space-y-4">
    <h2 className="text-lg font-semibold">Billing &amp; subscription</h2>
    {billing.isLoading && <p>Loading organization billing…</p>}
    {billing.isError && <p role="alert">Billing details are unavailable. A Plus organization administrator can access this page.</p>}
    {data && <section className="space-y-3 rounded-lg border bg-white p-4">
      <p>Organization accounts using seats <strong>{data.seats.used}{data.seats.limit === null ? ' (uncapped)' : ' / ' + data.seats.limit}</strong></p>
      {billingStatusMessage(data.provider) ? <>
        <p>{billingStatusMessage(data.provider)}</p>
        <p>The 31 January 2027 decision does not include a live charge. Duplicate billing events stay unsent until Stripe is connected.</p>
      </> : <>
        <h3 className="font-medium">Subscriptions</h3>
        {data.subscriptions?.length ? data.subscriptions.map(s => <p key={s.id}>{s.name} · {s.status}{s.quantity != null && ` · quantity ${s.quantity}`}</p>) : <p>No subscriptions.</p>}
        <h3 className="font-medium">Recent invoices</h3>
        {data.invoices?.length ? data.invoices.map(i => <p key={i.id}>{new Date(i.issuedAt*1000).toLocaleDateString()} · {i.number ?? i.id} · {i.status} {i.url?.startsWith('https://') && <a className="text-blue-700 underline" href={i.url}>View invoice</a>}</p>) : <p>No invoices.</p>}
        <button className="rounded border px-3 py-2" disabled={portal.isPending} onClick={() => portal.mutate()}>Manage subscription</button>
        <p>Plan changes and cancellation open in the billing portal for this organization.</p>
        {portal.isError && <p role="alert">Could not open the billing portal.</p>}
      </>}
    </section>}
    {credits.data && <p>Available render credits <strong>{credits.data.balance}</strong></p>}
  </main>;
}
