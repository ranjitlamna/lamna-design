import type { DesignState, Module, Space } from '@lamna/types';
import { buildKitchenRunModules, type KitchenRunKitOptions } from './kitchenRunKit';
import { dispatchOpenKwWizard } from './kwWizardPrompt';

export interface PlaceKitchenRunResult {
  modules: Module[];
  summary: string;
  gapMm: number;
}

/** Shared kitchen-run macro for Catalog panel + SketchUp Build menu (rev 12 P0). */
export function placeKitchenRunInRoom(
  room: Space,
  kwPrefs: DesignState['kwPrefs'],
  opts?: KitchenRunKitOptions
): PlaceKitchenRunResult | null {
  const result = buildKitchenRunModules(room, kwPrefs, opts);
  if (!result) return null;

  const modules = [
    ...result.tallModules,
    ...result.baseModules,
    ...result.applianceModules,
    ...result.wallModules,
    ...result.loftModules,
  ];

  const summary =
    `${result.tallModules.length} tall · ${result.baseModules.length} bases · ${result.applianceModules.length} appliance · ${result.wallModules.length} wall · ${result.loftModules.length} loft` +
    (result.gapMm > 0 ? ` · ${Math.round(result.gapMm)} mm gaps` : '');

  return { modules, summary, gapMm: result.gapMm };
}

export function dispatchKitchenRunPlaced(): void {
  dispatchOpenKwWizard({ reason: 'kitchen-run' });
}

/** Gaps above this are a filler decision, not a finished run. */
export const WIDE_RUN_GAP_MM = 100;

export function wideRunGapPrompt(result: PlaceKitchenRunResult): string | null {
  if (result.gapMm <= WIDE_RUN_GAP_MM) return null;
  return `This run places ${result.modules.length} units with ${Math.round(result.gapMm)} mm gaps. Cancel to change cabinet widths or the wall first. Place the run anyway?`;
}

/** Returns null when the designer cancels a wide-gap preview. */
export function modulesForKitchenRunCommit(result: PlaceKitchenRunResult): Module[] | null {
  const prompt = wideRunGapPrompt(result);
  if (prompt && typeof window !== 'undefined' && !window.confirm(prompt)) return null;
  if (!prompt) return result.modules;
  return result.modules.map((mod) => ({
    ...mod,
    placementWarnings: [...new Set([...(mod.placementWarnings ?? []), 'wide-run-gap'])].slice(0, 8),
  }));
}
