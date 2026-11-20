import type { ComponentType } from 'react';
import {
  AdjustmentsHorizontalIcon,
  ArchiveBoxIcon,
  ArrowsRightLeftIcon,
  BuildingOffice2Icon,
  ChatBubbleLeftEllipsisIcon,
  ClockIcon,
  CloudArrowUpIcon,
  CodeBracketSquareIcon,
  CpuChipIcon,
  CurrencyRupeeIcon,
  CubeTransparentIcon,
  DocumentDuplicateIcon,
  HomeIcon,
  LightBulbIcon,
  MapIcon,
  MegaphoneIcon,
  PaintBrushIcon,
  PhotoIcon,
  QrCodeIcon,
  RectangleStackIcon,
  SparklesIcon,
  Square3Stack3DIcon,
  Squares2X2Icon,
  SwatchIcon,
  VideoCameraIcon,
  WrenchScrewdriverIcon,
  Cog6ToothIcon,
  FolderIcon,
} from '@heroicons/react/24/outline';
import type { PanelId, WorkspaceStage } from '../../stores/workspace.store';

/** Right-rail row: one registered dock panel. */
export interface RailItem {
  id: PanelId;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  shortcut?: string;
}

export type PanelCategoryId = 'edit' | 'output' | 'team';

const RAIL_META: Record<
  Exclude<PanelId, 'tool-rail' | 'minimap'>,
  { label: string; Icon: ComponentType<{ className?: string }>; shortcut?: string }
> = {
  inspector: { label: 'Inspector', Icon: AdjustmentsHorizontalIcon, shortcut: 'Shift+I' },
  catalog: { label: 'Catalog', Icon: Squares2X2Icon, shortcut: 'Shift+C' },
  cutlist: { label: 'Cutlist', Icon: ArchiveBoxIcon },
  render: { label: 'Render', Icon: PaintBrushIcon },
  rooms: { label: 'Rooms', Icon: HomeIcon },
  tracing: { label: 'Tracing', Icon: PhotoIcon },
  materials: { label: 'Materials', Icon: SwatchIcon },
  history: { label: 'History', Icon: ClockIcon },
  comments: { label: 'Comments', Icon: ChatBubbleLeftEllipsisIcon },
  floors: { label: 'Floors', Icon: BuildingOffice2Icon, shortcut: 'Shift+L' },
  lamnaplus: { label: 'LamnaPlus', Icon: CloudArrowUpIcon },
  hardware: { label: 'Hardware', Icon: WrenchScrewdriverIcon },
  share: { label: 'Share', Icon: QrCodeIcon },
  stylepacks: { label: 'Stylepacks', Icon: SparklesIcon },
  quote: { label: 'Quote', Icon: CurrencyRupeeIcon },
  structure: { label: 'Structure', Icon: ArrowsRightLeftIcon },
  lighting: { label: 'Lighting', Icon: LightBulbIcon },
  sheets: { label: 'Sheets', Icon: DocumentDuplicateIcon },
  buildings: { label: 'Buildings', Icon: BuildingOffice2Icon },
  layers: { label: 'Layers', Icon: Square3Stack3DIcon },
  'mfg-rules': { label: 'Mfg rules', Icon: Cog6ToothIcon },
  'construction-methods': { label: 'Methods', Icon: WrenchScrewdriverIcon },
  interop: { label: 'Interop', Icon: CodeBracketSquareIcon },
  'project-hub': { label: 'Project hub', Icon: FolderIcon },
  'component-designer': { label: 'Component designer', Icon: CodeBracketSquareIcon },
  'asset-packs': { label: 'Asset packs', Icon: CubeTransparentIcon },
  'vendor-store': { label: 'Vendor store', Icon: BuildingOffice2Icon },
  'sales-channels': { label: 'Sales channels', Icon: MegaphoneIcon },
  photometric: { label: 'Photometric', Icon: LightBulbIcon },
  'world-site': { label: 'World / site', Icon: MapIcon },
  'kw-prefs': { label: 'K&W defaults', Icon: Cog6ToothIcon },
  'wardrobe-internals': { label: 'Wardrobe internals', Icon: RectangleStackIcon },
  'design-templates': { label: 'Design templates', Icon: DocumentDuplicateIcon },
  'bake-views': { label: 'Bake views', Icon: SparklesIcon },
  'design-tours': { label: 'Design tours', Icon: VideoCameraIcon },
  'ai-assist': { label: 'AI assist', Icon: CpuChipIcon },
  'outputs-hub': { label: 'Outputs', Icon: RectangleStackIcon },
  scenes: { label: 'Scenes', Icon: VideoCameraIcon },
  outliner: { label: 'Outliner', Icon: HomeIcon },
  'job-tree': { label: 'Job tree', Icon: ArchiveBoxIcon },
};

