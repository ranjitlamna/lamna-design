import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { useState } from 'react';
import type { DesignTour, DesignTourStop } from '@lamna/types';

/**
 * BI-V1 — per-stop title (`name`) + one-line `narration` for the walkthrough
 * (stored on {@link DesignTourStop} in `packages/types` design schema).
 * Hotspot drag + target pick remains in `TourPlayer` (edit mode).
 */
export function TourStopsEditor({
  tour,
  onChange,
}: {
  tour: DesignTour;
  onChange: (tour: DesignTour) => void;
}) {
  return (
    <ul className="mt-1 space-y-1 border-t border-[color:var(--border)] pt-2">
      {tour.stops.map((s) => (
        <TourStopRow
          key={s.id}
          stop={s}
          onUpdate={(next) => {
            const i = tour.stops.findIndex((x) => x.id === s.id);
            if (i < 0) return;
            const stops = tour.stops.slice();
            stops[i] = next;
            onChange({ ...tour, stops });
          }}
        />
      ))}
    </ul>
  );
}

function TourStopRow({
  stop,
  onUpdate,
}: {
  stop: DesignTourStop;
  onUpdate: (s: DesignTourStop) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <li className="rounded border border-[color:var(--border)] bg-[color:var(--card)]/30">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1 text-left px-2 py-1 text-[11px] font-medium"
      >
        {open ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
        <span className="truncate">{stop.name}</span>
      </button>
      {open && (
        <div className="px-2 pb-2 space-y-1.5">
          <label className="block text-[9px] text-[color:var(--muted-foreground)]">
            Stop title
            <input
              className="ws-input w-full text-[11px] mt-0.5"
              value={stop.name}
              onChange={(e) => onUpdate({ ...stop, name: e.target.value })}
            />
          </label>
          <label className="block text-[9px] text-[color:var(--muted-foreground)]">
            Narration (one line)
            <input
              className="ws-input w-full text-[11px] mt-0.5"
              value={stop.narration ?? ''}
              onChange={(e) => onUpdate({ ...stop, narration: e.target.value || undefined })}
              maxLength={200}
              placeholder="Short line for the share player…"
            />
          </label>
        </div>
      )}
    </li>
  );
}
