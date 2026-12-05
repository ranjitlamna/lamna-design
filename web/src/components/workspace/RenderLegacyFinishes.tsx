import { useMemo } from 'react';
import type { Space } from '@lamna/types';
import { drawingUnitNumbers } from '@lamna/parametric';
import { legacyLaminateLinks } from '../../lib/legacyLaminateLinks';
import { useDesignStore } from '../../stores/design.store';

export function RenderLegacyFinishes({ room, locked }: { room: Space; locked: boolean }) {
  const links = useMemo(() => legacyLaminateLinks(room), [room]);
  if (!links.length) return null;
  const unitNumbers = drawingUnitNumbers(room);
  return <section className="mb-3 space-y-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"
    aria-label="Unlinked catalogue finishes">
    {links.map(({ unitId, names, count }) =>
      <div key={unitId} className="flex flex-wrap items-center gap-2" data-legacy-finish-unit={unitId}>
        <span role="status">Unit {unitNumbers.get(unitId)} has {count} {count === 1 ? 'panel' : 'panels'} using a legacy name for {names.join(', ')}.</span>
        <button type="button" className="ws-btn" disabled={locked} onClick={() => {
          const store = useDesignStore.getState();
          const current = store.state.rooms.find(candidate => candidate.id === room.id);
          if (!current || store.workflowLocked) return;
          const link = legacyLaminateLinks(current).find(candidate => candidate.unitId === unitId);
          if (link) store.updateModule(room.id, unitId, { panelMaterials: link.panelMaterials });
        }}>Link catalogue finish</button>
      </div>)}
  </section>;
}
