import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useWorkspace, useWorkspaceStore } from '../../stores/workspace.store';
import { useDesignStore } from '../../stores/design.store';

const Preview3D = lazy(() =>
  import('../preview3d/Preview3D').then((m) => ({ default: m.Preview3D }))
);

/**
 * Full-screen presentation overlay. Hides every panel, large prev/next
 * arrows step through rooms, ESC exits.
 */
export function PresentMode() {
  const open = useWorkspace((s) => s.presentMode);
  const setPresent = useWorkspaceStore((s) => s.setPresentMode);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const exitRef = useRef<HTMLButtonElement>(null);
  const rooms = useDesignStore((s) => s.state.rooms);
  const designName = useDesignStore((s) => s.state.designName);
  const selectRoom = useDesignStore((s) => s.selectRoom);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    exitRef.current?.focus();
    return () => previous?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const i = rooms.findIndex((r) => r.id === selectedRoomId);
    setIdx(i >= 0 ? i : 0);
  }, [open, rooms, selectedRoomId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresent(false);
      else if (e.key === 'ArrowRight') setIdx((i) => Math.min(rooms.length - 1, i + 1));
      else if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, rooms.length, setPresent]);

  useEffect(() => {
    if (open && rooms[idx]) selectRoom(rooms[idx].id);
  }, [idx, open, rooms, selectRoom]);

  if (!open) return null;

  const current = rooms[idx];
  const total = rooms.length;

  return (
    <div className="fixed inset-0 z-[200] bg-black flex flex-col" role="dialog" aria-modal="true" aria-label="Review design">
      <header className="flex items-center justify-between px-6 py-3 text-white">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] opacity-60">Presenting</p>
          <h1 className="text-lg font-semibold">{designName}</h1>
        </div>
        <div className="text-sm opacity-60">
          {total > 0 ? `${idx + 1} / ${total}` : '—'} {current ? `· ${current.name}` : ''}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="rounded-md border border-white/30 px-3 py-1.5 text-xs" onClick={() => {
            setPresent(false);
            openPanel('outputs-hub', { toggle: false });
          }}>Export</button>
          <button
            ref={exitRef}
            type="button"
            onClick={() => setPresent(false)}
            className="rounded-full p-2 text-white hover:bg-white/10"
            aria-label="Exit present mode"
          >
            <XMarkIcon className="size-5" />
          </button>
        </div>
      </header>

      <div className="flex-1 relative">
        <Suspense fallback={<div className="text-white/60 grid place-items-center h-full">Loading…</div>}>
          <Preview3D />
        </Suspense>
        {idx > 0 && (
          <button
            type="button"
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="absolute left-6 top-1/2 -translate-y-1/2 grid place-items-center size-12 rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20"
            aria-label="Previous room"
          >
            <ArrowLeftIcon className="size-5" />
          </button>
        )}
        {idx < total - 1 && (
          <button
            type="button"
            onClick={() => setIdx((i) => Math.min(total - 1, i + 1))}
            className="absolute right-6 top-1/2 -translate-y-1/2 grid place-items-center size-12 rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20"
            aria-label="Next room"
          >
            <ArrowRightIcon className="size-5" />
          </button>
        )}
      </div>

      {total > 1 && (
        <footer className="px-6 py-3 flex items-center justify-center gap-1.5">
          {rooms.map((r, i) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setIdx(i)}
              aria-label={`Go to ${r.name}`}
              className={`h-1.5 rounded-full transition-all ${
                i === idx ? 'w-8 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'
              }`}
            />
          ))}
        </footer>
      )}
    </div>
  );
}
