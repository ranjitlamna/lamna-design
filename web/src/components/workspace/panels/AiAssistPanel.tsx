import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Door, Module, Wall, WindowOpening } from '@lamna/types';
import { designApi } from '../../../lib/api';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useDesignStore } from '../../../stores/design.store';
import { getSketcherPolyline } from '../../floor-plan/tools/SketcherTool';
import { isPdfFile, rasterizePdfFirstPage } from '../../../lib/pdfFirstPage';

type AiPatch =
  | { op: 'addModule'; roomId: string; module: Module }
  | { op: 'addWall'; roomId: string; wall: Wall }
  | { op: 'addDoor'; roomId: string; door: Door }
  | { op: 'addWindow'; roomId: string; window: WindowOpening };

/**
 * BI-X3 — explicit user-triggered AI actions with undo-friendly patch apply.
 */
export function AiAssistPanel() {
  const designId = useOptionalDesignId();
  const applyAiModules = useDesignStore((s) => s.applyAiModules);
  const applyAiWalls = useDesignStore((s) => s.applyAiWalls);
  const applyAiOpenings = useDesignStore((s) => s.applyAiOpenings);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const [busy, setBusy] = useState(false);
  const [propPrompt, setPropPrompt] = useState('');
  const [sketchFile, setSketchFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const aiStatus = useQuery({
    queryKey: ['ai-status'],
    queryFn: async () => {
      const res = await designApi.get<{
        provider: string;
        enabled: boolean;
        plusProxy?: boolean;
        generateProp?: boolean;
      }>('/ai/status');
      return res.data;
    },
    staleTime: 60_000,
  });

  const applyPatches = (patches: AiPatch[]) => {
    const mods = patches.filter((p) => p.op === 'addModule');
    const walls = patches.filter((p) => p.op === 'addWall');
    const openings = patches.filter((p) => p.op === 'addDoor' || p.op === 'addWindow');
    if (mods.length) applyAiModules(mods.map((p) => ({ roomId: p.roomId, module: p.module })));
    if (walls.length) applyAiWalls(walls.map((p) => ({ roomId: p.roomId, wall: p.wall })));
    if (openings.length) {
      applyAiOpenings(
        openings.map((p) =>
          p.op === 'addDoor'
            ? { roomId: p.roomId, door: p.door }
            : { roomId: p.roomId, window: p.window }
        )
      );
    }
    const n = mods.length + walls.length + openings.length;
    if (n) {
      toast.success(`Applied ${n} change(s)`, {
        description: 'Ctrl+Z to undo',
      });
    }
  };

  const readSketchImage = async (): Promise<{ imageBase64?: string; mime?: string }> => {
    if (!sketchFile) return {};
    let file = sketchFile;
    if (isPdfFile(file)) {
      const blob = await rasterizePdfFirstPage(file);
      file = new File([blob], 'plan.png', { type: 'image/png' });
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result ?? '');
        const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        resolve(m ? { mime: m[1], imageBase64: m[2] } : {});
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  };

  const run = async (action: 'sketch_to_walls' | 'auto_layout_kitchen' | 'auto_quote_draft') => {
    setBusy(true);
    try {
      const sketchPts = getSketcherPolyline();
      const polylineMm =
        action === 'sketch_to_walls' && sketchPts.length >= 2
          ? sketchPts.map((p) => [p.x, p.y] as [number, number])
          : undefined;
      const imagePayload = action === 'sketch_to_walls' ? await readSketchImage() : {};

      const res = await designApi.post<{
        message?: string;
        patches?: AiPatch[];
      }>('/ai/assist', {
        action,
        designId: designId ?? undefined,
        roomId: selectedRoomId ?? undefined,
        payload: {
          ...imagePayload,
          ...(polylineMm ? { polylineMm } : {}),
        },
      });
      const patches = res.data.patches ?? [];
      if (patches.length) applyPatches(patches);
      toast.success('AI assist', { description: res.data.message ?? 'ok' });
      if (action === 'sketch_to_walls') {
        setSketchFile(null);
        if (fileRef.current) fileRef.current.value = '';
      }
    } catch (e) {
      const s = (e as { response?: { status?: number; data?: { error?: string } } })?.response?.status;
      if (s === 503) {
        toast.message('AI disabled', {
          description: 'Configure LAMNAPLUS_WEBHOOK_SECRET or AI_PROVIDER on the server.',
        });
      } else {
        toast.error(e instanceof Error ? e.message : 'Request failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const generateProp = async () => {
    const prompt = propPrompt.trim();
    if (!prompt) {
      toast.error('Enter a prop description');
      return;
    }
    setBusy(true);
    try {
      const res = await designApi.post<{
        catalogItemId: string;
        name: string;
        status: string;
        note?: string;
      }>('/ai/generate-prop', { prompt });
      toast.success('Draft prop created', {
        description: `${res.data.name} (${res.data.catalogItemId.slice(-6)}) — approve in catalog admin.`,
      });
      setPropPrompt('');
    } catch (e) {
      const s = (e as { response?: { status?: number } })?.response?.status;
      if (s === 503) toast.message('AI disabled');
      else toast.error(e instanceof Error ? e.message : 'Generate prop failed');
    } finally {
      setBusy(false);
    }
  };

  if (!designId) {
    return <p className="p-3 text-xs text-[color:var(--muted-foreground)]">Open a design to use AI assist.</p>;
  }

  const aiEnabled = aiStatus.data?.enabled === true;
  const sketcherPts = getSketcherPolyline().length;

  return (
    <div className="p-3 space-y-2 text-xs">
      {!aiStatus.isLoading && !aiEnabled && (
        <p className="text-[10px] rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-amber-800 dark:text-amber-200 leading-snug">
          AI off — set <code className="font-mono">LAMNAPLUS_WEBHOOK_SECRET</code> or{' '}
          <code className="font-mono">AI_PROVIDER</code> on server.
        </p>
      )}
      {aiStatus.data?.plusProxy ? (
        <p className="text-[10px] text-emerald-700 dark:text-emerald-300">Plus LLM proxy active</p>
      ) : null}
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Auto-layout writes modules in one undo step. Sketch→walls uses vision (photo) or in-progress Sketcher (K)
        polyline.
      </p>
      <div className="flex flex-col gap-1.5">
        <div className="rounded border border-[color:var(--border)] p-2 space-y-1.5">
          <p className="text-[10px] font-medium">Sketch → walls</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
            className="block w-full text-[10px]"
            disabled={busy || !aiEnabled}
            onChange={(e) => setSketchFile(e.target.files?.[0] ?? null)}
          />
          {sketcherPts >= 2 && (
            <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
              Sketcher has {sketcherPts} points — will send polyline if no photo.
            </p>
          )}
          <button
            type="button"
            disabled={busy || !aiEnabled}
            onClick={() => void run('sketch_to_walls')}
            className="rounded border border-[color:var(--border)] px-2 py-1.5 w-full text-left hover:bg-[color:var(--muted)] disabled:opacity-50"
          >
            Apply sketch → walls
          </button>
        </div>
        <button
          type="button"
          disabled={busy || !aiEnabled}
          onClick={() => void run('auto_layout_kitchen')}
          className="rounded border border-[color:var(--border)] px-2 py-1.5 text-left hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          Auto-layout kitchen (smartPlacement)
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
      <div className="pt-2 border-t border-[color:var(--border)] space-y-1.5">
        <p className="text-[10px] font-medium text-[color:var(--foreground)]">AI prop generation</p>
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          Text → draft GLTF in org catalog (<code className="font-mono">ai-generated-draft</code>). Hidden until
          approved.
        </p>
        <textarea
          value={propPrompt}
          onChange={(e) => setPropPrompt(e.target.value)}
          rows={2}
          placeholder="e.g. turned oak leg, 450 mm height…"
          className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px] resize-none"
          disabled={busy || !aiEnabled}
        />
        <button
          type="button"
          disabled={busy || !aiEnabled || !propPrompt.trim()}
          onClick={() => void generateProp()}
          className="rounded border border-[color:var(--border)] px-2 py-1.5 w-full hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          Generate draft prop
        </button>
      </div>
    </div>
  );
}
