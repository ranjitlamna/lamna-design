import type { Module } from '@lamna/types';

/** Shop-readable module label for Plus SpaceItem.name and job tree UI. */
export function moduleDisplayName(mod: Pick<Module, 'id' | 'type' | 'width' | 'height' | 'depth' | 'displayName'>): string {
  const custom = mod.displayName?.trim();
  if (custom) return custom.slice(0, 120);
  const type = mod.type.replace(/_/g, ' ');
  return `${type} ${mod.width}×${mod.height}×${mod.depth}`.slice(0, 120);
}
