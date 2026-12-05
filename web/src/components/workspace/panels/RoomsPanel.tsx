import { useState } from 'react';
import type { Space } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { getDefaultSpace, getEmptySpace, BLANK_ROOM_WIDTH_MM, BLANK_ROOM_DEPTH_MM } from '../../../services/mock-data';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import {
  PlusIcon,
  PencilIcon,
  TrashIcon,
  HomeIcon,
} from '@heroicons/react/24/outline';

export function RoomsPanel() {
  const rooms = useDesignStore((s) => s.state.rooms);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const selectRoom = useDesignStore((s) => s.selectRoom);
  const addRoom = useDesignStore((s) => s.addRoom);
  const removeRoom = useDesignStore((s) => s.removeRoom);
  const renameRoom = useDesignStore((s) => s.renameRoom);
  const setRoomCategory = useDesignStore((s) => s.setRoomCategory);
  const setRoomIbl = useDesignStore((s) => s.setRoomIbl);
  const select = useWorkspaceStore((s) => s.select);

  const [category, setCategory] = useState<Space['category']>('kitchen');
  const [rectangular, setRectangular] = useState(false);

  return (
    <div className="p-2 space-y-1">
      <form className="space-y-2" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        const name = String(values.get('name') ?? '').trim() || `Room ${rooms.length + 1}`;
        const next = rectangular
          ? getDefaultSpace(name, Number(values.get('width')), Number(values.get('depth')), Number(values.get('x')), Number(values.get('y')))
          : getEmptySpace(name);
        addRoom({ ...next, category });
        selectRoom(next.id);
        select({ kind: 'room', id: next.id });
        const nameField = form.elements.namedItem('name');
        if (nameField instanceof HTMLInputElement) nameField.value = '';
      }}>
      <label className="block text-xs">Room name
        <input name="name" maxLength={120} className="ws-input w-full" placeholder={`Room ${rooms.length + 1}`} />
      </label>
      <label className="block text-xs">New room type
        <select className="ws-input w-full" value={category} onChange={event => setCategory(event.target.value as Space['category'])}>
          {['kitchen', 'bedroom', 'living', 'bath', 'dining', 'office', 'utility', 'outdoor', 'balcony', 'circulation', 'other'].map(value =>
            <option key={value}>{value}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={rectangular} onChange={e => setRectangular(e.target.checked)} /> Rectangular wall outline
      </label>
      {rectangular && <div className="grid grid-cols-2 gap-2">
        {([
          ['width', 'Centreline width (mm)', BLANK_ROOM_WIDTH_MM], ['depth', 'Centreline depth (mm)', BLANK_ROOM_DEPTH_MM],
          ['x', 'Start X (mm)', 0], ['y', 'Start Y (mm)', 0],
        ] as const).map(([key, label, initial]) => <label key={key} className="min-w-0 text-xs">{label}
          <input className="ws-input w-full" type="number" name={key} required step="any"
            min={key === 'width' || key === 'depth' ? 1 : undefined} defaultValue={initial} />
        </label>)}
      </div>}
      <button
        type="submit"
        className="flex items-center justify-center gap-1.5 w-full text-xs px-2 py-1.5 rounded-md bg-[color:var(--primary)] text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] font-medium"
      >
        <PlusIcon className="size-3.5" />
        New room
      </button>
      </form>
      {rooms.length === 0 && (
        <p className="text-xs text-[color:var(--muted-foreground)] text-center py-3">
          No rooms yet.
        </p>
      )}
      <ul className="space-y-0.5">
        {rooms.map((r) => {
          const active = r.id === selectedRoomId;
          const intensity = r.ibl?.intensity ?? 1;
          return (
            <li
              key={r.id}
              className={`flex flex-col px-2 py-1.5 rounded-md cursor-pointer text-sm group ${
                active
                  ? 'bg-[color:var(--ws-rail-active-bg)] text-[color:var(--foreground)]'
                  : 'hover:bg-[color:var(--muted)] text-[color:var(--foreground)]'
              }`}
              onClick={() => {
                selectRoom(r.id);
                select({ kind: 'room', id: r.id });
              }}
            >
              <div className="flex items-center gap-1">
              <HomeIcon
                className={`size-3.5 ${
                  active
                    ? 'text-[color:var(--primary)]'
                    : 'text-[color:var(--muted-foreground)]'
                }`}
              />
              <span className="flex-1 truncate">{r.name}</span>
              <select
                value={r.category ?? ''}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) =>
                  setRoomCategory(
                    r.id,
                    (e.target.value || undefined) as 'living' | 'kitchen' | 'bath' | 'bedroom' | 'dining' | 'office' | 'utility' | 'outdoor' | 'balcony' | 'circulation' | 'other' | undefined
                  )
                }
                className="ws-input h-5 text-[10px] max-w-[88px]"
                title="Room category drives the IBL preset and lighting defaults"
              >
                <option value="">(category)</option>
                <option value="living">Living</option>
                <option value="kitchen">Kitchen</option>
                <option value="bath">Bath</option>
                <option value="bedroom">Bedroom</option>
                <option value="dining">Dining</option>
                <option value="office">Office</option>
                <option value="utility">Utility</option>
                <option value="outdoor">Outdoor</option>
                <option value="balcony">Balcony</option>
                <option value="circulation">Circulation</option>
                <option value="other">Other</option>
              </select>
              <span className="text-[10px] text-[color:var(--muted-foreground)] tabular-nums">
                {r.modules.length}m · {r.walls.length}w
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const name = prompt('Rename room', r.name)?.trim();
                  if (name) renameRoom(r.id, name);
                }}
                className="p-1 rounded text-[color:var(--muted-foreground)] hover:bg-[color:var(--background)] opacity-0 group-hover:opacity-100"
                aria-label="Rename"
              >
                <PencilIcon className="size-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`Delete "${r.name}"?`)) removeRoom(r.id);
                }}
                className="p-1 rounded text-red-500 hover:bg-red-500/10 opacity-0 group-hover:opacity-100"
                aria-label="Delete"
              >
                <TrashIcon className="size-3" />
              </button>
              </div>
              {active && (
                <div className="flex items-center gap-1.5 mt-1 pl-5" onClick={(e) => e.stopPropagation()}>
                  <span className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">IBL</span>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={0.1}
                    value={intensity}
                    onChange={(e) =>
                      setRoomIbl(r.id, { ...(r.ibl ?? {}), intensity: Number(e.target.value) })
                    }
                    className="flex-1 h-1"
                    title="HDRI intensity multiplier"
                  />
                  <span className="text-[10px] tabular-nums w-8 text-right">{intensity.toFixed(1)}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
