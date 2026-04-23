import { useState } from 'react';
import { toast } from 'sonner';
import {
  MegaphoneIcon,
  PlusIcon,
  TrashIcon,
  PaperAirplaneIcon,
} from '@heroicons/react/24/outline';
import {
  useSalesChannelsStore,
  type SalesChannelKind,
  type SalesChannelConfig,
} from '../../../stores/salesChannels.store';

const KINDS: { value: SalesChannelKind; label: string; placeholder: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp', placeholder: '+91 98xxx xxxxx' },
  { value: 'email', label: 'Email digest', placeholder: 'sales@studio.com' },
  { value: 'public-link', label: 'Public preview link', placeholder: 'https://share.lamna.app/abc123' },
  { value: 'webhook', label: 'Webhook', placeholder: 'https://hooks.example.com/lamna' },
];

const formatRelative = (ts: number | null) => {
  if (!ts) return 'never';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 24 * 60 * 60_000) return `${Math.floor(diff / (60 * 60_000))} h ago`;
  return new Date(ts).toLocaleDateString();
};

/**
 * Sales-channels manager. Lets a designer wire outbound destinations
 * (WhatsApp, email, public preview, webhook) and trigger a stub dispatch.
 * v1: dispatch is a local toast + timestamp. v2: hits
 * `/v1/sales-channels/dispatch` and returns delivery receipts.
 */
export function SalesChannelsPanel() {
  const channels = useSalesChannelsStore((s) => s.channels);
  const add = useSalesChannelsStore((s) => s.add);
  const update = useSalesChannelsStore((s) => s.update);
  const remove = useSalesChannelsStore((s) => s.remove);
  const markDispatched = useSalesChannelsStore((s) => s.markDispatched);
  const [draft, setDraft] = useState<{ kind: SalesChannelKind; label: string; target: string }>({
    kind: 'whatsapp',
    label: '',
    target: '',
  });

  const handleAdd = () => {
    if (!draft.target.trim()) {
      toast.error('Target required');
      return;
    }
    add({
      kind: draft.kind,
      label: draft.label.trim() || KINDS.find((k) => k.value === draft.kind)?.label || 'Channel',
      target: draft.target.trim(),
      enabled: true,
    });
    setDraft({ kind: 'whatsapp', label: '', target: '' });
    toast.success('Channel added');
  };

  const handleDispatch = (c: SalesChannelConfig) => {
    if (!c.enabled) {
      toast.error('Channel disabled');
      return;
    }
    markDispatched(c.id);
    toast.success(`Dispatched via ${c.label}`);
  };

  const placeholder = KINDS.find((k) => k.value === draft.kind)?.placeholder ?? '';

  return (
    <div className="flex flex-col gap-2 p-2 text-[11px]">
      <div className="space-y-0.5">
        <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Sales channels ({channels.length})
        </span>
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Outbound destinations for design previews, quotes, and cutlists.
        </p>
      </div>

      <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--card)] p-2 space-y-1.5">
        <div className="grid grid-cols-2 gap-1">
          <select
            value={draft.kind}
            onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as SalesChannelKind }))}
            className="rounded-md border border-[color:var(--border)] bg-transparent px-1.5 py-1 text-[11px]"
          >
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
          <input
            value={draft.label}
            onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
            placeholder="Label (optional)"
            className="rounded-md border border-[color:var(--border)] bg-transparent px-1.5 py-1 text-[11px]"
          />
        </div>
        <input
          value={draft.target}
          onChange={(e) => setDraft((d) => ({ ...d, target: e.target.value }))}
          placeholder={placeholder}
          className="w-full rounded-md border border-[color:var(--border)] bg-transparent px-1.5 py-1 text-[11px]"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-[color:var(--primary)] px-2 py-1 text-[11px] font-medium text-[color:var(--primary-foreground)]"
        >
          <PlusIcon className="size-3.5" />
          Add channel
        </button>
      </div>

      <ul className="space-y-1">
        {channels.length === 0 ? (
          <li className="rounded-md border border-dashed border-[color:var(--border)] px-2 py-3 text-center text-[10px] text-[color:var(--muted-foreground)]">
            No channels yet — add one above.
          </li>
        ) : (
          channels.map((c) => (
            <li
              key={c.id}
              className="flex items-start justify-between gap-2 rounded-md border border-[color:var(--border)] bg-[color:var(--card)] p-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <MegaphoneIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
                  <span className="truncate text-[11px] font-medium">{c.label}</span>
                  <span className="rounded bg-[color:var(--muted)] px-1 py-px text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
                    {c.kind}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[10px] text-[color:var(--muted-foreground)]">
                  {c.target}
                </div>
                <div className="text-[10px] text-[color:var(--muted-foreground)]">
                  Last dispatch: {formatRelative(c.lastDispatchedAt)}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <label className="inline-flex items-center gap-1 text-[10px]">
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={(e) => update(c.id, { enabled: e.target.checked })}
                  />
                  on
                </label>
                <button
                  type="button"
                  onClick={() => handleDispatch(c)}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                  title="Send a stub dispatch"
                >
                  <PaperAirplaneIcon className="size-3" />
                  Send
                </button>
                <button
                  type="button"
                  onClick={() => remove(c.id)}
                  className="inline-flex items-center gap-1 text-[10px] text-rose-500 hover:underline"
                >
                  <TrashIcon className="size-3" />
                  Delete
                </button>
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
