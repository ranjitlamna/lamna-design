import { useDesignStore } from '../../../stores/design.store';
import { NumberField, ColorField, SectionHeader } from './Field';
import { tileJointOrigin } from '@lamna/parametric';
import { TilingPatternSchema } from '@lamna/types';

/**
 * Tiling inspector: targets the wall-treatment tile pattern of a wall (the
 * existing data model). Phase D will add floor-tiling polygons on top.
 */
export function TilingInspector({ wallId }: { wallId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const treatment = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === s.selectedRoomId)?.wallTreatments?.find((t) => t.wallId === wallId)
  );
  const setTilePattern = useDesignStore((s) => s.setWallTilePattern);
  const floor = useDesignStore(s => s.state.rooms.find(r => r.id === s.selectedRoomId)?.floorTilings?.find(t => t.id === wallId));
  const updateFloor = useDesignStore(s => s.updateFloorTiling);

  if (!roomId) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Pick a wall.</p>;
  }
  const tile = treatment?.tilePattern;
  if (floor) {
    const origin = tileJointOrigin(floor);
    return <div className="space-y-1 p-3">
      <SectionHeader title="Floor tile setting-out" />
      <label className="block text-xs">Layout pattern
        <select className="ws-input" value={floor.pattern ?? 'grid'} onChange={e =>
          updateFloor(roomId,wallId,{ pattern: TilingPatternSchema.parse(e.target.value), origin })}>
          {TilingPatternSchema.options.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <NumberField label="Tile width" value={floor.tileWidth} min={1} onChange={tileWidth => updateFloor(roomId,wallId,{ tileWidth })} />
      <NumberField label="Tile height" value={floor.tileHeight} min={1} onChange={tileHeight => updateFloor(roomId,wallId,{ tileHeight })} />
      <NumberField label="Grout width" value={floor.grout} min={0} max={50} onChange={grout => updateFloor(roomId,wallId,{ grout })} />
      <NumberField label="Joint origin X" value={origin.x} onChange={x => updateFloor(roomId,wallId,{ origin:{...origin,x} })} />
      <NumberField label="Joint origin Y" value={origin.y} onChange={y => updateFloor(roomId,wallId,{ origin:{...origin,y} })} />
      <NumberField label="Layout rotation" value={floor.rotation ?? 0} min={-180} max={180} unit="°" onChange={rotation => updateFloor(roomId,wallId,{ rotation, origin })} />
      <ColorField label="Tile colour" value={floor.color} onChange={color => updateFloor(roomId,wallId,{ color })} />
      {floor.pattern && !['grid','running-bond'].includes(floor.pattern) && <p className="text-xs">The issued plan requires a separate setting-out detail for this pattern.</p>}
    </div>;
  }

  return (
    <div className="p-3">
      <header className="pb-2 border-b border-[color:var(--border)] mb-2">
        <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Wall tiling</p>
        <h3 className="text-sm font-semibold">on wall {wallId.slice(0, 6)}</h3>
      </header>

      {!tile ? (
        <button
          type="button"
          onClick={() =>
            setTilePattern(roomId, wallId, {
              tileWidth: 300,
              tileHeight: 600,
              grout: 2,
              color: '#ffffff',
            })
          }
          className="w-full rounded-md bg-[color:var(--primary)] px-2 py-1.5 text-xs text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)]"
        >
          Add tile pattern
        </button>
      ) : (
        <>
          <SectionHeader title="Tile" />
          <NumberField label="Tile W" value={tile.tileWidth} onChange={(tileWidth) => setTilePattern(roomId, wallId, { ...tile, tileWidth })} min={50} max={2000} step={10} />
          <NumberField label="Tile H" value={tile.tileHeight} onChange={(tileHeight) => setTilePattern(roomId, wallId, { ...tile, tileHeight })} min={50} max={2000} step={10} />
          <NumberField label="Grout" value={tile.grout} onChange={(grout) => setTilePattern(roomId, wallId, { ...tile, grout })} min={0} max={50} step={1} />
          <ColorField label="Color" value={tile.color} onChange={(color) => setTilePattern(roomId, wallId, { ...tile, color })} />
          <button
            type="button"
            onClick={() => setTilePattern(roomId, wallId, null)}
            className="mt-2 text-[11px] text-red-600 hover:text-red-700"
          >
            Remove tile pattern
          </button>
        </>
      )}
    </div>
  );
}
