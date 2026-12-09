import { usePlaceDecor, usePlaceLight } from '../../../hooks/usePlaceLight';
import { ManufacturerFitting } from '../ManufacturerFitting';
import { lpLaminateSwatchUrl, useLpLaminateCatalogue } from '../../../hooks/useLamnaPlus';
import { useEffect, useMemo, useRef, useState } from 'react';
import { runnerArticle, isBuiltInHinge } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import {
  CATALOG_SCOPE_KEYS,
  useCatalog,
  useCatalogTaxonomy,
  useDeleteCatalogItem,
  useHiddenBuiltIns,
  usePatchCatalogPurchasing,
  usePromoteCatalogToOrg,
  usePutHiddenBuiltIns,
  useSalesChannels,
} from '../../../hooks/useCatalog';
import { useDesign, usePatchDesignSalesChannel } from '../../../hooks/useDesigns';
import { newId } from '../../../lib/ids';
import { dispatchKitchenRunPlaced, modulesForKitchenRunCommit, placeKitchenRunInRoom } from '../../../lib/placeKitchenRun';
import { dispatchOpenKwWizard } from '../../../lib/kwWizardPrompt';
import { CATALOG_FOCUS_EVENT } from '../../../lib/catalogFocus';
import { decorSearchTerms } from '../../../lib/decorSearch';
import { buildDoorStyleMap, placeModule, placementWarningsField } from '../../../lib/modulePlacement';
import { roomPolygon } from '../../../lib/geometry';
import { initialFixturePosition } from '@lamna/parametric';
import { useFurnishQueue } from '../../floor-plan/tools/FurnishTool';
import {
  BUILTIN_CATALOG,
  BUILTIN_CATALOG_TAXONOMY,
  BUILTIN_CATEGORY_LABELS,
  BUILTIN_SUPPLY_CATALOG,
  DECOR_SEED,
  catalogThumbWebPath,
  applyCatalogModuleDefaults,
  applyKwPrefs,
  catalogDropModuleStyle,
  categoryForCatalogItem,
  componentCatalogTemplates,
  componentFittingIssue,
  componentFittingOptions,
  getKwPrefs,
  placementDepthMm,
  placeCatalogDecor,
} from '@lamna/parametric';
import type { CatalogItem, CatalogScope, Module } from '@lamna/types';
import { catalogueLightAt } from '../../../lib/placeCatalogLight';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CloudArrowUpIcon,
  EllipsisVerticalIcon,
  EyeIcon,
  EyeSlashIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  LinkIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { CatalogThumb } from './CatalogThumb';
import { LaminateRenderMaps } from './LaminateRenderMaps';
import { CatalogModelUploadRow } from './CatalogModelUploadRow';
import { SketchUpModelImport } from './SketchUpModelImport';
import { CatalogBrandsBar } from './CatalogBrandsBar';
import { CatalogBulkImport } from './CatalogBulkImport';
import { CatalogTaxonomyManage } from './CatalogTaxonomyManage';
import { toast } from 'sonner';
import { usePromoteCatalogToStockModule, useLpDesignLinks } from '../../../hooks/useLamnaPlus';
import { catalogPlacementRefusal } from '../../../lib/catalogPlacement';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useAuthStore } from '../../../stores/auth.store';

/**
 * Drag-and-drop / click-and-place catalog. Cards expose two ways to add a
 * module:
 *   1. Click the card body — drops at room origin (legacy behaviour).
 *   2. Click "Place" → activates the FurnishTool and the next click on the
 *      canvas drops the module at the cursor (snapped).
 * Cards are also `draggable` for true drag-from-panel onto the FloorPlan.
 */

/**
 * Catalog browser: compact area/category selects and a vertically scrollable
 * card grid. Click to add to the currently selected room.
 */
function hasCatalogPlacementDefaults(item: CatalogItem): boolean {
  const ff = item.defaultFaceFinish;
  const eb = item.defaultEdgeBands;
  return Boolean(
    (ff && Object.keys(ff).length > 0) ||
      (eb && Object.keys(eb).length > 0) ||
      Boolean(item.defaultDoorStyle)
  );
}