export function railItemFor(id: Exclude<PanelId, 'tool-rail' | 'minimap'>): RailItem {
  const m = RAIL_META[id];
  return { id, label: m.label, Icon: m.Icon, shortcut: m.shortcut };
}

/**
 * Stage-curated panel order.
 * Every dock `PanelId` (except `tool-rail` / `minimap`) appears at least once.
 */
export const STAGE_RAIL_ORDER: Record<WorkspaceStage, Exclude<PanelId, 'tool-rail' | 'minimap'>[]> = {
  site: ['world-site', 'buildings', 'floors', 'rooms', 'tracing'],
  design: ['structure', 'layers', 'inspector', 'rooms'],
  customize: [
    'catalog',
    'inspector',
    'materials',
    'hardware',
    'stylepacks',
    'kw-prefs',
    'wardrobe-internals',
    'component-designer',
    'vendor-store',
    'sales-channels',
    'asset-packs',
    'design-templates',
    'ai-assist',
  ],
  /** Render + deck (sheets) + lighting stack — IV-V1 (includes sheets for saved-view-driven decks). */
  visualize: ['render', 'sheets', 'lighting', 'photometric', 'bake-views', 'design-tours'],
  present: ['sheets', 'share', 'comments', 'design-tours', 'history'],
  produce: ['job-tree', 'outputs-hub', 'cutlist', 'quote', 'mfg-rules', 'construction-methods', 'sheets', 'interop', 'lamnaplus', 'project-hub'],
};

/** Every panel that can appear on the rail (palette parity / shortcuts). */
export const ALL_RAIL_PANEL_IDS: Exclude<PanelId, 'tool-rail' | 'minimap'>[] = [
  ...new Set(Object.values(STAGE_RAIL_ORDER).flat()),
];

function chunkIntoThree<T>(items: T[]): [T[], T[], T[]] {
  const a: T[] = [];
  const b: T[] = [];
  const c: T[] = [];
  items.forEach((x, i) => {
    if (i % 3 === 0) a.push(x);
    else if (i % 3 === 1) b.push(x);
    else c.push(x);
  });
  return [a, b, c];
}

export interface PanelCategory {
  id: PanelCategoryId;
  label: string;
  shortLabel: string;
  Icon: ComponentType<{ className?: string }>;
  items: RailItem[];
}

/** Default tab when entering a stage with no saved preference (UX-G34). */
export const STAGE_PANEL_DEFAULT_TAB: Record<WorkspaceStage, PanelCategoryId> = {
  site: 'edit',
  design: 'edit',
  customize: 'edit',
  visualize: 'output',
  present: 'output',
  produce: 'output',
};

export function panelCategoriesForStage(stage: WorkspaceStage): PanelCategory[] {
  const ids = STAGE_RAIL_ORDER[stage];
  const items = ids.map((id) => railItemFor(id));
  const [e, o, t] = chunkIntoThree(items);
  const cats: PanelCategory[] = [
    { id: 'edit', label: 'Primary', shortLabel: '1', Icon: AdjustmentsHorizontalIcon, items: e },
    { id: 'output', label: 'Secondary', shortLabel: '2', Icon: ArchiveBoxIcon, items: o },
    { id: 'team', label: 'More', shortLabel: '3', Icon: ChatBubbleLeftEllipsisIcon, items: t },
  ];
  return cats.filter((c) => c.items.length > 0);
}

export function categoryForPanelOnStage(
  panelId: PanelId | null,
  stage: WorkspaceStage
): PanelCategoryId | null {
  if (!panelId || panelId === 'tool-rail' || panelId === 'minimap') return null;
  const cats = panelCategoriesForStage(stage);
  for (const c of cats) {
    if (c.items.some((i) => i.id === panelId)) return c.id;
  }
  return null;
}
