import type { Pull } from '@lamna/types';

/**
 * Built-in pull (handle / knob) presets surfaced from the module
 * inspector. Real customers will eventually swap this for a
 * server-driven hardware catalog, but the shape mirrors what the
 * existing `ModuleStyle.pull` field expects so we can swap without
 * touching the renderer.
 */
export interface PullPreset {
  id: string;
  label: string;
  description: string;
  config: Pull;
}

export const PULL_CATALOG: PullPreset[] = [
  {
    id: 'bar-128-brushed',
    label: 'Bar · 128 mm',
    description: 'Slim brushed-steel bar handle. Best on contemporary slab fronts.',
    config: { kind: 'bar', size: 128, position: 'top', finish: 'brushed-steel' },
  },
  {
    id: 'bar-192-matte-black',
    label: 'Bar · 192 mm matte black',
    description: 'Long matte-black bar handle for tall pantry / wardrobe doors.',
    config: { kind: 'bar', size: 192, position: 'center', finish: 'matte-black' },
  },
  {
    id: 'knob-32-brass',
    label: 'Knob · 32 mm brass',
    description: 'Aged brass knob; pairs well with shaker fronts.',
    config: { kind: 'knob', size: 32, position: 'center', finish: 'aged-brass' },
  },
  {
    id: 'finger-pull',
    label: 'Finger pull',
    description: 'Routed finger groove on the top edge — handle-less look.',
    config: { kind: 'finger', size: 60, position: 'top', finish: 'self' },
  },
  {
    id: 'recessed-flush',
    label: 'Recessed flush',
    description: 'Recessed flush pull mortised into the door face.',
    config: { kind: 'recessed', size: 96, position: 'side', finish: 'matte-black' },
  },
  {
    id: 'none',
    label: 'No hardware',
    description: 'Push-to-open mechanism; no visible pull.',
    config: { kind: 'none', size: 1, position: 'top' },
  },
];

export function findPullPreset(p?: Partial<Pull>): PullPreset | undefined {
  if (!p) return undefined;
  return PULL_CATALOG.find((preset) => preset.config.kind === p.kind && preset.config.size === p.size && preset.config.position === p.position);
}
