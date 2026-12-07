import { useState } from 'react';
import { doorTypeKey, openingTypeLabel, openingPlacementError, windowTypeKey, wallSetout, wallLength, windowPositionWithinWall, type OpeningKind, type WallSetout } from '@lamna/parametric';
import type { Door, Space, WindowOpening } from '@lamna/types';
import { NumberField } from './Field';

type OpeningProps = { room: Space; opening: Door | WindowOpening; kind: OpeningKind; update: (patch: Partial<WindowOpening>) => void };

export function OpeningOffsetField({ room, opening, kind, update, span, side, compact }: OpeningProps & {
  span: WallSetout; side: 'start' | 'end'; compact?: boolean;
}) {
  const fromStart = side === 'start';
  const position = (n: number) => fromStart ? span.start + n : span.end - opening.width - n;
  const reference = span.datum === 'Inside faces' ? 'inside' : span.datum === 'Arc length' ? 'arc' : 'wall';
  return <NumberField label={(compact ? 'Plan distance from ' : 'From ') + reference + ' ' + side}
    value={fromStart ? opening.position - span.start : span.end - opening.position - opening.width}
    min={0} precision={3} compact={compact} reviewSharedChanges
    validate={n => n < 0 ? 'Enter a nonnegative distance.' : openingPlacementError(room, { ...opening, position: position(n) }, kind, span)}
    onChange={n => update({ position: position(n) })} />;
}

export function OpeningGeometryFields({ room, opening, kind, update }: OpeningProps) {
  const [useAxis, setUseAxis] = useState(false);
  const wall = room.walls.find(w => w.id === opening.wallId);
  if (!wall) return <p role="alert">The host wall is missing.</p>;
  const span = wallSetout(wall, room.walls);
  const reference: WallSetout = useAxis && span.datum === 'Inside faces' ? { start: 0, end: wallLength(wall), datum: 'Wall axis' } : span;
  const validate = (patch: Partial<WindowOpening>) => openingPlacementError(room, { ...opening, ...patch }, kind, reference);
  const size = (label: string, prop: 'width' | 'height' | 'sillHeight', value: number, min: number, max: number) =>
    <NumberField label={label} value={value} min={min} max={max} precision={3} reviewSharedChanges
      validate={n => n < min || n > max ? 'Enter a value between ' + min + ' and ' + max + ' mm.' : validate({ [prop]: n })}
      onChange={n => update({ [prop]: n })} />;
  const currentIssue = openingPlacementError(room, opening, kind, reference);
  const fittedPosition = kind === 'window' ? windowPositionWithinWall(room, opening as WindowOpening, reference) : undefined;
  const procurementType = openingTypeLabel(room, kind === 'door' ? doorTypeKey(opening, wall) : windowTypeKey(opening, wall));
  return <>
    {procurementType && <p className="text-xs">Procurement type <strong>{procurementType}</strong></p>}
    {currentIssue && <p role="alert" className="py-1 text-xs text-amber-700">{currentIssue}</p>}
    {fittedPosition !== undefined && <button type="button" className="ws-btn" onClick={() => update({ position: fittedPosition })}>
      Move window to fit wall
    </button>}
    {span.datum === 'Inside faces' ? <label className="flex items-center justify-between text-xs">
      Measurement reference
      <select className="ws-input" value={useAxis ? 'axis' : 'face'} onChange={e => setUseAxis(e.target.value === 'axis')}>
        <option value="face">Inside wall faces</option><option value="axis">Wall axis endpoints</option>
      </select>
    </label> : <p className="text-xs text-[color:var(--muted-foreground)]">{span.datum === 'Arc length' ? 'Measured along the wall arc.' : 'Measured from wall axis endpoints.'}</p>}
    {(['start', 'end'] as const).map(side => <OpeningOffsetField key={side} {...{ room, opening, kind, update, side }} span={reference} />)}
    {size('Width', 'width', opening.width, kind === 'door' ? 400 : 300, kind === 'door' ? 3000 : 5000)}
    {size('Height', 'height', opening.height, kind === 'door' ? 1500 : 300, 3000)}
    <NumberField label="Frame thickness" value={opening.frameThickness ?? (kind === 'door' ? 60 : 50)}
      min={0} precision={3} reviewSharedChanges onChange={frameThickness => update({ frameThickness })} />
    {kind === 'window' && size('Sill height', 'sillHeight', (opening as WindowOpening).sillHeight ?? 900, 0, 2500)}
  </>;
}
