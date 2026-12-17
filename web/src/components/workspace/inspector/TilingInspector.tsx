import { useDesignStore } from '../../../stores/design.store';
import { NumberField, ColorField, SectionHeader } from './Field';
import { floorFinishRoughness, patternedTileIssue, supportsOakBoardBevel, tileJointOrigin, worktopDefaultRepeatMm, worktopMarbleTexture } from '@lamna/parametric';
import { FloorSurfaceMaterialSchema, TileFinishSchema, TilingPatternSchema, WallTileMaterialSchema, type FloorTiling, type WallTreatment } from '@lamna/types';

type TileAppearance = Pick<FloorTiling, 'finish' | 'groutColor'>;

function TileAppearanceFields({ tile, onChange, wall = false }: {
  tile: TileAppearance;
  onChange: (patch: Partial<TileAppearance>) => void;
  wall?: boolean;
}) {
  const finishLabel = wall ? 'Wall tile finish' : 'Tile finish';
  return <>
    <label className="block text-xs">{finishLabel}
      <select aria-label={finishLabel} className="ws-input capitalize" value={tile.finish ?? 'satin'}
        onChange={event => onChange({ finish: TileFinishSchema.parse(event.target.value) })}>
        {TileFinishSchema.options.map(finish => <option key={finish} value={finish}>{finish}</option>)}
      </select>
    </label>
    <ColorField label={wall ? 'Wall grout colour' : 'Grout colour'} value={tile.groutColor ?? '#898681'}
      onChange={groutColor => onChange({ groutColor })} />
  </>;
}

