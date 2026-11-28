import { useMemo, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useDesignStore } from '../../stores/design.store';
import { listCornerPlacements, listCornerCabinetVariants, placeCornerCabinetInRoom, type CornerCabinetVariant } from '../../lib/placeCornerCabinet';

interface CornerCabinetWizardProps {
  open: boolean;
  onClose: () => void;
}

export function CornerCabinetWizard({ open, onClose }: CornerCabinetWizardProps) {
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const designState = useDesignStore((s) => s.state);
  const addModule = useDesignStore((s) => s.addModule);
  const [variant, setVariant] = useState<CornerCabinetVariant>('blind');

  const [location, setLocation] = useState('');
  const room = designState.rooms.find(r => r.id === selectedRoomId);
  const options = useMemo(() => open && room ? listCornerPlacements(room, variant, designState.kwPrefs) : [],
    [open, room, variant, designState.kwPrefs]);
  const selected = options.find(o => o.id === location) ?? options[0];
  if (!open) return null;

  const place = () => {
    if (!selectedRoomId) {
      toast.error('Select a room first');
      return;
    }
    if (!room) return;
    const mod = placeCornerCabinetInRoom(room, variant, designState.kwPrefs, selected?.id);
    if (!mod) {
      toast.error('Choose a clear corner with two adjoining perpendicular walls');
      return;
    }
    addModule(selectedRoomId, mod);
    toast.success(`Placed ${mod.width} mm corner cabinet`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
      <div
        className="w-full max-w-md rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] shadow-lg"
        data-testid="corner-cabinet-wizard"
      >
        <div className="flex items-center justify-between border-b border-[color:var(--border)] px-4 py-3">
          <h2 className="text-sm font-semibold">Corner cabinet</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <XMarkIcon className="size-5" />
          </button>
        </div>
        <div className="space-y-3 p-4 text-xs">
          <label className="block">
            <span className="font-medium">Variant</span>
            <select
              className="ws-input mt-1 w-full"
              value={variant}
              onChange={(e) => setVariant(e.target.value as CornerCabinetVariant)}
              data-testid="corner-cabinet-variant"
            >
              {listCornerCabinetVariants().map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="font-medium">Wall junction</span>
            <select className="ws-input mt-1 w-full" data-testid="corner-cabinet-location"
              value={selected?.id ?? ''} disabled={!options.length} onChange={e => setLocation(e.target.value)}>
              {!options.length && <option value="">No clear right-angle junction fits this unit</option>}
              {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-[color:var(--border)] px-4 py-3">
          <button type="button" className="ws-btn ws-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="ws-btn ws-btn-primary" data-testid="corner-cabinet-place" disabled={!selected} onClick={place}>
            Place at corner
          </button>
        </div>
      </div>
    </div>
  );
}
