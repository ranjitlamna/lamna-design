import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace } from '../../../stores/workspace.store';
import { ModuleInspector } from './ModuleInspector';
import { RoomInspector } from './RoomInspector';
import { WallInspector } from './WallInspector';
import { DoorInspector } from './DoorInspector';
import { WindowInspector } from './WindowInspector';
import { TilingInspector } from './TilingInspector';
import { FalseCeilingInspector } from './FalseCeilingInspector';
import { DimensionInspector } from './DimensionInspector';
import { FillerInspector } from './FillerInspector';
import { WorktopInspector } from './WorktopInspector';
import {
  AdjustmentsHorizontalIcon,
  CursorArrowRippleIcon,
} from '@heroicons/react/24/outline';

/**
 * Right-zone "Inspector" — switches its body based on the workspace's
 * `selection.kind`. Defaults to the room inspector when only a room is
 * selected, and an empty state when nothing is selected.
 */
export function Inspector() {
  const selection = useWorkspace((s) => s.selection);
  const selectionMulti = useWorkspace((s) => s.selectionMulti);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);

  if (selectionMulti.length > 1) {
    return <MultiSelectInspector count={selectionMulti.length} />;
  }

  // Inspector treats the design store's selectedModuleId as the implicit
  // "module" selection so legacy click-on-module flows keep working.
  const effectiveKind =
    selection.kind === 'none' && selectedModuleId
      ? 'module'
      : selection.kind === 'none' && selectedRoomId
        ? 'room'
        : selection.kind;

  switch (effectiveKind) {
    case 'module':
    case 'wardrobe-internal':
      return <ModuleInspector />;
    case 'room':
      return <RoomInspector />;
    case 'wall':
      return <WallInspector wallId={selection.id} />;
    case 'door':
      return <DoorInspector doorId={selection.id} />;
    case 'window':
      return <WindowInspector windowId={selection.id} />;
    case 'tiling':
      return <TilingInspector wallId={selection.id} />;
    case 'falseCeiling':
      return <FalseCeilingInspector />;
    case 'dimension':
      return <DimensionInspector dimensionId={selection.id} />;
    case 'filler':
      return <FillerInspector fillerId={selection.id} roomId={selection.parentId ?? selectedRoomId ?? ''} />;
    case 'worktop':
      return <WorktopInspector worktopId={selection.id} roomId={selection.parentId ?? selectedRoomId ?? ''} />;
    default:
      return <EmptyState />;
  }
}

function MultiSelectInspector({ count }: { count: number }) {
  return (
    <div className="p-4 space-y-2 text-xs">
      <div className="font-semibold text-[color:var(--foreground)]">{count} items selected</div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Marquee or Shift-click multi-select. Bulk property editing will follow in a later
        pass. Press Delete to remove all selected items, or click empty plan space to
        clear.
      </p>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="p-6 text-center space-y-3">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[color:var(--muted)] text-[color:var(--muted-foreground)]">
        <CursorArrowRippleIcon className="size-6" />
      </div>
      <p className="text-sm font-medium text-[color:var(--foreground)]">
        Nothing selected
      </p>
      <p className="text-xs text-[color:var(--muted-foreground)]">
        Pick a room, wall, door or module on the canvas to edit its properties.
      </p>
      <div className="flex items-center justify-center gap-1 text-[10px] text-[color:var(--muted-foreground)] uppercase tracking-wider">
        <AdjustmentsHorizontalIcon className="size-3" />
        Inspector
      </div>
    </div>
  );
}
