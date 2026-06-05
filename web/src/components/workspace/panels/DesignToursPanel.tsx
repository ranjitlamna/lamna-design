import { useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowDownTrayIcon,
  LinkIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { useBakeStatus } from '../../../hooks/useBakeView';
import { useOptionalDesignId } from '../dock/DesignContext';
import { newId } from '../../../lib/ids';
import type { DesignTour, DesignTourStop } from '@lamna/types';

/** Stable fallback — `?? []` inside a Zustand selector returns a fresh array every run → infinite re-renders. */
const EMPTY_TOURS: DesignTour[] = [];
import { TourPlayer } from '../tour/TourPlayer';
import { TourStopsEditor } from '../../tours/TourAuthor';
import { buildTourShareUrl, useCreateShareToken } from '../../../hooks/useShare';
import { SaveViewButton } from '../SaveViewButton';

/**
 * Design tours panel — stitches the existing per-room baked panoramas
 * into an ordered, hotspot-linked walkthrough. The "Auto-record" button
 * scans `Space.bakedViewUrl` for every room and produces one stop per
 * baked room, with a hotspot pointing at the next stop. Designers can
 * then reorder, rename, or attach narration outside the editor.
 *
 * Closes Infurnia's "compile pano scenes → design tour" workflow. Hotspot
 * authoring (BI-V1) uses **Play** → *Edit hotspots*; per-stop text uses the
 * editor below.
 */
export function DesignToursPanel() {
  const designId = useOptionalDesignId();
  const toursRaw = useDesignStore((s) => s.state.tours);
  const tours = toursRaw ?? EMPTY_TOURS;
  const rooms = useDesignStore((s) => s.state.rooms);
  const addTour = useDesignStore((s) => s.addTour);
  const updateTour = useDesignStore((s) => s.updateTour);
  const removeTour = useDesignStore((s) => s.removeTour);
  const bake = useBakeStatus(designId);
  const [playing, setPlaying] = useState<DesignTour | null>(null);
  const createShare = useCreateShareToken();

  const copyPublicTourLink = async (tour: DesignTour) => {
    if (!designId) {
      toast.error('Open a saved design to create a public tour link.');
      return;
    }
    try {
      const tok = await createShare.mutateAsync({ designId, scope: 'tour', tourId: tour.id });
      const url = buildTourShareUrl(tok, tour.id);
      await navigator.clipboard.writeText(url);
      toast.success('Public tour link copied.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create tour link.');
    }
  };

  const autoRecord = () => {
    const baked = (bake.data?.rooms ?? []).filter((r) => r.bakedViewUrl);
    if (baked.length === 0) {
      const fromState = rooms
        .filter((r) => r.bakedViewUrl)
        .map((r) => ({ roomId: r.id, name: r.name, bakedViewUrl: r.bakedViewUrl! }));
      if (fromState.length === 0) {
        toast.error('No baked panoramas yet — bake at least one room first.');
        return;
      }
      buildTour(fromState);
      return;
    }
    buildTour(
      baked.map((r) => ({
        roomId: r.roomId,
        name: r.name,
        bakedViewUrl: r.bakedViewUrl!,
      }))
    );
  };

  const buildTour = (
    stops: Array<{ roomId: string; name: string; bakedViewUrl: string }>
  ) => {
    const tourId = newId('tour');
    const stopIds = stops.map(() => newId('tstop'));
    const tour: DesignTour = {
      id: tourId,
      name: `Walkthrough · ${new Date().toLocaleDateString()}`,
      autoAdvanceSec: 0,
      stops: stops.map((s, i): DesignTourStop => {
        const next = stopIds[i + 1];
        return {
          id: stopIds[i]!,
          name: s.name,
          panoUrl: s.bakedViewUrl,
          ...(next
            ? {
                hotspots: [
                  {
                    targetId: next,
                    yawDeg: 0,
                    pitchDeg: -10,
                    label: `Go to ${stops[i + 1]!.name}`,
                  },
                ],
              }
            : {}),
        };
      }),
      createdAt: new Date().toISOString(),
    };
    addTour(tour);
    toast.success(`Recorded "${tour.name}" with ${tour.stops.length} stop${tour.stops.length === 1 ? '' : 's'}.`);
  };

  const exportTour = (tour: DesignTour) => {
    const blob = new Blob([JSON.stringify(tour, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tour.name.replace(/[^\w.-]+/g, '_')}.tour.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold">Design tours</div>
        <div className="flex flex-wrap items-center gap-1">
          <SaveViewButton />
          <button
            type="button"
            onClick={autoRecord}
            className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)]"
            title="Stitch baked room panoramas into a walkthrough"
          >
            <PlusIcon className="size-3.5" />
            Auto-record
          </button>
        </div>
      </div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Tours chain stitched 360° panoramas with click-through hotspots —
        clients walk room-to-room in any browser, no headset required. Use Public link for a
        token-only fullscreen page (no design editor).
      </p>

      {tours.length === 0 && (
        <p className="text-[11px] text-[color:var(--muted-foreground)]">
          No tours yet. Bake at least one room then click Auto-record.
        </p>
      )}

      <ul className="space-y-2">
        {tours.map((t) => (
          <li key={t.id} className="rounded-md border border-[color:var(--border)] p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <input
                value={t.name}
                onChange={(e) => updateTour(t.id, { name: e.target.value })}
                className="ws-input text-[12px] font-medium flex-1 min-w-0"
              />
              <button
                type="button"
                onClick={() => removeTour(t.id)}
                className="rounded p-1 text-red-600 hover:bg-red-500/10"
                title="Delete tour"
              >
                <TrashIcon className="size-3.5" />
              </button>
            </div>
            <div className="text-[10px] text-[color:var(--muted-foreground)]">
              {t.stops.length} stop{t.stops.length === 1 ? '' : 's'} ·{' '}
              {t.stops.filter((s) => s.panoUrl).length} with panorama
            </div>
            <p className="text-[9px] text-[color:var(--muted-foreground)]">
              Play → Edit hotspots to drag on the pano. Pick target stop in the popover. Set title / narration
              per stop:
            </p>
            <TourStopsEditor tour={t} onChange={(nt) => updateTour(t.id, { stops: nt.stops })} />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPlaying(t)}
                disabled={t.stops.every((s) => !s.panoUrl)}
                className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                <PlayIcon className="size-3.5" />
                Play
              </button>
              <button
                type="button"
                onClick={() => exportTour(t)}
                className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)]"
                title="Download as .tour.json"
              >
                <ArrowDownTrayIcon className="size-3.5" />
                Export
              </button>
              <button
                type="button"
                onClick={() => void copyPublicTourLink(t)}
                disabled={createShare.isPending}
                className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
                title="Copy a read-only link that opens this tour in the browser (no login)"
              >
                <LinkIcon className="size-3.5" />
                Public link
              </button>
              <label className="inline-flex items-center gap-1 ml-auto text-[10px] text-[color:var(--muted-foreground)]">
                Auto-advance
                <input
                  type="number"
                  min={0}
                  max={120}
                  step={1}
                  value={t.autoAdvanceSec ?? 0}
                  onChange={(e) =>
                    updateTour(t.id, { autoAdvanceSec: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })
                  }
                  className="ws-input w-12 text-[10px]"
                />
                s
              </label>
            </div>
          </li>
        ))}
      </ul>

      {playing && (
        <TourPlayer
          tour={playing}
          onClose={() => setPlaying(null)}
          onEditStops={(nextStops) => {
            updateTour(playing.id, { stops: nextStops });
            setPlaying({ ...playing, stops: nextStops });
          }}
        />
      )}
    </div>
  );
}
