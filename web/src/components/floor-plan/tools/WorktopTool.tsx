import { supportsWorktop, buildWorktopRun, getKwPrefs, modulePlanCenter, worktopReplacesAutomaticTop } from '@lamna/parametric';
import { toast } from 'sonner';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler } from './types';

/**
 * Click-to-build worktop. Picks the nearest eligible cabinet within 1.5 m of the
 * click point, runs them through `buildWorktopFromModules`, and drops
 * the resulting slab into the active room. The threshold lets users
 * lay multiple worktops by clicking on each cabinet run separately
 * without having to manually marquee-select first.
 *
 * Wall cabinets and tall pantry units are excluded — they don't carry
 * a counter top in any kitchen we've ever seen.
 */
export const worktopTool: ToolHandler = {
  cursor: 'copy',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    const room = ds.state.rooms.find((r) => r.id === ctx.roomId);
    if (!room) {
      toast.message('Worktop needs the room that holds the base units.');
      return;
    }
    const RADIUS = 1500;
    const bases = room.modules.filter(supportsWorktop);
    const nearest = bases.map(module => {
      const center = modulePlanCenter(module);
      return { module, distance: Math.hypot(center.x - world.x, center.y - world.y) };
    }).sort((a, b) => a.distance - b.distance)[0];
    if (!nearest || nearest.distance > RADIUS) {
      toast.message('No base cabinet within 1.5 m of the click.');
      return;
    }
    if (room.worktops?.some(top => worktopReplacesAutomaticTop(top, nearest.module))) {
      toast.message('This cabinet already has a worktop.');
      return;
    }
    const kw = getKwPrefs(ds.state.kwPrefs, 'kitchen');
    const wt = buildWorktopRun(room, nearest.module, {
      ...kw?.countertopSpec,
      material: kw?.countertopSpec?.material ?? kw?.countertop,
    });
    if (!wt) {
      toast.message('The selected run needs separate slabs. Check the gaps between its base cabinets.');
      return;
    }
    const placed = ds.addWorktop(ctx.roomId, {
      ...wt,
      id: newId('wt'),
    });
    if (!placed) return;
    const shape = wt.polygon.length > 4 ? 'L' : 'straight';
    const openings = wt.cutouts?.length ?? 0;
    const count = wt.sourceModuleIds?.length ?? 1;
    toast.success(
      openings > 0
        ? `Saved a ${shape} worktop with ${openings} opening${openings === 1 ? '' : 's'}.`
        : `Saved a ${shape} worktop over ${count} base unit${count === 1 ? '' : 's'}.`
    );
  },
};