export function CatalogPanel() {
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const designState = useDesignStore((s) => s.state);
  const updateModule = useDesignStore((s) => s.updateModule);
  const addModule = useDesignStore((s) => s.addModule);
  const setModuleStyle = useDesignStore((s) => s.setModuleStyle);
  const setTool = useWorkspaceStore((s) => s.setTool);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const catalogSalesChannelId = useWorkspaceStore((s) => s.catalogSalesChannelId);
  const setCatalogSalesChannelId = useWorkspaceStore((s) => s.setCatalogSalesChannelId);
  const setPending = useFurnishQueue((s) => s.setPending);
  const taxQ = useCatalogTaxonomy();
  const delCatalog = useDeleteCatalogItem();
  const patchPurchasing = usePatchCatalogPurchasing();
  const hiddenQ = useHiddenBuiltIns();
  const putHidden = usePutHiddenBuiltIns();
  const designId = useOptionalDesignId();
  const designDetail = useDesign(designId);
  const salesChannelsQ = useSalesChannels();
  const patchDesignSalesChannel = usePatchDesignSalesChannel();
  const [filter, setFilter] = useState<string>('');
  const [showUpload, setShowUpload] = useState(false);
  const [showHidden, setShowHidden] = useState(false);

  const hiddenSet = useMemo(() => new Set(hiddenQ.data ?? []), [hiddenQ.data]);
  const isBuiltIn = (item: CatalogItem) =>
    Boolean((item as { builtIn?: boolean }).builtIn) || (item.id ? item.id.startsWith('built-in:') : false);
  // Three-level nav: Modular Furniture / Appliances / Decor → Section
  // (Kitchen, Bedroom, …) → Category leaf (kitchen-base, etc.). `all` at
  // any level skips that filter.
  const [groupSlug, setGroupSlug] = useState<string>('modular-furniture');
  const [sectionSlug, setSectionSlug] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  /** 5th-level Infurnia-style group filter under the selected category leaf. */
  const [groupFilterSlug, setGroupFilterSlug] = useState<string>('all');
  /** BI-C4 — multi-select scope chips; all selected = no `scopes` query (server + client show full library). */
  const [scopeKeys, setScopeKeys] = useState<CatalogScope[]>(() => [...CATALOG_SCOPE_KEYS]);
  const user = useAuthStore((s) => s.user);
  const canAdminCatalog = Boolean(user && useAuthStore.getState().hasRole('admin'));
  const canEditLaminateMaps = Boolean(user && useAuthStore.getState().hasRole('designer'));
  const promoteToOrg = usePromoteCatalogToOrg();

  const taxonomy = taxQ.data?.taxonomy ?? BUILTIN_CATALOG_TAXONOMY;
  const categoryLabels = useMemo(
    () => ({ ...BUILTIN_CATEGORY_LABELS, ...(taxQ.data?.categoryLabels ?? {}) }),
    [taxQ.data?.categoryLabels]
  );

  useEffect(() => {
    if (!taxonomy.some((g) => g.slug === groupSlug)) {
      const first = taxonomy[0]?.slug ?? 'modular-furniture';
      setGroupSlug(first);
      setSectionSlug('all');
      setCategory('all');
    }
  }, [taxonomy, groupSlug]);

  useEffect(() => {
    const onFocus = (e: Event) => {
      const detail = (e as CustomEvent<{ groupSlug?: string; sectionSlug?: string }>).detail ?? {};
      if (detail.groupSlug) setGroupSlug(detail.groupSlug);
      setSectionSlug(detail.sectionSlug ?? 'all');
      setCategory('all');
      openPanel('catalog', { toggle: false });
    };
    window.addEventListener(CATALOG_FOCUS_EVENT, onFocus);
    return () => window.removeEventListener(CATALOG_FOCUS_EVENT, onFocus);
  }, [openPanel]);

  const activeGroup = useMemo(
    () => taxonomy.find((g) => g.slug === groupSlug) ?? taxonomy[0]!,
    [taxonomy, groupSlug]
  );
  const activeSection = useMemo(
    () => activeGroup.sections.find((s) => s.slug === sectionSlug),
    [activeGroup, sectionSlug]
  );

  const catalogDomain = activeGroup.catalogDomain ?? 'module';
  const showSharedLaminates = catalogDomain === 'finish' && scopeKeys.includes('default') &&
    groupFilterSlug === 'all' && (category === 'all' || category === 'fin-laminate') &&
    (activeSection?.categories ?? activeGroup.sections.flatMap(section => section.categories)).some(leaf => leaf.slug === 'fin-laminate');
  const [laminatePage, setLaminatePage] = useState(1);
  const sharedLaminates = useLpLaminateCatalogue(filter.trim(), showSharedLaminates, undefined, laminatePage);
  const scopesForCatalog = useMemo(
    () => (scopeKeys.length === CATALOG_SCOPE_KEYS.length ? undefined : scopeKeys),
    [scopeKeys]
  );
  const effectiveSalesChannelId = useMemo(() => {
    const fromDesign = (designDetail.data?.salesChannelId ?? '').trim();
    if (fromDesign) return fromDesign;
    return catalogSalesChannelId.trim();
  }, [designDetail.data?.salesChannelId, catalogSalesChannelId]);

  const catalogQueryOpts = useMemo(
    () => ({
      scopes: scopesForCatalog,
      ...(effectiveSalesChannelId ? { salesChannelId: effectiveSalesChannelId } : {}),
    }),
    [scopesForCatalog, effectiveSalesChannelId]
  );
  const catalog = useCatalog(catalogDomain, catalogQueryOpts);

  const activePricingChannel = useMemo(() => {
    if (!effectiveSalesChannelId) return null;
    return (salesChannelsQ.data ?? []).find((c) => c.id === effectiveSalesChannelId) ?? null;
  }, [effectiveSalesChannelId, salesChannelsQ.data]);

  const priceFormatter = useMemo(() => {
    const code = activePricingChannel?.currencyCode?.trim() || 'INR';
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: code,
        maximumFractionDigits: 0,
      });
    } catch {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
      });
    }
  }, [activePricingChannel?.currencyCode]);

  const toggleCatalogScope = (key: CatalogScope) => {
    setScopeKeys((prev) => {
      const has = prev.includes(key);
      let next = has ? prev.filter((k) => k !== key) : [...prev, key];
      if (next.length === 0) next = [...CATALOG_SCOPE_KEYS];
      return next;
    });
  };

  // Always include the built-in decor seed so designers have furniture
  // immediately available without relying on server-seeded SKUs.
  const items = useMemo(() => {
    const remote = catalog.data ?? [];
    const have = new Set(remote.map((i) => i.id ?? i.name));
    const merged: CatalogItem[] = [...remote];
    const mergeClientModuleSeeds = catalogDomain === 'module';
    if (mergeClientModuleSeeds) {
      // The /v1/catalog endpoint returns the built-in library merged with the
      // platform-global DB catalog. We still merge
      // BUILTIN_CATALOG client-side as a safety net for offline mode + tests
      // where the API isn't reachable, deduped by id so we don't double-list.
      for (const d of BUILTIN_CATALOG) {
        const key = d.id ?? d.name;
        if (!have.has(key)) {
          merged.push(d.scope ? d : { ...d, scope: 'default' as const });
          have.add(key);
        }
      }
      for (const d of DECOR_SEED) {
        const key = d.id ?? d.name;
        if (!have.has(key)) {
          merged.push(d.scope ? d : { ...d, scope: 'default' as const });
          have.add(key);
        }
      }
    } else {
      for (const d of BUILTIN_SUPPLY_CATALOG) {
        if ((d.domain ?? 'module') !== catalogDomain) continue;
        const key = d.id ?? d.name;
        if (!have.has(key)) {
          merged.push(d.scope ? d : { ...d, scope: 'default' as const });
          have.add(key);
        }
      }
    }
    let out = merged.filter(item => !(item.domain === 'finish' && item.subCategory === 'fin-laminate') && !item.id?.startsWith('built-in:finish-'));
    if (scopeKeys.length < CATALOG_SCOPE_KEYS.length) {
      const allow = new Set(scopeKeys);
      out = out.filter((i) => allow.has(i.scope ?? 'default'));
    }
    if (showHidden) return out;
    // Drop built-ins that admins have hidden platform-wide. The server already
    // filters them out of /catalog, but BUILTIN_CATALOG / DECOR_SEED are merged
    // client-side too, so we also need to apply the gate here.
    const visible = out.filter((i) => !(i.id && hiddenSet.has(i.id)));
    return catalogDomain === 'module' ? componentCatalogTemplates(visible) : visible;
  }, [catalog.data, catalogDomain, hiddenSet, showHidden, scopeKeys]);
  // Categories surfaced inside the active section's chip strip.
  const sectionCategories = useMemo(() => {
    if (!activeSection) {
      // group=all OR section=all — flatten all categories of the active group.
      return activeGroup.sections.flatMap((s) => s.categories);
    }
    return activeSection.categories;
  }, [activeGroup, activeSection]);

  const activeCategoryLeaf = useMemo(
    () => (category === 'all' ? null : sectionCategories.find((c) => c.slug === category) ?? null),
    [sectionCategories, category]
  );

  /** Items matching area + type + search — used for 5th-level group chips (BI-C1: hide empty groups). */
  const baseFilteredForGroups = useMemo(() => {
    const categories = new Map((activeSection ? [activeSection] : activeGroup.sections)
      .flatMap(section => section.categories.map(leaf => [leaf.slug, section.label + ' ' + leaf.label] as const)));
    const words = filter.toLowerCase().split(/[\s·-]+/).filter(Boolean);
    return items.filter((i) => {
      const itemCategory = (i.category === catalogDomain ? i.subCategory ?? i.category : i.category) ?? '';
      if (!categories.has(itemCategory)) return false;
      if (category !== 'all' && itemCategory !== category) return false;
      if (words.length) {
        const description = [i.name, i.skuCode, itemCategory, i.subCategory, categories.get(itemCategory),
          decorSearchTerms(i.decorKind, itemCategory)]
          .filter(Boolean).join(' ').toLowerCase().replace(/[-·]/g, ' ');
        if (!words.every(word => description.includes(word))) return false;
      }
      return true;
    });
  }, [items, filter, category, activeGroup, activeSection, catalogDomain]);

  const stockLeafGroups = useMemo(() => {
    const leaf = activeCategoryLeaf;
    if (!leaf?.groups?.length) return [];
    const slugs = new Set(
      baseFilteredForGroups
        .map((i) => (i as { catalogGroupSlug?: string }).catalogGroupSlug)
        .filter((x): x is string => Boolean(x))
    );
    return leaf.groups.filter((g) => slugs.has(g.slug));
  }, [activeCategoryLeaf, baseFilteredForGroups]);

  useEffect(() => {
    if (groupFilterSlug === 'all') return;
    if (!stockLeafGroups.some((g) => g.slug === groupFilterSlug)) {
      setGroupFilterSlug('all');
    }
  }, [groupFilterSlug, stockLeafGroups]);

  const filtered = useMemo(() => {
    const leafGroups = activeCategoryLeaf?.groups;
    let list = baseFilteredForGroups;
    if (leafGroups && leafGroups.length > 0 && groupFilterSlug !== 'all') {
      list = list.filter(
        (i) => (i as { catalogGroupSlug?: string }).catalogGroupSlug === groupFilterSlug
      );
    }
    return list;
  }, [baseFilteredForGroups, activeCategoryLeaf, groupFilterSlug]);

  const [chosenVariants, setChosenVariants] = useState<Record<string, string>>({});
  const cards = useMemo(() => {
    const families = new Map<string, CatalogItem[]>();
    const rows: { family?: string; variants: CatalogItem[] }[] = [];
    for (const item of filtered) {
      const family = item.id?.match(/^(built-in:decor:collection-[a-z]+)-\d+-\d+-\d+$/)?.[1];
      if (!family) {
        rows.push({ variants: [item] });
        continue;
      }
      let variants = families.get(family);
      if (!variants) {
        variants = [];
        families.set(family, variants);
        rows.push({ family, variants });
      }
      variants.push(item);
    }
    return rows.map(row => ({
      ...row,
      item: row.variants.find(v => v.id && row.family && v.id === chosenVariants[row.family]) ??
        row.variants.find(v => row.family && v.id === row.family + '-2-0-0') ?? row.variants[0]!,
    }));
  }, [filtered, chosenVariants]);

  const addLight = usePlaceLight();
  const addDecor = usePlaceDecor();

  const refusePlacement = (item: CatalogItem) => {
    const reason = catalogPlacementRefusal(item);
    if (!reason) return false;
    toast.error(reason);
    return true;
  };

  const onAdd = (item: CatalogItem) => {
    if (refusePlacement(item)) return;
    if (!selectedRoomId) return;
    const dom = (item as { domain?: string }).domain ?? 'module';
    if (dom !== 'module' && !item.decorKind && !item.photometrics) {
      toast.info('Specification SKU', {
        description:
          'Hardware, finishes, core stock, and shutters live in the catalog for pricing and BOM — drop a module, decor piece, or light to place geometry on the plan.',
      });
      return;
    }
    // Decor catalog items create a `DecorInstance` instead of a module
    // (no cutlist participation, just a transform + catalog ref).
    if (item.decorKind) {
      const room = useDesignStore.getState().state.rooms.find((r) => r.id === selectedRoomId);
      if (!room) return;
      const poly = roomPolygon(room);
      let cx = 0, cy = 0;
      if (poly.length > 0) {
        for (const p of poly) { cx += p.x; cy += p.y; }
        cx /= poly.length;
        cy /= poly.length;
      }
      const inst = placeCatalogDecor(item, room, { x: cx, y: cy }, newId('decor'), selectedModuleId);
      addDecor(selectedRoomId, inst);
      return;
    }
    // Photometric catalog items create a light fixture instead of a module
    // so dragging a "Recessed downlight 12W" actually drops a working light.
    if (item.photometrics) {
      const room = useDesignStore.getState().state.rooms.find((r) => r.id === selectedRoomId);
      if (!room) return;
      addLight(selectedRoomId, catalogueLightAt(item.photometrics, initialFixturePosition(room), room));
      return;
    }
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === selectedRoomId);
    // Aim at the room's top-left AABB corner so the placement solver snaps
    // the cabinet flush into the corner. Successive adds slide right along
    // the top wall (instead of stacking at the centroid out in the middle of
    // the room), which is what users expect from "click to add".
    let desired = { x: 0, y: 0 };
    if (room) {
      const poly = roomPolygon(room);
      if (poly.length > 0) {
        let minX = Infinity, minY = Infinity;
        for (const p of poly) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
        }
        desired = { x: minX, y: minY };
      }
    }
    const cat0 = categoryForCatalogItem(item);
    const kw0 = cat0 ? getKwPrefs(useDesignStore.getState().state.kwPrefs, cat0) : undefined;
    const usePublishedCutlist =
      item.publishedCustomCutlist && item.publishedCustomCutlist.length > 0;
    const placeDepth = placementDepthMm(item);
    const placed = room
      ? placeModule({
          desired,
          width: item.defaultWidth,
          depth: placeDepth,
          orientation: 0,
          room,
          // No cursor here — force a wall snap so click-adds always line up
          // with a wall, and bump the gap a touch so successive cabinets
          // don't end up flush-but-fighting at sub-mm boundaries.
          wallSnapMm: 1_000_000,
          gapMm: 5,
          autoRotateNearWall: true,
          candidateType: usePublishedCutlist ? 'custom' : item.type,
          candidateDoorStyle: kw0?.shutterStyle,
          moduleDoorStyles: room ? buildDoorStyleMap(room) : undefined,
        })
      : { x: 0, y: 0 };
    const modId = newId('mod');
    const mod: Module = {
      id: modId,
      type: usePublishedCutlist ? 'custom' : item.type,
      x: placed.x,
      y: placed.y,
      width: item.defaultWidth,
      height: item.defaultHeight,
      depth: placeDepth,
      thick: item.defaultThick,
      shelves: item.defaultShelves,
      drawers: item.defaultDrawers,
      material: 'mdf-18',
      orientation: room ? ((placed as { suggestedOrientation?: number }).suggestedOrientation ?? 0) : 0,
      ...(item.customModuleId ? { customModuleId: item.customModuleId } : {}),
      ...(item.customPanels ? { customPanels: item.customPanels } : {}),
      ...(usePublishedCutlist ? { customPanels: item.publishedCustomCutlist } : {}),
      ...(item.publishedCustomPanelsRaw && item.publishedCustomPanelsRaw.length > 0
        ? { customPanelsRaw: item.publishedCustomPanelsRaw }
        : {}),
      ...(item.id ? { catalogItemId: item.id } : {}),
      ...(room ? placementWarningsField(placed as ReturnType<typeof placeModule>) : {}),
    };
    // Apply Kitchen / Wardrobe global prefs so the carcass / finish / handle
    // defaults flow into every fresh placement.
    const cat = categoryForCatalogItem(item);
    const kw = cat ? getKwPrefs(useDesignStore.getState().state.kwPrefs, cat) : undefined;
    const applied = applyKwPrefs(mod, kw);
    const placedMod = applyCatalogModuleDefaults(item, applied.module);
    addModule(selectedRoomId, placedMod);
    const styleRow = catalogDropModuleStyle(item, placedMod.id, applied.style);
    if (styleRow) setModuleStyle(selectedRoomId, styleRow);
  };

  const onPlace = (item: CatalogItem) => {
    if (refusePlacement(item)) return;
    setPending(item);
    setTool('furnish');
  };

  const onLinkAccessory = (item: CatalogItem) => {
    if (!item.id) return;
    if (refusePlacement(item)) return;
    if (!selectedRoomId || !selectedModuleId) {
      toast.message('Select a cabinet/module on the plan first, then link.');
      return;
    }
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === selectedRoomId);
    const mod = room?.modules.find((m) => m.id === selectedModuleId);
    if (!mod) {
      toast.error('Selected module is not in this room.');
      return;
    }
    const refs = [...(mod.catalogAccessoryRefs ?? [])];
    if (refs.some((r) => r.catalogItemId === item.id || (item.domain === 'hardware' && item.skuCode && r.hardwareSku === item.skuCode))) {
      toast.info('Already linked to this module.');
      return;
    }
    if (refs.length >= 50) {
      toast.error('At most 50 linked catalog SKUs per module.');
      return;
    }
    if (item.catalogGroupSlug === 'metal-drawer-profile') {
      toast.info('Select this shared profile under Component fittings on the tandem base.');
      return;
    }
    const fitIssue = item.skuCode && componentFittingIssue(mod, item.skuCode);
    if (fitIssue) { toast.error(fitIssue); return; }
    const option = componentFittingOptions(mod).find(fitting => fitting.sku === item.skuCode);
    const runner = runnerArticle({ catalogItemId: item.id });
    const role = option?.role ?? (isBuiltInHinge(item.id) ? 'hinge' : runner ? 'runner' : undefined);
    if (option) {
      const replace = new Set(['runner', 'slide', 'tandem-box', 'corner-pullout', 'narrow-tandem']);
      for (let i = refs.length - 1; i >= 0; i--) if (replace.has(refs[i]?.role ?? '')) refs.splice(i, 1);
    }
    refs.push({ catalogItemId: item.id, role,
      ...((role === 'runner' || role === 'tandem-box') && { qty: Math.max(1, mod.drawers) }),
      ...(item.domain === 'hardware' && item.skuCode ? { hardwareSku: item.skuCode } : {}) });
    updateModule(selectedRoomId, selectedModuleId, { catalogAccessoryRefs: refs });
    toast.success(`Linked “${item.name}” for quote`);
  };

  const onDragStart = (e: React.DragEvent, item: CatalogItem) => {
    if (refusePlacement(item)) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('application/x-lamna-catalog-item', JSON.stringify(item));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const linksQ = useLpDesignLinks(designId);
  const promote = usePromoteCatalogToStockModule();
  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;

  const isDbCatalogItem = (item: CatalogItem) =>
    Boolean(
      item.id &&
        !(item as { builtIn?: boolean }).builtIn &&
        !String(item.id).startsWith('built-in:')
    );

  const onDelete = async (item: CatalogItem) => {
    if (!item.id || !isDbCatalogItem(item)) return;
    if (!window.confirm(`Remove "${item.name}" from the shared catalog?`)) return;
    try {
      await delCatalog.mutateAsync(item.id);
      toast.success('Removed from catalog');
    } catch {
      toast.error('Delete failed');
    }
  };

  const onHideBuiltIn = async (item: CatalogItem) => {
    if (!item.id) return;
    if (!window.confirm(`Hide "${item.name}" from every organisation?`)) return;
    try {
      const next = Array.from(new Set([...(hiddenQ.data ?? []), item.id]));
      await putHidden.mutateAsync(next);
      toast.success('Hidden from catalog');
    } catch {
      toast.error('Hide failed');
    }
  };

  const onUnhideBuiltIn = async (item: CatalogItem) => {
    if (!item.id) return;
    try {
      const next = (hiddenQ.data ?? []).filter((id) => id !== item.id);
      await putHidden.mutateAsync(next);
      toast.success('Restored');
    } catch {
      toast.error('Restore failed');
    }
  };

  const onPlaceKitchenRun = () => {
    if (!selectedRoomId) {
      toast.error('Select a room first');
      return;
    }
    const room = designState.rooms.find((r) => r.id === selectedRoomId);
    if (!room) return;
    const result = placeKitchenRunInRoom(room, designState.kwPrefs);
    if (!result) {
      toast.error(room.walls.length ? 'No kitchen run fits the available wall space. Check cabinet widths, openings and existing units.' : 'Draw a wall to place a kitchen run.');
      return;
    }
    const modules = modulesForKitchenRunCommit(result);
    if (!modules) return;
    for (const mod of modules) {
      addModule(selectedRoomId, mod);
    }
    dispatchKitchenRunPlaced();
    toast.success(`Kitchen run: ${result.summary}`);
  };

  const onPromote = async (item: CatalogItem) => {
    if (!item.id || item.id.startsWith('built-in:')) return;
    if (!lpProjectId) {
      toast.error('Link the design to a LamnaPlus project first');
      return;
    }
    try {
      const res = await promote.mutateAsync({
        catalogItemId: item.id,
        lamnaPlusProjectId: lpProjectId,
      });
      toast.success(`Promoted "${item.name}" → LP stock module #${res.stockModule.id}`);
    } catch {
      toast.error('Promotion failed');
    }
  };

  return (
    <div className="catalog-panel h-full min-h-0 flex flex-col">
      {/* Inline glyphs are rendered alongside catalog cards via DoorStyleGlyph */}
      {/* Top-level tabs: Modular Furniture / Appliances / Decor */}
      <div className="flex shrink-0 flex-col gap-2 border-b border-[color:var(--border)] bg-[color:var(--muted)]/40 px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {taxonomy.map((g) => (
            <button
              key={g.slug}
              type="button"
              onClick={() => {
                setGroupSlug(g.slug);
                setSectionSlug('all');
                setCategory('all');
                setGroupFilterSlug('all');
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                groupSlug === g.slug
                  ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
                  : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
        <div
          className="flex w-full flex-wrap items-center gap-1 sm:w-auto sm:max-w-[min(100%,520px)]"
          aria-label="Catalog scope"
        >
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
            Scope
          </span>
          {CATALOG_SCOPE_KEYS.map((k) => {
            const on = scopeKeys.includes(k);
            const label =
              k === 'default' ? 'Library' : k === 'vendor' ? 'Vendor' : k === 'org' ? 'Org' : 'Personal';
            return (
              <button
                key={k}
                type="button"
                onClick={() => toggleCatalogScope(k)}
                title={`${on ? 'Hide' : 'Show'} ${label} SKUs`}
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${
                  on
                    ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/10 text-[color:var(--foreground)]'
                    : 'border-[color:var(--border)] text-[color:var(--muted-foreground)] opacity-60'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        {groupSlug === 'modular-furniture' && (
          <>
            <button
              type="button"
              onClick={() => openPanel('kw-prefs', { toggle: false })}
              className="shrink-0 rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-medium hover:bg-[color:var(--muted)]"
              title="Kitchen & wardrobe defaults — shutter, laminate, hardware"
            >
              K&amp;W defaults
            </button>
            <button
              type="button"
              onClick={onPlaceKitchenRun}
              disabled={!selectedRoomId}
              className="shrink-0 rounded border border-emerald-600/40 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-40 dark:bg-emerald-950/30 dark:text-emerald-100"
              title="Place tall + bases + appliance + wall + loft on longest wall with equal gaps"
              data-testid="catalog-place-kitchen-run"
            >
              Place kitchen run
            </button>
            <button
              type="button"
              onClick={() => dispatchOpenKwWizard({ reason: 'catalog-apply-to-run' })}
              disabled={!selectedModuleId}
              className="shrink-0 rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-40"
              title="Apply saved K&W defaults to selected module or wall run"
            >
              Apply to run
            </button>
          </>
        )}
        <div className="catalog-search relative w-full min-w-[140px] max-w-xs sm:ml-auto sm:w-48">
          <MagnifyingGlassIcon className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-[color:var(--muted-foreground)]" />
          <input
            type="text"
            aria-label="Search components"
            placeholder="Search…"
            value={filter}
            onChange={(e) => { setFilter(e.target.value); setLaminatePage(1); }}
            className="ws-input h-7 w-full text-xs"
          />
        </div>
        {!selectedRoomId && (
          <span className="w-full shrink-0 text-[11px] text-amber-600 sm:w-auto">Select a room first</span>
        )}
      </div>

      {/* Compact single-row filter strip: area, type, channel, region. */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 border-b border-[color:var(--border)] shrink-0">
        <select
          value={sectionSlug}
          onChange={(e) => {
            setSectionSlug(e.target.value);
            setCategory('all');
            setGroupFilterSlug('all');
          }}
          className="ws-input h-7 text-[11px] min-w-[110px] max-w-[180px] flex-1"
          title="Area (kitchen, bedroom, …)"
        >
          <option value="all">All areas</option>
          {activeGroup.sections.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setGroupFilterSlug('all');
          }}
          className="ws-input h-7 text-[11px] min-w-[110px] max-w-[200px] flex-1"
          title="Module type"
        >
          <option value="all">All types</option>
          {sectionCategories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.label}
            </option>
          ))}
        </select>
        {(salesChannelsQ.data?.length ?? 0) > 0 && (
          <select
            value={(designDetail.data?.salesChannelId ?? catalogSalesChannelId) || ''}
            onChange={(e) => {
              const v = e.target.value;
              setCatalogSalesChannelId(v);
              if (designId) {
                patchDesignSalesChannel.mutate(
                  { designId, salesChannelId: v === '' ? null : v },
                  {
                    onError: () => toast.error('Could not update sales channel'),
                  }
                );
              }
            }}
            disabled={salesChannelsQ.isLoading || (Boolean(designId) && patchDesignSalesChannel.isPending)}
            className="ws-input h-7 min-w-[120px] max-w-[220px] flex-1 text-[11px]"
            title="Sales channel — list pricing on tiles (IV-C3); last choice is remembered"
          >
            <option value="">Sales channel · default</option>
            {(salesChannelsQ.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.currencyCode}
              </option>
            ))}
          </select>
        )}
        {stockLeafGroups.length > 0 && (
          <select
            value={groupFilterSlug}
            onChange={(e) => setGroupFilterSlug(e.target.value)}
            className="ws-input h-7 text-[11px] min-w-[100px] max-w-[160px] flex-1"
            title="SKU group (5th level)"
          >
            <option value="all">All groups</option>
            {[...stockLeafGroups]
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
              .map((g) => (
                <option key={g.slug} value={g.slug}>
                  {g.label}
                </option>
              ))}
          </select>
        )}
        {hiddenSet.size > 0 && (
          <button
            type="button"
            onClick={() => setShowHidden((v) => !v)}
            className={`ml-auto inline-flex items-center gap-1 rounded border px-2 h-7 text-[11px] ${
              showHidden
                ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10'
                : 'border-[color:var(--border)] text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]'
            }`}
            title={
              showHidden
                ? 'Stop showing hidden built-in modules'
                : 'Temporarily show hidden built-in modules so you can restore them'
            }
          >
            {showHidden ? <EyeSlashIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
            Hidden ({hiddenSet.size})
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowUpload((v) => !v)}
          className={`${hiddenSet.size > 0 ? '' : 'ml-auto '}inline-flex items-center gap-1 rounded border border-[color:var(--border)] px-2 h-7 text-[11px] hover:bg-[color:var(--muted)]`}
          title="Upload a new catalog model (.glb / .gltf / .obj)"
        >
          {showUpload ? (
            <ChevronDownIcon className="size-3" />
          ) : (
            <ChevronRightIcon className="size-3" />
          )}
          <CloudArrowUpIcon className="size-3.5" />
          Upload
        </button>
      </div>
      <SketchUpModelImport />
      <CatalogTaxonomyManage />
      {showUpload && (
        <div className="shrink-0 space-y-0 border-b border-[color:var(--border)]">
          <CatalogBrandsBar />
          <CatalogBulkImport catalogDomain={catalogDomain} />
          <CatalogModelUploadRow
            categoryLabels={categoryLabels}
            taxonomyLeaves={[activeGroup]}
            catalogDomain={catalogDomain}
          />
        </div>
      )}
      <div className="catalog-results flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        {showSharedLaminates && <>
          {sharedLaminates.isLoading && <p className="p-2 text-xs">Loading LamnaPlus laminates…</p>}
          {sharedLaminates.isError && <p className="p-2 text-xs" role="status">LamnaPlus laminate catalogue is unavailable.</p>}
          {(laminatePage > 1 || (sharedLaminates.data?.total ?? 0) > 100) && <div className="flex gap-2 p-2">
            <button type="button" className="ws-input" disabled={laminatePage === 1}
              onClick={() => setLaminatePage(laminatePage - 1)}>Previous laminates</button>
            <button type="button" className="ws-input" disabled={(sharedLaminates.data?.total ?? 0) <= laminatePage * 100}
              onClick={() => setLaminatePage(laminatePage + 1)}>Next laminates</button>
          </div>}
          <ul aria-label="LamnaPlus laminates" className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2 p-2">
            {sharedLaminates.data?.data.map(finish => {
              const swatch = lpLaminateSwatchUrl(finish);
              return <li key={finish.id} className="min-w-0 rounded border border-[color:var(--border)] p-1.5 text-xs">
                {swatch && <img className="aspect-square w-full object-cover" loading="lazy" src={swatch} alt="" />}
                <div>{finish.name}</div>
                <div>{[finish.brand, finish.code, finish.subcode].filter(value => value && value !== '-').join(' ')}</div>
                {finish.inStock === 0 && <div>Out of stock</div>}
                {canEditLaminateMaps && finish.imageUrl && <LaminateRenderMaps finishId={finish.id} finishName={finish.name} />}
              </li>;
            })}
          </ul>
        </>}
        {catalog.isLoading ? (
          <p className="text-xs text-[color:var(--muted-foreground)] p-4">Loading…</p>
        ) : filtered.length === 0 && !sharedLaminates.data?.data.length ? (
          <div className="text-xs text-[color:var(--muted-foreground)] p-4 space-y-1.5">
            <p>No items match the current filters.</p>
            {items.length > 0 && (sectionSlug !== 'all' || category !== 'all' || filter.trim()) && (
              <p className="text-[10px] leading-snug">
                Try <span className="font-medium text-[color:var(--foreground)]">All areas</span> and{' '}
                <span className="font-medium text-[color:var(--foreground)]">All types</span>, or clear search. New
                taxonomy leaves only show SKUs whose <span className="font-medium">category</span> matches that leaf
                (set it on upload or in admin).
              </p>
            )}
          </div>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2 p-2">
            {cards.map(({item, family, variants}, idx) => (
              <li key={family ?? `${item.type}-${item.name}-${idx}`} className="min-w-0">
                <div
                  draggable={
                    !!selectedRoomId &&
                    !(item.id && hiddenSet.has(item.id)) &&
                    (!!item.decorKind || !!item.photometrics || (item.domain ?? 'module') === 'module')
                  }
                  onDragStart={(e) => onDragStart(e, item)}
                  className={`group relative flex flex-col w-full rounded-md border bg-[color:var(--card)] hover:shadow-[var(--ws-shadow-soft)] transition overflow-hidden ${
                    item.id && hiddenSet.has(item.id)
                      ? 'border-dashed border-amber-400/60 opacity-60 hover:opacity-100'
                      : 'border-[color:var(--border)] hover:border-[color:var(--primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onAdd(item)}
                    disabled={!selectedRoomId}
                    className="text-left disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Add to room origin"
                  >
                    <div className="relative h-14 flex items-center justify-center bg-[color:var(--muted)] text-[color:var(--muted-foreground)]">
                      <CatalogCardImage item={item} />
                      {effectiveSalesChannelId && (
                        <div
                          className="pointer-events-none absolute left-0.5 top-0.5 z-[2] max-w-[calc(100%-6px)] truncate rounded bg-black/75 px-1 py-px text-[8px] font-semibold tabular-nums text-white shadow-sm"
                          title={
                            activePricingChannel
                              ? `${activePricingChannel.name} — list price`
                              : 'Channel list price'
                          }
                        >
                          {(() => {
                            const lp = (item as { listPrice?: number | null }).listPrice;
                            if (lp != null && Number.isFinite(lp) && lp > 0) return priceFormatter.format(lp);
                            return '—';
                          })()}
                        </div>
                      )}
                    </div>
                    <div className="px-1.5 py-1 space-y-0">
                      <div className="text-[10px] font-medium text-[color:var(--foreground)] line-clamp-2 leading-tight">
                        {item.name}
                      </div>
                      {(item.domain === 'hardware' || item.domain === 'finish') ? (
                        item.skuCode && <div className="text-[9px] text-[color:var(--muted-foreground)] leading-tight break-words">
                          {item.skuCode}
                        </div>
                      ) : (
                        <div className="text-[9px] text-[color:var(--muted-foreground)] tabular-nums leading-tight truncate">
                          {item.defaultWidth}×{item.defaultHeight}×{placementDepthMm(item)}
                        </div>
                      )}
                      {(item.category || item.defaultDoorStyle || hasCatalogPlacementDefaults(item) || item.purchasingStatus) && (
                        <div className="flex flex-wrap items-center gap-0.5 pt-0.5 max-h-8 overflow-hidden">
                          {item.category && (
                            <span
                              className="text-[8px] uppercase tracking-wider px-1 py-px rounded bg-[color:var(--muted)] text-[color:var(--muted-foreground)] truncate max-w-full"
                              title={item.category}
                            >
                              {categoryLabels[item.category] ?? item.category}
                            </span>
                          )}
                          {item.defaultDoorStyle && (
                            <span className="text-[8px] uppercase tracking-wider px-1 py-px rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 truncate">
                              {item.defaultDoorStyle}
                            </span>
                          )}
                          {hasCatalogPlacementDefaults(item) && (
                            <span
                              className="text-[8px] uppercase tracking-wider px-1 py-px rounded bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200"
                              title="Face / edge defaults apply when you place this item"
                            >
                              Finish
                            </span>
                          )}
                          {(item.purchasingStatus === 'unresolved' || item.purchasingStatus === 'retired') && (
                            <span
                              className="text-[8px] uppercase tracking-wider px-1 py-px rounded bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200"
                              title={catalogPlacementRefusal(item)}
                            >
                              {item.purchasingStatus}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                  {family && variants.length > 1 && (
                    <select className="ws-input w-full min-w-0 text-[10px]" value={item.id}
                      aria-label={`Configuration for ${item.name.split(' / ')[0]}`}
                      onChange={event => {
                        const id = event.currentTarget.value;
                        setChosenVariants(previous => ({ ...previous, [family]: id }));
                      }}>
                      {variants.map(variant => <option key={variant.id} value={variant.id}>
                        {variant.name.split(' / ').slice(1).join(' / ')}
                      </option>)}
                    </select>
                  )}
                  {item.domain === 'hardware' && item.id && (
                    <div className="px-1.5"><ManufacturerFitting catalogItemId={item.id} /></div>
                  )}
                  <button
                    type="button"
                    onClick={() => onPlace(item)}
                    disabled={!selectedRoomId}
                    title="Click then place on canvas"
                    className="opacity-0 group-hover:opacity-100 transition absolute top-1 right-1 inline-flex items-center gap-0.5 rounded bg-[color:var(--primary)] px-1.5 py-0.5 text-[10px] font-medium text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-30"
                  >
                    <MapPinIcon className="size-3" />
                    Place
                  </button>
                  {item.id && selectedModuleId && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLinkAccessory(item);
                      }}
                      title="Attach this SKU to the selected module for catalog-priced quote lines (hardware, finishes, …)"
                      className="opacity-0 group-hover:opacity-100 transition absolute bottom-7 left-1 inline-flex items-center gap-0.5 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-violet-700 z-[1]"
                    >
                      <LinkIcon className="size-3" />
                      Link
                    </button>
                  )}
                  {item.id && (
                    <CardMenu
                      kind={isBuiltIn(item) ? (hiddenSet.has(item.id) ? 'hidden' : 'builtin') : 'db'}
                      onDelete={() => void onDelete(item)}
                      onHide={() => void onHideBuiltIn(item)}
                      onUnhide={() => void onUnhideBuiltIn(item)}
                      disabled={delCatalog.isPending || putHidden.isPending}
                      showPromoteToOrg={
                        canAdminCatalog &&
                        item.scope === 'personal' &&
                        !(item as { promotedToOrgCatalog?: boolean }).promotedToOrgCatalog
                      }
                      purchasingStatus={canAdminCatalog && !isBuiltIn(item) ? (item.purchasingStatus ?? 'qualified') : undefined}
                      onPurchasingStatus={(status) => {
                        if (!item.id) return;
                        patchPurchasing.mutate(
                          { id: item.id, purchasingStatus: status },
                          {
                            onSuccess: () => toast.success(`${item.name} is ${status} for new placements`),
                            onError: () => toast.error('Purchasing status needs an admin'),
                          },
                        );
                      }}
                      onPromoteToOrg={() => {
                        if (!item.id) return;
                        promoteToOrg.mutate(item.id, {
                          onSuccess: () => toast.success('SKU is now org-wide in the catalog'),
                          onError: () => toast.error('Promote failed (admin only, personal custom SKUs)'),
                        });
                      }}
                    />
                  )}
                  {item.id && !item.id.startsWith('built-in:') && lpProjectId && (
                    <button
                      type="button"
                      onClick={() => onPromote(item)}
                      disabled={promote.isPending}
                      title="Promote this item to LamnaPlus's org-wide stock library"
                      className="opacity-0 group-hover:opacity-100 transition absolute top-1 left-1 inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CloudArrowUpIcon className="size-3" />
                      Promote
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * Per-card 3-dot menu. Hidden until hover on the card; clicking the dot
 * toggles a small popover anchored bottom-right of the card. Click-outside
 * and Escape both close the menu.
 */
function CardMenu({
  kind,
  onDelete,
  onHide,
  onUnhide,
  disabled,
  showPromoteToOrg,
  onPromoteToOrg,
  purchasingStatus,
  onPurchasingStatus,
}: {
  kind: 'db' | 'builtin' | 'hidden';
  onDelete: () => void;
  onHide: () => void;
  onUnhide: () => void;
  disabled?: boolean;
  showPromoteToOrg?: boolean;
  onPromoteToOrg?: () => void;
  purchasingStatus?: 'qualified' | 'unresolved' | 'retired';
  onPurchasingStatus?: (status: 'qualified' | 'unresolved' | 'retired') => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="absolute bottom-1 right-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title="More"
        className={`inline-flex items-center justify-center rounded p-0.5 bg-black/40 text-white hover:bg-black/60 transition ${
          open ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        <EllipsisVerticalIcon className="size-3.5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 bottom-full mb-1 min-w-[150px] rounded-md border border-[color:var(--border)] bg-[color:var(--card)] shadow-lg py-1 z-10"
          onClick={(e) => e.stopPropagation()}
        >
          {kind === 'db' && (
            <>
              {showPromoteToOrg && onPromoteToOrg && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={disabled}
                  onClick={() => {
                    setOpen(false);
                    onPromoteToOrg();
                  }}
                  className="flex w-full items-center gap-1.5 px-2 py-1 text-[11px] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Org-wide catalog (BI-C4)"
                >
                  Promote to org
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  onDelete();
                }}
                className="flex w-full items-center gap-1.5 px-2 py-1 text-[11px] text-red-600 hover:bg-red-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <TrashIcon className="size-3" />
                Delete
              </button>
              {onPurchasingStatus && (
                <>
                  {(['qualified', 'unresolved', 'retired'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      role="menuitem"
                      disabled={disabled || purchasingStatus === status}
                      onClick={() => {
                        setOpen(false);
                        onPurchasingStatus(status);
                      }}
                      className="flex w-full items-center gap-1.5 px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
                    >
                      {purchasingStatus === status ? 'Current: ' : 'Mark '}{status}
                    </button>
                  ))}
                </>
              )}
            </>
          )}
          {kind === 'builtin' && (
            <button
              type="button"
              role="menuitem"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onHide();
              }}
              className="flex w-full items-center gap-1.5 px-2 py-1 text-[11px] text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Hide this built-in module from every organisation"
            >
              <EyeSlashIcon className="size-3" />
              Hide
            </button>
          )}
          {kind === 'hidden' && (
            <button
              type="button"
              role="menuitem"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onUnhide();
              }}
              className="flex w-full items-center gap-1.5 px-2 py-1 text-[11px] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <EyeIcon className="size-3" />
              Restore
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Built-in SKUs advertise `/catalog-thumbs/<id>.webp`, but those files are
 * 1×1 placeholders the browser will not paint. A real photo (upload or a
 * replaced file wider than a few pixels) still wins. Otherwise the isometric
 * cabinet drawing is the picture on the card.
 */
function CatalogCardImage({ item }: { item: CatalogItem }) {
  const url = item.id?.startsWith('built-in:decor:') && item.thumbnailUrl?.startsWith('/catalog-thumbs/')
    ? catalogThumbWebPath(item.id) : item.thumbnailUrl;
  const [loadedUrl, setLoadedUrl] = useState<string>();
  const photoOk = !!url && url === loadedUrl;

  return (
    <>
      {!photoOk && <CatalogThumb item={item} size={56} compact />}
      {url && <img key={url} src={url} alt="" loading="lazy" decoding="async"
        className={'absolute inset-0 h-full w-full object-cover' + (photoOk ? '' : ' opacity-0')}
        onLoad={event => setLoadedUrl(event.currentTarget.naturalWidth >= 8 && event.currentTarget.naturalHeight >= 8 ? url : undefined)}
        onError={() => setLoadedUrl(undefined)} />}
      {photoOk && item.defaultDoorStyle ? (
        <div className="absolute bottom-0.5 right-0.5 size-6 rounded bg-white/85 p-0.5 shadow-sm dark:bg-black/55">
          <DoorStyleGlyph style={item.defaultDoorStyle} compact />
        </div>
      ) : null}
    </>
  );
}

/**
 * A tiny pictogram of a cabinet face in the requested door style. Mirrors
 * the procedural geometry rendered by `DoorStyleOverlay` in the 3D preview
 * so the catalog card and the placed module read as visually consistent.
 * `compact` shrinks it for the inline corner badge variant.
 */
function DoorStyleGlyph({
  style,
  compact = false,
}: {
  style: 'slab' | 'shaker' | 'raised' | 'glass' | 'open';
  compact?: boolean;
}) {
  const stroke = '#1f2937';
  const fill = '#fef3c7';
  const accent = '#0ea5e9';
  const size = compact ? 24 : 56;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label={`${style} door style`}>
      <rect x={4} y={6} width={56} height={52} rx={3} fill={fill} stroke={stroke} strokeWidth={2} />
      {style === 'slab' && (
        <rect x={10} y={12} width={44} height={40} rx={2} fill="none" stroke={stroke} strokeWidth={1.5} opacity={0.5} />
      )}
      {style === 'shaker' && (
        <>
          <rect x={10} y={12} width={44} height={40} rx={2} fill="none" stroke={stroke} strokeWidth={2} />
          <rect x={16} y={18} width={32} height={28} rx={1} fill="none" stroke={stroke} strokeWidth={1.25} opacity={0.6} />
        </>
      )}
      {style === 'raised' && (
        <>
          <rect x={10} y={12} width={44} height={40} rx={2} fill="none" stroke={stroke} strokeWidth={2} />
          <polygon
            points="14,16 50,16 46,22 18,22"
            fill="none"
            stroke={stroke}
            strokeWidth={1.25}
            opacity={0.6}
          />
          <polygon
            points="18,22 46,22 46,42 18,42"
            fill="none"
            stroke={stroke}
            strokeWidth={1.25}
            opacity={0.6}
          />
        </>
      )}
      {style === 'glass' && (
        <>
          <rect x={10} y={12} width={44} height={40} rx={2} fill={accent} fillOpacity={0.18} stroke={stroke} strokeWidth={1.5} />
          <line x1={10} y1={32} x2={54} y2={12} stroke={accent} strokeWidth={1} opacity={0.7} />
          <line x1={10} y1={52} x2={54} y2={32} stroke={accent} strokeWidth={1} opacity={0.7} />
        </>
      )}
      {style === 'open' && (
        <>
          <line x1={4} y1={22} x2={60} y2={22} stroke={stroke} strokeWidth={1.5} opacity={0.6} />
          <line x1={4} y1={36} x2={60} y2={36} stroke={stroke} strokeWidth={1.5} opacity={0.6} />
          <line x1={4} y1={50} x2={60} y2={50} stroke={stroke} strokeWidth={1.5} opacity={0.6} />
        </>
      )}
      {/* Handle */}
      {style !== 'open' && (
        <circle cx={48} cy={32} r={1.5} fill={stroke} />
      )}
    </svg>
  );
}
