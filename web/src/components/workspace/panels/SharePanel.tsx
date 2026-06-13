import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { useOptionalDesignId } from '../dock/DesignContext';
import { buildShareUrl, buildViewUrl, useCreateShareToken, useRevokeShareToken, type ShareToken } from '../../../hooks/useShare';
import { useBranding, useUpdateBranding, type OrgBranding } from '../../../hooks/useBranding';

const TTL_OPTIONS = [
  { id: '1d', label: '1 day', seconds: 60 * 60 * 24 },
  { id: '7d', label: '7 days', seconds: 60 * 60 * 24 * 7 },
  { id: '30d', label: '30 days', seconds: 60 * 60 * 24 * 30 },
];

export function SharePanel() {
  const designId = useOptionalDesignId();
  const create = useCreateShareToken();
  const revoke = useRevokeShareToken();
  const [ttl, setTtl] = useState('7d');
  const [linkKind, setLinkKind] = useState<'ar' | 'preview'>('preview');
  const [token, setToken] = useState<ShareToken | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');

  const url = token ? (linkKind === 'preview' ? buildViewUrl(token) : buildShareUrl(token)) : '';

  useEffect(() => {
    if (!url) {
      setQrSvg('');
      return;
    }
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, width: 220 })
      .then((svg) => setQrSvg(svg))
      .catch(() => setQrSvg(''));
  }, [url]);

  const onGenerate = () => {
    if (!designId) return;
    const opt = TTL_OPTIONS.find((o) => o.id === ttl)!;
    create.mutate(
      { designId, scope: linkKind, ttlSeconds: opt.seconds },
      {
        onSuccess: (t) => setToken(t),
        onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to create link'),
      }
    );
  };

  const onCopy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Copy failed');
    }
  };

  if (!designId) {
    return <p className="p-3 text-xs text-[color:var(--muted-foreground)]">Open a design to share.</p>;
  }

  return (
    <div className="p-3 space-y-3">
      <p className="text-[11px] text-[color:var(--muted-foreground)]">
        Generate a read-only link. Plan viewer includes tape measure + elevation; AR link opens 3D / WebXR on phones.
      </p>
      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Link type
        </label>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setLinkKind('preview')}
            className={`flex-1 text-[11px] py-1 rounded border ${
              linkKind === 'preview'
                ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)] border-[color:var(--primary)]'
                : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
            }`}
          >
            Plan viewer
          </button>
          <button
            type="button"
            onClick={() => setLinkKind('ar')}
            className={`flex-1 text-[11px] py-1 rounded border ${
              linkKind === 'ar'
                ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)] border-[color:var(--primary)]'
                : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
            }`}
          >
            3D / AR
          </button>
        </div>
      </div>
      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Expires after
        </label>
        <div className="flex gap-1">
          {TTL_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setTtl(o.id)}
              className={`flex-1 text-[11px] py-1 rounded border ${
                o.id === ttl
                  ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)] border-[color:var(--primary)]'
                  : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={onGenerate}
        disabled={create.isPending}
        className="w-full text-xs py-2 rounded bg-[color:var(--primary)] text-[color:var(--primary-foreground)] disabled:opacity-50"
      >
        {create.isPending ? 'Creating…' : token ? 'Regenerate link' : 'Create share link'}
      </button>

      <BrandingEditor />

      {token && (
        <div className="space-y-2 pt-1">
          {qrSvg && (
            <div
              className="bg-white p-2 rounded border border-[color:var(--border)] flex items-center justify-center"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          )}
          <div className="flex gap-1">
            <input
              readOnly
              value={url}
              className="flex-1 text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--muted)] font-mono"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              onClick={onCopy}
              className="text-[11px] px-2 py-1 rounded border border-[color:var(--border)] hover:bg-[color:var(--muted)]"
            >
              Copy
            </button>
            <button
              type="button"
              disabled={revoke.isPending}
              onClick={() => {
                if (!designId || !token) return;
                revoke.mutate(
                  { designId, token: token.token },
                  {
                    onSuccess: () => {
                      toast.success('Link revoked');
                      setToken(null);
                    },
                    onError: (e) => toast.error(e instanceof Error ? e.message : 'Revoke failed'),
                  }
                );
              }}
              className="text-[11px] px-2 py-1 rounded border border-red-500/40 text-red-600 hover:bg-red-500/10 disabled:opacity-50"
            >
              Revoke
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function BrandingEditor() {
  const branding = useBranding();
  const update = useUpdateBranding();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<OrgBranding>({});

  useEffect(() => {
    if (branding.data && Object.keys(draft).length === 0) setDraft(branding.data);
  }, [branding.data, draft]);

  const onSave = async () => {
    try {
      await update.mutateAsync(draft);
      toast.success('Branding updated');
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to update branding');
    }
  };

  return (
    <div className="border border-[color:var(--border)] rounded">
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        className="w-full text-left text-[11px] px-2 py-1 hover:bg-[color:var(--muted)] flex justify-between items-center"
      >
        <span>Share-page branding</span>
        <span className="text-[color:var(--muted-foreground)]">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="p-2 space-y-2 border-t border-[color:var(--border)]">
          <Input label="Display name" value={draft.displayName ?? ''} onChange={(v) => setDraft({ ...draft, displayName: v })} />
          <Input label="Logo URL" value={draft.logoUrl ?? ''} onChange={(v) => setDraft({ ...draft, logoUrl: v })} placeholder="https://…" />
          <Input
            label="Favicon URL"
            value={draft.faviconUrl ?? ''}
            onChange={(v) => setDraft({ ...draft, faviconUrl: v })}
            placeholder="https://…/favicon.png"
          />
          <Input label="Tagline" value={draft.tagline ?? ''} onChange={(v) => setDraft({ ...draft, tagline: v })} />
          <div className="grid grid-cols-2 gap-2">
            <ColorInput label="Primary" value={draft.primaryColor ?? '#2563eb'} onChange={(v) => setDraft({ ...draft, primaryColor: v })} />
            <ColorInput label="Accent" value={draft.accentColor ?? '#0f172a'} onChange={(v) => setDraft({ ...draft, accentColor: v })} />
          </div>
          <Input label="Expiry notice" value={draft.expiryNotice ?? ''} onChange={(v) => setDraft({ ...draft, expiryNotice: v })} />
          <Input label="Support email" value={draft.supportEmail ?? ''} onChange={(v) => setDraft({ ...draft, supportEmail: v })} placeholder="hello@studio.com" />
          <div className="pt-2 mt-1 border-t border-[color:var(--border)] space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
              White-label theme (workspace)
            </div>
            <Input label="Product name" value={draft.productName ?? ''} onChange={(v) => setDraft({ ...draft, productName: v })} placeholder="Lamna Design" />
            <Input label="Font family" value={draft.fontFamily ?? ''} onChange={(v) => setDraft({ ...draft, fontFamily: v })} placeholder="Inter, system-ui, sans-serif" />
            <div className="grid grid-cols-2 gap-2">
              <ColorInput label="Surface" value={draft.surfaceColor ?? '#ffffff'} onChange={(v) => setDraft({ ...draft, surfaceColor: v })} />
              <ColorInput label="Foreground" value={draft.foregroundColor ?? '#0f172a'} onChange={(v) => setDraft({ ...draft, foregroundColor: v })} />
              <ColorInput label="Muted" value={draft.mutedForegroundColor ?? '#64748b'} onChange={(v) => setDraft({ ...draft, mutedForegroundColor: v })} />
              <ColorInput label="Border" value={draft.borderColor ?? '#e2e8f0'} onChange={(v) => setDraft({ ...draft, borderColor: v })} />
              <ColorInput label="Danger" value={draft.dangerColor ?? '#dc2626'} onChange={(v) => setDraft({ ...draft, dangerColor: v })} />
            </div>
          </div>
          <button
            type="button"
            onClick={onSave}
            disabled={update.isPending}
            className="w-full text-[11px] py-1.5 rounded bg-[color:var(--primary)] text-[color:var(--primary-foreground)] disabled:opacity-50"
          >
            {update.isPending ? 'Saving…' : 'Save branding'}
          </button>
        </div>
      )}
    </div>
  );
}

function Input({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block">
      <span className="block text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-0.5">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
      />
    </label>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="block text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-0.5">{label}</span>
      <div className="flex items-center gap-1">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-9 p-0 border border-[color:var(--border)] rounded" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] font-mono"
        />
      </div>
    </label>
  );
}
