import { useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useDesignStore } from '../../stores/design.store';
import { listCornerCabinetVariants, placeCornerCabinetInRoom, type CornerCabinetVariant } from '../../lib/placeCornerCabinet';

interface CornerCabinetWizardProps {
  open: boolean;
  onClose: () => void;
}

export function CornerCabinetWizard({ open, onClose }: CornerCabinetWizardProps) {
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const designState = useDesignStore((s) => s.state);
  const addModule = useDesignStore((s) => s.addModule);
  const [variant, setVariant] = useState<CornerCabinetVariant>('blind');

  if (!open) return null;

  const place = () => {
    if (!selectedRoomId) {
      toast.error('Select a room first');
      return;
    }
    const room = designState.rooms.find((r) => r.id === selectedRoomId);
    if (!room) return;
    const mod = placeCornerCabinetInRoom(room, variant, designState.kwPrefs);
    if (!mod) {
      toast.error('Need perpendicular walls meeting at a corner (L-shape room)');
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
          <p className="text-[color:var(--muted-foreground)]">
            Places a parametric corner unit at the L-shape wall intersection. For galley or angled walls, use catalog
            drop instead.
          </p>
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
        </div>
        <div className="flex justify-end gap-2 border-t border-[color:var(--border)] px-4 py-3">
          <button type="button" className="ws-btn ws-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="ws-btn ws-btn-primary" data-testid="corner-cabinet-place" onClick={place}>
            Place at corner
          </button>
        </div>
      </div>
    </div>
  );
}
