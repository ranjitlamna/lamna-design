import { useDesignStore } from '../../../stores/design.store';
import { NumberField, ColorField, ToggleField, SectionHeader } from './Field';

export function FalseCeilingInspector() {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const fc = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId)?.falseCeiling);
  const setFalseCeiling = useDesignStore((s) => s.setFalseCeiling);

  if (!roomId) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Pick a room.</p>;
  }

  const enabled = !!fc?.enabled;
  const drop = fc?.dropMm ?? 200;
  const color = fc?.color ?? '#ffffff';
  const lights = fc?.lights ?? 0;

  return (
    <div className="p-3">
      <header className="pb-2 border-b border-[color:var(--border)] mb-2">
        <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Ceiling</p>
        <h3 className="text-sm font-semibold">False ceiling</h3>
      </header>
      <ToggleField
        label="Enabled"
        value={enabled}
        onChange={(v) =>
          setFalseCeiling(roomId, v ? { enabled: true, dropMm: drop, color, lights } : null)
        }
      />
      {enabled && (
        <>
          <SectionHeader title="Geometry" />
          <NumberField label="Drop" value={drop} onChange={(dropMm) => setFalseCeiling(roomId, { enabled, dropMm, color, lights })} min={50} max={1000} step={10} />
          <ColorField label="Color" value={color} onChange={(c) => setFalseCeiling(roomId, { enabled, dropMm: drop, color: c, lights })} />
          <NumberField label="Lights" value={lights} onChange={(l) => setFalseCeiling(roomId, { enabled, dropMm: drop, color, lights: l })} min={0} max={64} step={1} unit="" />
        </>
      )}
    </div>
  );
}
