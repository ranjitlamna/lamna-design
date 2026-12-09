import {
  AdjustmentsHorizontalIcon,
  ArchiveBoxIcon,
  BuildingOffice2Icon,
  ChatBubbleLeftEllipsisIcon,
  ClockIcon,
  CloudArrowUpIcon,
  HomeIcon,
  MapIcon,
  PaintBrushIcon,
  PhotoIcon,
  Squares2X2Icon,
  SwatchIcon,
  Square3Stack3DIcon,
  WrenchScrewdriverIcon,
  CubeTransparentIcon,
  BuildingStorefrontIcon,
  MegaphoneIcon,
  CpuChipIcon,
  RectangleStackIcon,
} from '@heroicons/react/24/outline';
import { panelRegistry } from './PanelRegistry';
import { Inspector } from '../inspector/Inspector';
import { CatalogPanel } from '../panels/CatalogPanel';
import { CutlistPanel } from '../CutlistPanel';
import { RenderPanel } from '../RenderPanel';
import { RoomsPanel } from '../panels/RoomsPanel';
import { TracingPanel } from '../panels/TracingPanel';
import { MiniMapPanel } from '../panels/MiniMapPanel';
import { MaterialsPanel } from '../panels/MaterialsPanel';
import { HistoryPanel } from '../panels/HistoryPanel';
import { CommentsPanel } from '../panels/CommentsPanel';
import { FloorsPanel } from '../panels/FloorsPanel';
import { BuildingsPanel } from '../panels/BuildingsPanel';
import { WorldSitePanel } from '../panels/WorldSitePanel';
import { LayersPanel } from '../panels/LayersPanel';
import { MfgRulesPanel } from '../panels/MfgRulesPanel';
import { InteropPanel } from '../panels/InteropPanel';
import { ProjectHubPanel } from '../panels/ProjectHubPanel';
import { ComponentDesignerPanel } from '../panels/ComponentDesignerPanel';
import { AssetPacksPanel } from '../panels/AssetPacksPanel';
import { VendorStorePanel } from '../panels/VendorStorePanel';
import { SalesChannelsPanel } from '../panels/SalesChannelsPanel';
import { LamnaPlusPanel } from '../panels/LamnaPlusPanel';
import { HardwarePanel } from '../panels/HardwarePanel';
import { KitchenWardrobePrefsPanel } from '../panels/KitchenWardrobePrefsPanel';
import { WardrobeInternalsPanel } from '../panels/WardrobeInternalsPanel';
import { DesignTemplatesPanel } from '../panels/DesignTemplatesPanel';
import { BakeViewPanel } from '../panels/BakeViewPanel';
import { DesignToursPanel } from '../panels/DesignToursPanel';
import { ScenesPanel } from '../panels/ScenesPanel';
import { OutlinerPanel } from '../panels/OutlinerPanel';
import { JobTreePanel } from '../panels/JobTreePanel';
import { MethodsPanel } from '../panels/MethodsPanel';
import { AiAssistPanel } from '../panels/AiAssistPanel';
import { FilmIcon } from '@heroicons/react/24/outline';
import { QuotePanel } from '../panels/QuotePanel';
import { StylepacksPanel } from '../panels/StylepacksPanel';
import { SharePanel } from '../panels/SharePanel';
import { StructurePanel } from '../panels/StructurePanel';
import type { PanelId } from '../../../stores/workspace.store';
import { PhotometricReportPanel } from '../panels/PhotometricReportPanel';
import { SheetsPanel } from '../panels/SheetsPanel';
import { OutputsHubPanel } from '../panels/OutputsHubPanel';
import {
  CurrencyRupeeIcon,
  SparklesIcon,
  QrCodeIcon,
  ArrowsUpDownIcon,
  ArrowsRightLeftIcon,
  LightBulbIcon,
  DocumentDuplicateIcon,
  FolderIcon,
} from '@heroicons/react/24/outline';
import { useOptionalDesignId } from './DesignContext';

let registered = false;

