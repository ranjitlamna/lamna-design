import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { designApi } from '../../../lib/api';
import { useOptionalDesignId } from '../dock/DesignContext';

/**
 * BI-X3 — explicit user-triggered AI actions (server returns 503 until provider is wired).
 */
export function AiAssistPanel() {
  const designId = useOptionalDesignId();
  const [busy, setBusy] = useState(false);
  const aiStatus = useQuery({
    queryKey: ['ai-status'],
    queryFn: async () => {
      const res = await designApi.get<{ provider: string; enabled: boolean }>('/ai/status');
      return res.data;
    },
    staleTime: 60_000,
  });

  const run = async (action: 'sketch_to_walls' | 'auto_layout_kitchen' | 'auto_quote_draft') => {
    setBusy(true);
    try {
      const res = await designApi.post('/ai/assist', { action, designId: designId ?? undefined, payload: {} });
      toast.success('AI route responded', { description: (res.data as { message?: string })?.message ?? 'ok' });
    } catch (e) {
      const s = (e as { response?: { status?: number; data?: { error?: string } } })?.response?.status;
      if (s === 503) {
        toast.message('AI disabled', { description: 'Set AI_PROVIDER on the server (or leave none for now).' });
      } else {
        toast.error(e instanceof Error ? e.message : 'Request failed');
      }
    } finally {
      setBusy(false);
    }
  };

  if (!designId) {
    return <p className="p-3 text-xs text-[color:var(--muted-foreground)]">Open a design to use AI assist.</p>;
  }

  const aiEnabled = aiStatus.data?.enabled === true;

  return (
    <div className="p-3 space-y-2 text-xs">
      {!aiStatus.isLoading && !aiEnabled && (
        <p className="text-[10px] rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-amber-800 dark:text-amber-200 leading-snug">
          Preview only — AI_PROVIDER is <code className="font-mono">{aiStatus.data?.provider ?? 'none'}</code> on the
          server. Actions are audited but return stub responses until a provider is configured.
        </p>
      )}
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Each action is manual, audited on the server, and meant to pair with zundo for undo.
      </p>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          disabled={busy || !aiEnabled}
          onClick={() => void run('sketch_to_walls')}
          className="rounded border border-[color:var(--border)] px-2 py-1.5 text-left hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          Sketch → walls (vision)
        </button>
        <button
          type="button"
          disabled={busy || !aiEnabled}
          onClick={() => void run('auto_layout_kitchen')}
          className="rounded border border-[color:var(--border)] px-2 py-1.5 text-left hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          Auto-layout kitchen
        </button>
        <button
          type="button"
          disabled={busy || !aiEnabled}
          onClick={() => void run('auto_quote_draft')}
          className="rounded border border-[color:var(--border)] px-2 py-1.5 text-left hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          Auto-quote draft
        </button>
      </div>
    </div>
  );
}