export function TilingInspector({ wallId }: { wallId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const treatment = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === s.selectedRoomId)?.wallTreatments?.find((t) => t.wallId === wallId && !t.shapeMask)
  );
  const floor = useDesignStore(s => s.state.rooms.find(r => r.id === s.selectedRoomId)?.floorTilings?.find(t => t.id === wallId));
  const roomFinish = useDesignStore(s => s.state.rooms.find(r => r.id === s.selectedRoomId)?.floorFinishId);
  const updateFloor = useDesignStore(s => s.updateFloorTiling);

  if (!roomId) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Pick a wall.</p>;
  }
  if (floor) {
    const origin = tileJointOrigin(floor);
    const issue = patternedTileIssue(floor);
    return <div className="space-y-1 p-3">
      <SectionHeader title="Floor tile setting-out" />
      <label className="block text-xs">Layout pattern
        <select className="ws-input" value={floor.pattern ?? 'grid'} onChange={e =>
          updateFloor(roomId,wallId,{ pattern: TilingPatternSchema.parse(e.target.value), origin })}>
          {TilingPatternSchema.options.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label className="block text-xs">Surface material
        <select className="ws-input" value={floor.surfaceMaterial ?? 'ceramic'} onChange={event =>
          updateFloor(roomId, wallId, { surfaceMaterial: FloorSurfaceMaterialSchema.parse(event.target.value) })}>
          <option value="ceramic">Ceramic</option>
          <option value="natural-oak">Natural oak</option>
          <option value="grey-marble">Grey marble</option>
          <option value="white-marble">White marble</option>
          <option value="beige-travertine">Beige travertine</option>
          <option value="concrete-paver">Concrete paver</option>
          <option value="room-finish">Use room finish</option>
        </select>
      </label>
      {(worktopMarbleTexture(floor.surfaceMaterial ?? '') || floor.surfaceMaterial === 'concrete-paver') &&
        <NumberField label="Surface sample size" unit="mm" min={50} max={10000}
        value={floor.stoneRepeatMm ?? (floor.surfaceMaterial === 'concrete-paver' ? 4000 : worktopDefaultRepeatMm(worktopMarbleTexture(floor.surfaceMaterial ?? '')))}
        onChange={stoneRepeatMm => updateFloor(roomId, wallId, { stoneRepeatMm })} />}
      {floor.surfaceMaterial === 'natural-oak' && <>
        <label className="block text-xs">Oak grain
          <select aria-label="Oak grain" className="ws-input" value={floor.woodGrain ?? 'cathedral'}
            onChange={event => updateFloor(roomId, wallId, { woodGrain: event.target.value === 'plain' ? 'plain' : undefined })}>
            <option value="cathedral">Cathedral grain</option>
            <option value="plain">Plain grain</option>
          </select>
        </label>
        <NumberField label="Oak sample size" unit="mm" min={50} max={10000}
          value={floor.woodRepeatMm ?? 1800} onChange={woodRepeatMm => updateFloor(roomId, wallId, { woodRepeatMm })} />
        <NumberField label="Oak directional sheen in renders" unit="%" min={0} max={100} precision={0}
          value={floor.woodSheenPercent ?? 0}
          onChange={value => updateFloor(roomId, wallId, { woodSheenPercent: value || undefined })} />
        {supportsOakBoardBevel(floor) && <NumberField label="Oak board edge chamfer" unit="mm" min={0} max={2}
          step={.05} precision={2} value={floor.woodEdgeBevelMm ?? 0}
          onChange={value => updateFloor(roomId, wallId, { woodEdgeBevelMm: value || undefined })} />}
      </>}
      {floor.surfaceMaterial === 'room-finish' && <>
        <ColorField label="Room finish tint" value={floor.roomFinishTint ?? '#ffffff'}
          onChange={roomFinishTint => updateFloor(roomId, wallId, { roomFinishTint: roomFinishTint === '#ffffff' ? undefined : roomFinishTint })} />
        {roomFinish && <NumberField label="Finish relief" unit="%" min={0} max={100}
          value={floor.roomFinishReliefPercent ?? 100}
          onChange={value => updateFloor(roomId, wallId, { roomFinishReliefPercent: value === 100 ? undefined : value })} />}
        {!roomFinish && <p role="status" className="text-xs text-amber-700">Select a floor finish in Room settings.</p>}
        <NumberField label="Finish sample width" unit="mm" min={50} max={10000}
          value={floor.roomFinishRepeat?.widthMm ?? 1000}
          onChange={widthMm => updateFloor(roomId, wallId, { roomFinishRepeat: { widthMm, heightMm: floor.roomFinishRepeat?.heightMm ?? 1000 } })} />
        <NumberField label="Finish sample height" unit="mm" min={50} max={10000}
          value={floor.roomFinishRepeat?.heightMm ?? 1000}
          onChange={heightMm => updateFloor(roomId, wallId, { roomFinishRepeat: { widthMm: floor.roomFinishRepeat?.widthMm ?? 1000, heightMm } })} />
      </>}
      <NumberField label={floor.pattern === 'hexagon' ? 'Tile width (tip to tip)' : 'Tile width'} value={floor.tileWidth} min={1} onChange={tileWidth => updateFloor(roomId,wallId,{ tileWidth })} />
      <NumberField label={floor.pattern === 'hexagon' ? 'Tile height (flat to flat)' : 'Tile height'} value={floor.tileHeight} min={1} onChange={tileHeight => updateFloor(roomId,wallId,{ tileHeight })} />
      <NumberField label="Grout width" value={floor.grout} min={0} max={50} onChange={grout => updateFloor(roomId,wallId,{ grout })} />
      <NumberField label="Joint origin X" value={origin.x} onChange={x => updateFloor(roomId,wallId,{ origin:{...origin,x} })} />
      <NumberField label="Joint origin Y" value={origin.y} onChange={y => updateFloor(roomId,wallId,{ origin:{...origin,y} })} />
      <NumberField label="Layout rotation" value={floor.rotation ?? 0} min={-180} max={180} unit="°" onChange={rotation => updateFloor(roomId,wallId,{ rotation, origin })} />
      {(floor.surfaceMaterial !== 'room-finish' || !roomFinish) &&
        <ColorField label="Tile colour" value={floor.color} onChange={color => updateFloor(roomId,wallId,{ color })} />}
      <TileAppearanceFields tile={floor} onChange={appearance => updateFloor(roomId, wallId, appearance)} />
      <NumberField label="Tile face roughness" unit="" min={0} max={1} step={.01} precision={2}
        value={floor.surfaceRoughness ?? floorFinishRoughness(floor.finish ?? 'satin')}
        onChange={surfaceRoughness => updateFloor(roomId, wallId, { surfaceRoughness })} />
      {floor.surfaceRoughness !== undefined && <button type="button" className="ws-btn" onClick={() =>
        updateFloor(roomId, wallId, { surfaceRoughness: undefined })}>Use preset roughness</button>}
      {floor.surfaceMaterial === 'natural-oak' && floor.finish !== 'matte' && <>
        <NumberField label="Oak coat roughness" unit="" min={0} max={1} step={.01} precision={2}
          value={floor.woodCoatRoughness ?? (floor.finish === 'polished' ? .14 : .27)}
          onChange={woodCoatRoughness => updateFloor(roomId, wallId, { woodCoatRoughness })} />
        {floor.woodCoatRoughness !== undefined && <button type="button" className="ws-btn" onClick={() =>
          updateFloor(roomId, wallId, { woodCoatRoughness: undefined })}>Use preset coat roughness</button>}
      </>}
      {issue && <p role="status" className="text-xs text-amber-700">{issue}</p>}
    </div>;
  }

  return (
    <div className="p-3">
      <WallTilingFields roomId={roomId} wallId={wallId} tile={treatment?.tilePattern} />
    </div>
  );
}

