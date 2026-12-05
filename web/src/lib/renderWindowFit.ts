import { openingTag, wallLength } from '@lamna/parametric';
import type { Space } from '@lamna/types';

/** Rough opening along the wall, before frames and glazing. */
export function clippedDaylightWindows(room: Space) {
  return (room.windows ?? []).flatMap((w, i) => {
    const wall = room.walls.find(wall => wall.id === w.wallId);
    if (w.hidden || !wall || wall.hidden) return [];
    const width = Math.max(0, Math.min(wallLength(wall), w.position + w.width) - Math.max(0, w.position));
    if (w.width - width < .01) return [];
    return [{ id: w.id, tag: openingTag('window', i, room.drawingWindowNumbers?.[w.id]), width, specified: w.width }];
  });
}
