import { useDesignStore } from '../../../stores/design.store';
import { NumberField, ColorField, SectionHeader } from './Field';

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

  if (!roomId) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Pick a wall.</p>;
  }
  const tile = treatment?.tilePattern;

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
