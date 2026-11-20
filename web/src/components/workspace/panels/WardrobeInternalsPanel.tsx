import { RectangleStackIcon } from '@heroicons/react/24/outline';
import type { WardrobeInternal } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import { snapWardrobeOffsetMm } from '../../../lib/wardrobeUvSnap';

const KINDS: WardrobeInternal['kind'][] = ['shelf', 'drawer', 'divisional-shutter'];

/**
 * TASK-WARDROBE-UI — dedicated internals editor with 32 mm shutter-plane snap.
 */
export function WardrobeInternalsPanel() {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const moduleId = useDesignStore((s) => s.selectedModuleId);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId));
  const mod = room?.modules.find((m) => m.id === moduleId);
  const add = useDesignStore((s) => s.addWardrobeInternal);
  const update = useDesignStore((s) => s.updateWardrobeInternal);
  const remove = useDesignStore((s) => s.removeWardrobeInternal);
  const rows = (room?.wardrobeInternals ?? []).filter((w) => w.moduleId === moduleId);

  if (!roomId || !mod) {
    return (
      <div className="p-3 text-xs text-[color:var(--muted-foreground)]">
        Select a cabinet to edit wardrobe internals. U/V snap to 32 mm.
      </div>
    );
  }

  const onAdd = (kind: WardrobeInternal['kind']) => {
    add(roomId, {
      id: newId('wi'),
      moduleId: mod.id,
      kind,
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 400,
      height: kind === 'drawer' ? 180 : 18,
    });
  };

  return (
    <div className="h-full flex flex-col text-xs" data-testid="wardrobe-internals-panel">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <RectangleStackIcon className="size-3.5" />
        <span className="font-semibold">Wardrobe internals</span>
        <span className="text-[10px] text-[color:var(--muted-foreground)] truncate">{mod.type}</span>
      </div>
      <div className="p-3 space-y-2 overflow-y-auto">
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          32 mm snap on U/V (system32). Scribe-to-wall is out of scope.
        </p>
        <div className="flex flex-wrap gap-1">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className="rounded border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]"
              onClick={() => onAdd(k)}
            >
              Add {k.replace(/-/g, ' ')}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="text-[10px] italic text-[color:var(--muted-foreground)]">No inserts on this module.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((w) => (
              <li key={w.id} className="rounded border border-[color:var(--border)] p-2 space-y-1">
                <div className="flex justify-between gap-1">
                  <span className="font-medium capitalize">{w.kind.replace(/-/g, ' ')}</span>
                  <button type="button" className="text-red-600" onClick={() => remove(roomId, w.id)}>
                    Remove
                  </button>
                </div>
                <label className="block">
                  <span className="text-[9px] text-[color:var(--muted-foreground)]">U mm</span>
                  <input
                    type="number"
                    className="ws-input h-6 w-full text-[10px]"
                    value={w.u ?? 0}
                    step={32}
                    onChange={(e) =>
                      update(roomId, w.id, { u: snapWardrobeOffsetMm(Number(e.target.value)) })
                    }
                  />
                </label>
                <label className="block">
                  <span className="text-[9px] text-[color:var(--muted-foreground)]">V mm</span>
                  <input
                    type="number"
                    className="ws-input h-6 w-full text-[10px]"
                    value={w.v ?? 0}
                    step={32}
                    onChange={(e) =>
                      update(roomId, w.id, { v: snapWardrobeOffsetMm(Number(e.target.value)) })
                    }
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
