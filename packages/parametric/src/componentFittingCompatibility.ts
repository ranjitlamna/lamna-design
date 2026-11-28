import type { MetalDrawerProfile, Module } from '@lamna/types';
import { RUNNER_ARTICLES } from './builtInSupplyCatalog.js';
import { defaultBlindShutterWidth, drawerCavityDepth, isBlindCorner, isSlidingWardrobe, SHUTTER_GAP_MM, slugOf } from './carcassConstruction.js';
import { resolveCabinetStack } from './cabinetStack.js';
import { bottleTemplate, catalogueDrawerVariant, cornerProfiles, drawerSystemFamilies, hettichDrawerPlanningProfile, manufacturerMetalDrawers, narrowTandem, tandemBox, wireBottleSku } from './componentFittingProfiles.js';

const runnerFamilyId = (runner: (typeof RUNNER_ARTICLES)[number]) =>
  'runner-' + (runner.brand + '-' + runner.name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');

export const runnerFamilies = [...new Map(RUNNER_ARTICLES.map(runner =>
  [runnerFamilyId(runner), { id: runnerFamilyId(runner), label: runner.brand + ' ' + runner.name }] as const)).values()];

export function resolveDrawerRunner(mod: Module, familyId: string) {
  if (mod.drawers < 1 || bottleTemplate(mod.catalogItemId) || slugOf(mod.catalogItemId).startsWith('ktandem-base-')) return;
  const clearDepth = drawerCavityDepth(mod);
  return RUNNER_ARTICLES.filter(runner => runnerFamilyId(runner) === familyId &&
    runner.nominalLength <= clearDepth - 40 && !componentFittingIssue(mod, runner.sku))
    .sort((a, b) => b.nominalLength - a.nominalLength)[0];
}

export function drawerBayClearHeight(mod: Pick<Module, 'type' | 'catalogItemId' | 'drawers' | 'height' | 'depth' | 'thick' | 'drawerFrontGapMm' | 'skirtingSpec'>) {
  if (mod.drawers < 1) return 0;
  const stack = resolveCabinetStack(mod);
  const plinth = stack.rule === 'includes-skirting' ? stack.skirtingMm : 0;
  const gaps = (mod.drawers - 1) * (mod.drawerFrontGapMm ?? SHUTTER_GAP_MM);
  return Math.max(0, (mod.height - 2 * mod.thick - plinth - gaps) / mod.drawers);
}

export function resolveDrawerSystem(mod: Module, familyId: string) {
  if (!mod.drawers || !slugOf(mod.catalogItemId).startsWith('ktandem-base-')) return;
  const family = drawerSystemFamilies.find(item => item.id === familyId);
  const maxLength = drawerCavityDepth(mod) - 40;
  const profileFor = (sku: string) => manufacturerMetalDrawers.find(item => item.profile.sku === sku)?.profile ??
    hettichDrawerPlanningProfile(sku, mod.thick);
  const variant = family && [...family.variants].sort(([a], [b]) => b - a).find(([length, sku]) => {
    if (length > maxLength) return false;
    const catalogue = catalogueDrawerVariant(sku);
    if (catalogue) return drawerBayClearHeight(mod) >= catalogue.height;
    const profile = profileFor(sku);
    return family.market && !profile ? false : !componentFittingIssue(mod, sku, profile);
  });
  if (!variant) return;
  const [length, sku] = variant;
  const entry = manufacturerMetalDrawers.find(item => item.profile.sku === sku);
  const catalogue = catalogueDrawerVariant(sku);
  return { length, sku, catalogue, id: entry?.id ?? catalogue?.id ?? (family?.market ? 'built-in:hettich-' + sku : undefined), profile: profileFor(sku) };
}

export function componentFittingOptions(mod: Pick<Module, 'catalogItemId' | 'drawers'> & Partial<Pick<Module, 'thick'>>,
  shared: Array<{ id: string; profile: MetalDrawerProfile }> = [],
): Array<{ sku: string; label: string; role: string; source: string; id?: string; profile?: MetalDrawerProfile }> {
  const slug = slugOf(mod.catalogItemId);
  if (bottleTemplate(mod.catalogItemId) === 'tandem') return [{ ...narrowTandem, role: 'narrow-tandem' }];
  if (isBlindCorner(mod)) return cornerProfiles.map(profile => ({ sku: profile.sku, label: profile.label, role: 'corner-pullout', source: profile.source }));
  if (slug.startsWith('ktandem-base-')) return [
    { sku: tandemBox.sku, label: 'Blum TANDEMBOX antaro M · 450 mm', role: 'tandem-box', source: tandemBox.source },
    ...[...manufacturerMetalDrawers, ...drawerSystemFamilies.flatMap(family => family.variants.flatMap(([, sku]) => {
      const profile = mod.thick == null ? undefined : hettichDrawerPlanningProfile(sku, mod.thick);
      return profile ? [{ id: 'built-in:hettich-' + sku, profile }] : [];
    })), ...shared].map(({ id, profile }) => ({
      id, sku: profile.sku, label: profile.brand + ' ' + profile.name, role: 'tandem-box', source: profile.source, profile,
    })),
  ];
  if (mod.drawers > 0 && !bottleTemplate(mod.catalogItemId)) {
    return RUNNER_ARTICLES.map(profile => ({
      sku: profile.sku, label: ('telescopic' in profile ? 'Telescopic · ' : 'Undermount · ') + profile.brand + ' ' + profile.name + ' · ' + profile.nominalLength + ' mm',
      role: 'runner', source: profile.source, id: 'built-in:' + profile.id,
    }));
  }
  return [];
}

export function componentFittingIssue(mod: Pick<Module, 'width' | 'height' | 'depth' | 'thick' | 'shelves' | 'drawers' | 'catalogItemId' |
  'catalogAccessoryRefs' | 'backOffsetMm' | 'backThickMm' | 'slidingFront' | 'shutterWidthMm' | 'type' | 'drawerFrontGapMm' | 'skirtingSpec'>, sku?: string, proposedProfile?: MetalDrawerProfile): string | undefined {
  const bottle = bottleTemplate(mod.catalogItemId);
  const clearW = mod.width - 2 * mod.thick;
  const clearH = mod.height - 2 * mod.thick;
  const clearD = drawerCavityDepth(mod);
  const between = (value: number, range: readonly [number, number]) => value >= range[0] && value <= range[1];
  if (bottle === 'wire') {
    const expected = wireBottleSku(mod.width);
    if (!expected) return 'Ebco wire baskets require a 150, 200, or 250 mm cabinet width.';
    if (sku?.startsWith('BPOSC2-') && sku !== expected) return sku + ' is a different cabinet width. Use ' + expected + '.';
    if (!sku && !mod.catalogAccessoryRefs?.some(ref => ref.hardwareSku === expected)) return 'Apply the width-matched Ebco basket ' + expected + ' before issue.';
  }
  if (bottle === 'tandem') {
    if (mod.width < 150 || mod.width > 200 || clearD < 500 || mod.shelves > 0 || mod.drawers > 0)
      return 'Ozone Slim Bottle Pull-Out requires a 150–200 mm cabinet, at least 500 mm clear depth, and an empty fitting bay.';
    if (sku === narrowTandem.sku) return;
    return 'Confirm the Ozone narrow tandem installation and panel cutting sheet before issue.';
  }
  const selected = sku ?? mod.catalogAccessoryRefs?.find(ref => ['tandem-box', 'corner-pullout', 'runner', 'slide'].includes(ref.role ?? ''))?.hardwareSku;
  if (!selected && slugOf(mod.catalogItemId).startsWith('ktandem-base-')) return 'Select a compatible metal drawer system before issuing this tandem base.';
  if (!selected) return;
  const profile = proposedProfile ?? mod.catalogAccessoryRefs?.find(ref => ref.role === 'tandem-box' && ref.hardwareSku === selected)?.metalDrawerProfile
    ?? manufacturerMetalDrawers.find(entry => entry.profile.sku === selected)?.profile ?? hettichDrawerPlanningProfile(selected, mod.thick);
  if (profile) {
    if (!slugOf(mod.catalogItemId).startsWith('ktandem-base-') || !mod.drawers || clearW < profile.clearWidth ||
      clearD < profile.depth || drawerBayClearHeight(mod) < profile.clearHeight) {
      return profile.brand + ' ' + profile.sku + ' requires a tandem base with at least ' + profile.clearWidth +
        ' mm clear width, ' + profile.depth + ' mm clear depth and ' + profile.clearHeight + ' mm clear height per drawer.';
    }
    if (!sku) return profile.sku + ' has cutting/planning data. Confirm the physical fitting and drilling datum before production issue.';
    return;
  }
  if (catalogueDrawerVariant(selected)) {
    return selected + ' is a catalogue selection. Confirm installed clearances and attach the exact cutting and mounting sheet before production.';
  }
  if (drawerSystemFamilies.some(family => family.market && family.variants.some(([, code]) => code === selected))) {
    return selected + ' is sized for planning. Attach the kit-specific cutting and mounting data before production issue.';
  }
  const corner = cornerProfiles.find(profile => profile.sku === selected);
  if (corner) {
    if (!isBlindCorner(mod)) return corner.label + ' requires a blind corner cabinet.';
    const opening = mod.shutterWidthMm ?? defaultBlindShutterWidth(mod.width, mod.depth);
    const compatible = between(clearW, corner.width) && between(clearD, corner.depth) && clearH >= corner.height &&
      (!('opening' in corner) || ([900, 1000].includes(mod.width) && between(opening, corner.opening)));
    if (!compatible || mod.shelves > 0 || mod.drawers > 0) {
      const depth = corner.depth[1] === Infinity ? 'at least ' + corner.depth[0] : corner.depth.join('–');
      const extra = 'opening' in corner ? ', 900 or 1000 mm cabinet width and ' + corner.opening.join('–') + ' mm shutter opening' : ', at least ' + corner.height + ' mm clear height';
      return corner.label + ' requires ' + corner.width.join('–') + ' mm clear width, ' + depth + ' mm clear depth' + extra +
        ', with no shelves or drawers in the fitting bay.';
    }
    return;
  }
  if (selected === tandemBox.sku) {
    if (!slugOf(mod.catalogItemId).startsWith('ktandem-base-') || mod.drawers < 1 || isSlidingWardrobe(mod) || mod.width < 300 || clearW <= tandemBox.backDeduction ||
        clearD < tandemBox.depth || drawerBayClearHeight(mod) < 98.5) {
      return 'Blum TANDEMBOX antaro M requires a standard drawer base at least 300 mm wide, at least 453 mm clear depth and 98.5 mm clear height per drawer.';
    }
    return;
  }
  if (slugOf(mod.catalogItemId).startsWith('ktandem-base-')) return 'The selected hardware does not contain a metal drawer cutting profile.';
  const runner = RUNNER_ARTICLES.find(profile => profile.sku === selected);
  if (runner && (mod.drawers < 1 || clearD < runner.depth ||
    clearW < runner.deduction + ('telescopic' in runner ? 2 * Math.min(mod.thick, runner.sideLimit) : 0) + 40)) {
    return runner.brand + ' ' + runner.sku + ' requires a drawer bay with at least ' + runner.depth + ' mm clear depth and enough width for the drawer and side clearances.';
  }
}
