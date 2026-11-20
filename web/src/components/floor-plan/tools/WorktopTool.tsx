import { buildWorktopFromModules, getKwPrefs } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler } from './types';

/**
 * Click-to-build worktop. Picks all base cabinets within ~1.5m of the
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
    if (!room) return;
    const RADIUS = 1500;
    const candidates = room.modules.filter((m) => {
      if (m.type !== 'base') return false;
      const cx = m.x + m.width / 2;
      const cy = m.y + m.depth / 2;
      return Math.hypot(cx - world.x, cy - world.y) <= RADIUS;
    });
    if (candidates.length === 0) {
      return;
    }
    const kw = getKwPrefs(ds.state.kwPrefs, 'kitchen');
    const ct = kw?.countertopSpec;
    const wt = buildWorktopFromModules(candidates, {
      overhang: 20,
      thickness: ct?.thicknessMm ?? 40,
      edgeProfile: ct?.edgeProfile ?? 'eased',
      material: ct?.material ?? kw?.countertop ?? 'quartz-white',
      styles: room.moduleStyles,
    });
    if (!wt) return;
    ds.addWorktop(ctx.roomId, { ...wt, id: newId('wt') });
  },
};
