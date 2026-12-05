import { SWEEP_FINISH_OPTIONS } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { Field, SectionHeader } from './Field';

export function SweepFinishInspector({ roomId, sweepId }: { roomId: string; sweepId: string }) {
  const sweep = useDesignStore(s => s.state.rooms.find(r => r.id === roomId)?.sweepSolids?.find(item => item.id === sweepId));
  const update = useDesignStore(s => s.updateSweepSolid);
  if (!sweep) return null;
  const value = sweep.materialId ?? '';
  return (
    <div className="p-3">
      <SectionHeader title="Modeled profile" />
      <Field label="Profile finish">
        <select className="ws-input" value={value} onChange={e =>
          update(roomId, sweepId, { materialId: e.target.value || undefined })}>
          <option value="">Unassigned</option>
          {value && !SWEEP_FINISH_OPTIONS.some(name => name === value) && <option value={value}>{value}</option>}
          {SWEEP_FINISH_OPTIONS.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </Field>
    </div>
  );
}