export function registerWorkspacePanels() {
  if (registered) return;
  registered = true;

  panelRegistry.register({
    id: 'inspector',
    title: 'Inspector',
    icon: AdjustmentsHorizontalIcon,
    Component: Inspector,
    description: 'Properties of the current selection',
  });

  panelRegistry.register({
    id: 'catalog',
    title: 'Catalog',
    icon: Squares2X2Icon,
    Component: CatalogPanel,
    description: 'Browse modules and drop them into the room',
  });

  panelRegistry.register({
    id: 'cutlist',
    title: 'Cutlist',
    icon: ArchiveBoxIcon,
    Component: CutlistPanel,
    description: 'Manufacturing cutlist for the current design',
  });

  panelRegistry.register({
    id: 'outputs-hub',
    title: 'Outputs hub',
    icon: RectangleStackIcon,
    Component: OutputsHubPanel,
    description: 'Quote, sheets, cutlist, render, production verify, WO publish, MES',
  });

  panelRegistry.register({
    id: 'render',
    title: 'Render',
    icon: PaintBrushIcon,
    Component: RenderPanelHosted,
    description: 'Renderfarm jobs for this design',
  });

  panelRegistry.register({
    id: 'rooms',
    title: 'Rooms',
    icon: HomeIcon,
    Component: RoomsPanel,
    description: 'List of rooms in this design',
  });

  panelRegistry.register({
    id: 'tracing',
    title: 'Tracing',
    icon: PhotoIcon,
    Component: TracingPanel,
    description: 'Trace over a reference image or PDF',
  });

  panelRegistry.register({
    id: 'minimap',
    title: 'Mini-map',
    icon: MapIcon,
    Component: MiniMapPanel,
    description: 'Bird\'s-eye view of the floor plan',
  });

  panelRegistry.register({
    id: 'tool-rail',
    title: 'Tools',
    icon: Square3Stack3DIcon,
    Component: () => null,
  });

  panelRegistry.register({
    id: 'materials',
    title: 'Materials',
    icon: SwatchIcon,
    Component: MaterialsPanel,
    description: 'Apply a material to the current selection',
  });

  panelRegistry.register({
    id: 'history',
    title: 'History',
    icon: ClockIcon,
    Component: HistoryPanel,
    description: 'Browse and restore prior design versions',
  });

  panelRegistry.register({
    id: 'comments',
    title: 'Comments',
    icon: ChatBubbleLeftEllipsisIcon,
    Component: CommentsPanel,
    description: 'Anchored discussion thread for this design',
  });

  panelRegistry.register({
    id: 'world-site',
    title: 'Site & world',
    icon: MapIcon,
    Component: WorldSitePanel,
    description: 'Lat/lon, true north, site units — feeds daylight + campus docs',
  });

  panelRegistry.register({
    id: 'buildings',
    title: 'Buildings',
    icon: BuildingOffice2Icon,
    Component: BuildingsPanel,
    description: 'Site-level grouping of floors (World→Building→Floor)',
  });

  panelRegistry.register({
    id: 'floors',
    title: 'Floors',
    icon: BuildingOffice2Icon,
    Component: FloorsPanel,
    description: 'Switch between stacked floor levels',
  });

  panelRegistry.register({
    id: 'layers',
    title: 'Layers',
    icon: Square3Stack3DIcon,
    Component: LayersPanel,
    description: 'CAD-style drawing layers + named layer sets',
  });

  panelRegistry.register({
    id: 'mfg-rules',
    title: 'Mfg Rules',
    icon: WrenchScrewdriverIcon,
    Component: MfgRulesPanel,
    description: 'Predicate→effect rules applied during cutlist generation',
  });

  panelRegistry.register({
    id: 'construction-methods',
    title: 'Methods',
    icon: WrenchScrewdriverIcon,
    Component: MethodsPanel,
    description: 'Construction method library — materials, edgeband, hardware per cabinet type',
  });

  panelRegistry.register({
    id: 'interop',
    title: 'DXF Interop',
    icon: ArrowsRightLeftIcon,
    Component: InteropPanel,
    description: 'Import / export DXF (AutoCAD R12 ASCII)',
  });

  panelRegistry.register({
    id: 'component-designer',
    title: 'Component designer',
    icon: WrenchScrewdriverIcon,
    Component: ComponentDesignerPanel,
    description: 'Author custom cabinets / modules from a parametric panel list',
  });

  panelRegistry.register({
    id: 'vendor-store',
    title: 'Vendor store',
    icon: BuildingStorefrontIcon,
    Component: VendorStorePanel,
    description: 'Subscribe + sync vendor catalogs (laminates, hardware, appliances)',
  });

  panelRegistry.register({
    id: 'sales-channels',
    title: 'Sales channels',
    icon: MegaphoneIcon,
    Component: SalesChannelsPanel,
    description: 'WhatsApp / email / public link / webhook destinations',
  });

  panelRegistry.register({
    id: 'asset-packs',
    title: 'Asset packs',
    icon: CubeTransparentIcon,
    Component: AssetPacksPanel,
    description: 'Subscribe to GLB / decor asset bundles (merges into catalog)',
  });

  panelRegistry.register({
    id: 'project-hub',
    title: 'Project hub',
    icon: FolderIcon,
    Component: ProjectHubPanel,
    description: 'WIP design grid per LamnaPlus project (live refresh)',
  });

  panelRegistry.register({
    id: 'lamnaplus',
    title: 'LamnaPlus',
    icon: CloudArrowUpIcon,
    Component: LamnaPlusPanel,
    description: 'Push this design\'s cutlist into the LamnaPlus Cutlist module',
  });

  panelRegistry.register({
    id: 'share',
    title: 'Share',
    icon: QrCodeIcon,
    Component: SharePanel,
    description: 'QR-encoded read-only preview link (AR on phones)',
  });

  panelRegistry.register({
    id: 'stylepacks',
    title: 'Stylepacks',
    icon: SparklesIcon,
    Component: StylepacksPanel,
    description: 'One-click finish themes (walls, floors, cabinet defaults)',
  });

  panelRegistry.register({
    id: 'quote',
    title: 'Quote',
    icon: CurrencyRupeeIcon,
    Component: QuotePanel,
    description: 'Customer-facing quotation with overhead, margin and GST',
  });

  panelRegistry.register({
    id: 'structure',
    title: 'Structure',
    icon: ArrowsUpDownIcon,
    Component: StructurePanel,
    description: 'Stairs, section planes and the wall constraint solver',
  });

  panelRegistry.register({
    id: 'lighting',
    title: 'Lighting',
    icon: LightBulbIcon,
    Component: RenderPanelHosted,
    description: 'Daylight, artificial lights, exposure and preview',
  });

  panelRegistry.register({
    id: 'photometric',
    title: 'Photometric report',
    icon: LightBulbIcon,
    Component: PhotometricReportPanel,
    description: 'Avg / min / uniformity vs IS SP 72 task targets',
  });

  panelRegistry.register({
    id: 'sheets',
    title: 'Sheets',
    icon: DocumentDuplicateIcon,
    Component: SheetsPanel,
    description: 'Compose plans, sections and schedules into PDF-ready sheets',
  });

  panelRegistry.register({
    id: 'kw-prefs',
    title: 'K&W defaults',
    icon: AdjustmentsHorizontalIcon,
    Component: KitchenWardrobePrefsPanel,
    description: 'Global defaults applied when dropping kitchen / wardrobe modules',
  });

  panelRegistry.register({
    id: 'wardrobe-internals',
    title: 'Wardrobe internals',
    icon: RectangleStackIcon,
    Component: WardrobeInternalsPanel,
    description: 'Shelves, drawers, divisional shutters — 32 mm shutter-plane snap',
  });

  panelRegistry.register({
    id: 'design-templates',
    title: 'Design templates',
    icon: DocumentDuplicateIcon,
    Component: DesignTemplatesPanel,
    description: 'Save and clone the current design as a reusable starting point',
  });

  panelRegistry.register({
    id: 'bake-views',
    title: 'Bake views',
    icon: SparklesIcon,
    Component: BakeViewPanel,
    description: 'Pre-bake lighting per room for fast WebXR walkthroughs',
  });

  panelRegistry.register({
    id: 'design-tours',
    title: 'Design tours',
    icon: FilmIcon,
    Component: DesignToursPanel,
    description: 'Stitch baked panoramas into a hotspot-linked walkthrough',
  });

  panelRegistry.register({
    id: 'scenes',
    title: 'Scenes',
    icon: FilmIcon,
    Component: ScenesPanel,
    description: 'Camera bookmarks — restore view, layers, and view mode',
  });

  panelRegistry.register({
    id: 'outliner',
    title: 'Outliner',
    icon: HomeIcon,
    Component: OutlinerPanel,
    description: 'Design tree: floors, rooms, and modules',
  });

  panelRegistry.register({
    id: 'job-tree',
    title: 'Job tree',
    icon: ArchiveBoxIcon,
    Component: JobTreePanel,
    description: 'CV-style job tree with factory release and cut status',
  });

  panelRegistry.register({
    id: 'ai-assist',
    title: 'AI assist',
    icon: CpuChipIcon,
    Component: AiAssistPanel,
    description: 'BI-X3 — sketch, layout, and quote actions (server-stub until AI_PROVIDER is set)',
  });

  panelRegistry.register({
    id: 'hardware',
    title: 'Hardware',
    icon: WrenchScrewdriverIcon,
    Component: HardwarePanel,
    description: 'Browse the LamnaPlus hardware catalog (hinges, runners, handles)',
  });
}

function RenderPanelHosted({ panelId }: { panelId?: PanelId }) {
  const designId = useOptionalDesignId();
  if (!designId) {
    return (
      <p className="p-4 text-xs text-[color:var(--muted-foreground)]">
        Open a design to see render jobs.
      </p>
    );
  }
  return <RenderPanel key={designId} designId={designId} inTray lightingTab={panelId === 'lighting'} />;
}