export function WallTilingFields({ roomId, wallId, tile, onChange }: {
  roomId: string;
  wallId: string;
  tile?: WallTreatment['tilePattern'];
  onChange?: (tile: NonNullable<WallTreatment['tilePattern']> | null) => void;
}) {
  const setTilePattern = useDesignStore((s) => s.setWallTilePattern);
  const changeTile = onChange ?? (pattern => setTilePattern(roomId, wallId, pattern));
  return (
    <>
      <SectionHeader title="Wall tiling" />
      {!tile ? (
        <button
          type="button"
          onClick={() =>
            changeTile({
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
          <label className="block text-xs">Wall tile material
            <select className="ws-input" value={tile.surfaceMaterial ?? 'ceramic'} onChange={event =>
              changeTile({ ...tile, surfaceMaterial: WallTileMaterialSchema.parse(event.target.value) })}>
              <option value="ceramic">Ceramic</option><option value="grey-marble">Grey marble</option><option value="white-marble">White marble</option>
              <option value="beige-travertine">Beige travertine</option>
            </select>
          </label>
          {worktopMarbleTexture(tile.surfaceMaterial ?? '') && <NumberField label="Wall stone sample size" unit="mm" min={50} max={10000}
            value={tile.stoneRepeatMm ?? worktopDefaultRepeatMm(worktopMarbleTexture(tile.surfaceMaterial ?? ''))}
            onChange={stoneRepeatMm => changeTile({ ...tile, stoneRepeatMm })} />}
          <NumberField label="Wall tile width" value={tile.tileWidth} onChange={(tileWidth) => changeTile({ ...tile, tileWidth })} min={50} max={2000} step={10} />
          <NumberField label="Wall tile height" value={tile.tileHeight} onChange={(tileHeight) => changeTile({ ...tile, tileHeight })} min={50} max={2000} step={10} />
          <NumberField label="Wall grout width" value={tile.grout} onChange={(grout) => changeTile({ ...tile, grout })} min={0} max={50} step={1} />
          <ColorField label="Wall tile colour" value={tile.color} onChange={(color) => changeTile({ ...tile, color })} />
          <TileAppearanceFields wall tile={tile} onChange={appearance => changeTile({ ...tile, ...appearance })} />
          <button
            type="button"
            onClick={() => changeTile(null)}
            className="mt-2 text-[11px] text-red-600 hover:text-red-700"
          >
            Remove tile pattern
          </button>
        </>
      )}
    </>
  );
}
