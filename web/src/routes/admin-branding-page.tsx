import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useBranding, useUpdateBranding, type OrgBranding } from '../hooks/useBranding';

export default function AdminBrandingPage() {
  const q = useBranding();
  const update = useUpdateBranding();
  const [draft, setDraft] = useState<OrgBranding>({});

  useEffect(() => {
    if (q.data && Object.keys(draft).length === 0) setDraft(q.data);
  }, [q.data, draft]);

  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">Branding</h2>
      <p className="text-sm text-slate-600">
        Public share pages, quote links, and design tours use these tokens. Paste HTTPS URLs for logo and favicon.
      </p>
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <Field label="Display name" v={draft.displayName ?? ''} on={(v) => setDraft({ ...draft, displayName: v })} />
        <Field label="Logo URL" v={draft.logoUrl ?? ''} on={(v) => setDraft({ ...draft, logoUrl: v })} ph="https://…" />
        <Field label="Favicon URL" v={draft.faviconUrl ?? ''} on={(v) => setDraft({ ...draft, faviconUrl: v })} ph="https://…/favicon.png" />
        <Field label="Tagline" v={draft.tagline ?? ''} on={(v) => setDraft({ ...draft, tagline: v })} />
        <div className="grid grid-cols-2 gap-3">
          <ColorField label="Primary" v={draft.primaryColor ?? '#2563eb'} on={(v) => setDraft({ ...draft, primaryColor: v })} />
          <ColorField label="Accent" v={draft.accentColor ?? '#0f172a'} on={(v) => setDraft({ ...draft, accentColor: v })} />
        </div>
        <Field label="Support email" v={draft.supportEmail ?? ''} on={(v) => setDraft({ ...draft, supportEmail: v })} ph="studio@example.com" />
        <button
          type="button"
          disabled={update.isPending}
          onClick={async () => {
            try {
              await update.mutateAsync(draft);
              toast.success('Branding saved');
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Save failed');
            }
          }}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {update.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
      <div className="rounded border border-dashed border-slate-200 p-3 text-xs text-slate-500">
        Preview: header chip uses logo + tagline; page background uses accent; tab icon updates when favicon URL is set on
        share routes.
      </div>
    </div>
  );
}

function Field({ label, v, on, ph }: { label: string; v: string; on: (s: string) => void; ph?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-700">{label}</span>
      <input
        className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
        value={v}
        placeholder={ph}
        onChange={(e) => on(e.target.value)}
      />
    </label>
  );
}

function ColorField({ label, v, on }: { label: string; v: string; on: (s: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-700">{label}</span>
      <div className="flex gap-2">
        <input type="color" value={v} onChange={(e) => on(e.target.value)} className="h-9 w-12 cursor-pointer border border-slate-200" />
        <input className="flex-1 rounded border border-slate-200 px-2 py-1 text-sm font-mono" value={v} onChange={(e) => on(e.target.value)} />
      </div>
    </label>
  );
}
