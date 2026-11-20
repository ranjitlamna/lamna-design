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
