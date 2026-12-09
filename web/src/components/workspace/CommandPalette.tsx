import { toolKeysForProfile } from '../../lib/keymaps';
import { activateEditorTool } from '../../lib/activateEditorTool';
import { Command } from 'cmdk';
import { useEffect } from 'react';
import { Dialog as HDialog, DialogBackdrop, DialogPanel } from '@headlessui/react';
import { useNavigate } from 'react-router-dom';
import { useProjectsReturnPath } from '../../hooks/useProjectsReturnPath';
import {
  CursorArrowRaysIcon,
  RectangleGroupIcon,
  RectangleStackIcon,
  WindowIcon,
  Squares2X2Icon,
  PencilSquareIcon,
  CubeIcon,
  ArrowsRightLeftIcon,
  Square2StackIcon,
  CubeTransparentIcon,
  ViewColumnsIcon,
  ChevronUpDownIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ArchiveBoxIcon,
  PaintBrushIcon,
  AdjustmentsHorizontalIcon,
  HomeIcon,
  PhotoIcon,
  PresentationChartLineIcon,
  Cog6ToothIcon,
  CodeBracketSquareIcon,
  ArrowsPointingOutIcon,
  XCircleIcon,
  WrenchScrewdriverIcon,
  VideoCameraIcon,
  ViewfinderCircleIcon,
  SquaresPlusIcon,
  SparklesIcon,
  ArrowTrendingUpIcon,
} from '@heroicons/react/24/outline';
import {
  useWorkspaceStore,
  useWorkspace,
  type Tool,
  type ViewMode,
  type PanelId,
} from '../../stores/workspace.store';
import { autoDimensionRoom } from '@lamna/parametric';
import { toast } from 'sonner';
import { temporalStore, useDesignStore } from '../../stores/design.store';
import { newId } from '../../lib/ids';
import { runCsgBooleanFromSelection } from '../../lib/csgSelection';
import { useOptionalDesignId } from './dock/DesignContext';

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  shortcut?: string;
  Icon: React.ComponentType<{ className?: string }>;
  run: () => void;
  keywords?: string[];
}

export function CommandPalette() {
  const keymap = useWorkspace(s => s.keymap);
  const bindings = toolKeysForProfile(keymap);
  const toolShortcut = (tool: Tool) => {
    if (keymap === 'sketchup' && tool === 'furnish') return 'Shift+R';
    return Object.keys(bindings).filter(key => bindings[key] === tool)
      .map(key => key === ' ' ? 'Space' : key.toUpperCase()).join(' / ');
  };
  const open = useWorkspace((s) => s.paletteOpen);
  const setOpen = useWorkspaceStore((s) => s.setPaletteOpen);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const loadPreset = useWorkspaceStore((s) => s.loadPreset);
  const setPresentMode = useWorkspaceStore((s) => s.setPresentMode);
  const setShortcutsOpen = useWorkspaceStore((s) => s.setShortcutsOpen);
  const navigate = useNavigate();
  const projectsReturnPath = useProjectsReturnPath();
  const designId = useOptionalDesignId();
  const rooms = useDesignStore((s) => s.state.rooms);
  const selectRoom = useDesignStore((s) => s.selectRoom);

  // Cmd/Ctrl-K to toggle anywhere
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const isMeta = e.metaKey || e.ctrlKey;
      if (isMeta && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const close = () => setOpen(false);

  const tools: { id: Tool; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'select', label: 'Select', Icon: CursorArrowRaysIcon },
    { id: 'wall', label: 'Wall', Icon: RectangleGroupIcon },
    { id: 'arc-wall', label: 'Arc wall', Icon: ArrowTrendingUpIcon },
    { id: 'door', label: 'Door', Icon: RectangleStackIcon },
    { id: 'window', label: 'Window', Icon: WindowIcon },
    { id: 'tile', label: 'Tile', Icon: Squares2X2Icon },
    { id: 'move', label: 'Move', Icon: ArrowsPointingOutIcon },
    { id: 'rotate', label: 'Rotate', Icon: ArrowUturnRightIcon },
    { id: 'scale', label: 'Scale', Icon: ArrowsRightLeftIcon },
    { id: 'measure', label: 'Measure', Icon: ArrowsRightLeftIcon },
    { id: 'sketcher', label: 'Sketcher', Icon: PencilSquareIcon },
    { id: 'furnish', label: 'Furnish', Icon: CubeIcon },
    { id: 'sketch-3d', label: '3D sketch → massing', Icon: PaintBrushIcon },
    { id: 'draft-line', label: 'CAD Line', Icon: PencilSquareIcon },
    { id: 'draft-polyline', label: 'CAD Polyline', Icon: PencilSquareIcon },
    { id: 'draft-spline', label: 'CAD Spline (curves)', Icon: PencilSquareIcon },
    { id: 'hatch', label: 'Hatch', Icon: Squares2X2Icon },
    { id: 'offset', label: 'Offset', Icon: ArrowsRightLeftIcon },
    { id: 'fillet', label: 'Fillet', Icon: ArrowsRightLeftIcon },
    { id: 'trim', label: 'Trim', Icon: ArrowsRightLeftIcon },
    { id: 'extend', label: 'Extend', Icon: ArrowsRightLeftIcon },
    { id: 'draft-arc', label: 'CAD Arc', Icon: PencilSquareIcon },
    { id: 'leader', label: 'Leader note', Icon: PencilSquareIcon },
    { id: 'area-tag', label: 'Area tag', Icon: Squares2X2Icon },
    { id: 'column', label: 'Column', Icon: CubeIcon },
    { id: 'beam', label: 'Beam', Icon: CubeIcon },
    { id: 'sweep', label: 'Sweep / Follow-me', Icon: CubeIcon },
    { id: 'angular', label: 'Angular dimension', Icon: ArrowsRightLeftIcon },
    { id: 'worktop', label: 'Worktop', Icon: Squares2X2Icon },
    { id: 'filler', label: 'Filler', Icon: Squares2X2Icon },
    { id: 'section', label: 'Section plane', Icon: ViewfinderCircleIcon },
  ];

  const views: { id: ViewMode; label: string; Icon: React.ComponentType<{ className?: string }>; shortcut: string }[] = [
    { id: 'plan', label: 'Plan view', Icon: Square2StackIcon, shortcut: '1' },
    { id: '3d', label: '3D view', Icon: CubeTransparentIcon, shortcut: '2' },
    { id: 'split', label: 'Split view', Icon: ViewColumnsIcon, shortcut: '3' },
    { id: 'triple', label: 'Triple view (plan + 3D + elevation)', Icon: RectangleStackIcon, shortcut: '8' },
    { id: 'split-pe', label: 'Plan + elevation', Icon: ArrowsRightLeftIcon, shortcut: '0' },
    { id: 'elevation', label: 'Elevation view', Icon: ChevronUpDownIcon, shortcut: '4' },
    { id: 'section', label: 'Section view', Icon: ViewfinderCircleIcon, shortcut: '5' },
    { id: 'quad', label: 'Quad view', Icon: Squares2X2Icon, shortcut: '6' },
    { id: 'walkthrough', label: 'Walk-through view', Icon: VideoCameraIcon, shortcut: '7' },
  ];

  // UX-G22: every panel registered in `PanelId` should be reachable from
  // the palette so the palette is a true keyboard index of the product.
  const panels: { id: PanelId; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'inspector', label: 'Inspector panel', Icon: AdjustmentsHorizontalIcon },
    { id: 'catalog', label: 'Catalog panel', Icon: Squares2X2Icon },
    { id: 'structure', label: 'Structure panel', Icon: WrenchScrewdriverIcon },
    { id: 'outputs-hub', label: 'Outputs hub panel', Icon: RectangleStackIcon },
    { id: 'construction-methods', label: 'Construction methods panel', Icon: WrenchScrewdriverIcon },
    { id: 'cutlist', label: 'Cutlist panel', Icon: ArchiveBoxIcon },
    { id: 'render', label: 'Render panel', Icon: PaintBrushIcon },
    { id: 'rooms', label: 'Rooms panel', Icon: HomeIcon },
    { id: 'outliner', label: 'Outliner panel', Icon: HomeIcon },
    { id: 'job-tree', label: 'Production job tree panel', Icon: ArchiveBoxIcon },
    { id: 'tracing', label: 'Tracing panel', Icon: PhotoIcon },
    { id: 'materials', label: 'Materials panel', Icon: PaintBrushIcon },
    { id: 'stylepacks', label: 'Stylepacks panel', Icon: PaintBrushIcon },
    { id: 'hardware', label: 'Hardware panel', Icon: WrenchScrewdriverIcon },
    { id: 'quote', label: 'Quote panel', Icon: PresentationChartLineIcon },
    { id: 'sheets', label: 'Sheets panel', Icon: PresentationChartLineIcon },
    { id: 'lighting', label: 'Lighting panel', Icon: PaintBrushIcon },
    { id: 'photometric', label: 'Photometric report panel', Icon: PresentationChartLineIcon },
    { id: 'layers', label: 'Layers panel', Icon: ArchiveBoxIcon },
    { id: 'mfg-rules', label: 'Manufacturing rules panel', Icon: Cog6ToothIcon },
    { id: 'kw-prefs', label: 'K&W defaults panel', Icon: Cog6ToothIcon },
    { id: 'wardrobe-internals', label: 'Wardrobe internals panel', Icon: ArchiveBoxIcon },
    { id: 'project-hub', label: 'Project hub panel', Icon: HomeIcon },
    { id: 'world-site', label: 'World / site panel', Icon: HomeIcon },
    { id: 'buildings', label: 'Buildings panel', Icon: HomeIcon },
    { id: 'floors', label: 'Floors panel', Icon: HomeIcon },
    { id: 'minimap', label: 'Minimap panel', Icon: ViewfinderCircleIcon },
    { id: 'comments', label: 'Comments panel', Icon: AdjustmentsHorizontalIcon },
    { id: 'history', label: 'History panel', Icon: AdjustmentsHorizontalIcon },
    { id: 'lamnaplus', label: 'LamnaPlus panel', Icon: AdjustmentsHorizontalIcon },
    { id: 'share', label: 'Share panel', Icon: AdjustmentsHorizontalIcon },
    { id: 'design-templates', label: 'Design templates panel', Icon: ArchiveBoxIcon },
    { id: 'design-tours', label: 'Design tours panel', Icon: VideoCameraIcon },
    { id: 'bake-views', label: 'Bake views panel', Icon: PaintBrushIcon },
    { id: 'asset-packs', label: 'Asset packs panel', Icon: ArchiveBoxIcon },
    { id: 'vendor-store', label: 'Vendor store panel', Icon: ArchiveBoxIcon },
    { id: 'sales-channels', label: 'Sales channels panel', Icon: PresentationChartLineIcon },
    { id: 'component-designer', label: 'Component designer panel', Icon: CodeBracketSquareIcon },
    { id: 'interop', label: 'Interop / IFC / DWG panel', Icon: CodeBracketSquareIcon },
    { id: 'ai-assist', label: 'AI assist panel', Icon: AdjustmentsHorizontalIcon },
  ];

  const actions: PaletteAction[] = [
    {
      id: 'jaali-wizard',
      group: 'Build',
      label: 'Jaali wizard',
      Icon: SparklesIcon,
      keywords: ['jaali', 'fretwork', 'pooja', 'motif', 'holes'],
      run: () => window.dispatchEvent(new CustomEvent('lamna-open-jaali-wizard')),
    },
    {
      id: 'pattern-array',
      group: 'Edit',
      label: 'Pattern array',
      Icon: SquaresPlusIcon,
      keywords: ['pattern', 'array', 'grid', 'radial', 'jaali'],
      run: () => window.dispatchEvent(new CustomEvent('lamna-open-pattern-array')),
    },
    {
      id: 'boolean-subtract',
      group: 'Edit',
      label: 'Boolean subtract',
      Icon: CubeIcon,
      keywords: ['subtract', 'csg', 'boolean', 'solid'],
      run: () => runCsgBooleanFromSelection('subtract'),
    },
    {
      id: 'goto-manufacturing',
      group: 'Navigate',
      label: 'Go to Manufacturing',
      Icon: WrenchScrewdriverIcon,
      keywords: ['manufacturing', 'cutlist', 'nest', 'factory', 'produce'],
      run: () => {
        if (designId) navigate(`/manufacturing/${designId}`);
        else toast.error('Open a design first');
      },
    },
    {
      id: 'undo',
      group: 'Edit',
      label: 'Undo',
      shortcut: 'Ctrl+Z',
      Icon: ArrowUturnLeftIcon,
      run: () => temporalStore.getState().undo(),
    },
    {
      id: 'redo',
      group: 'Edit',
      label: 'Redo',
      shortcut: 'Ctrl+Shift+Z',
      Icon: ArrowUturnRightIcon,
      run: () => temporalStore.getState().redo(),
    },
    {
      id: 'clear-selection',
      group: 'Edit',
      label: 'Clear selection',
      Icon: XCircleIcon,
      keywords: ['deselect', 'none', 'module', 'wall'],
      run: () => {
        useWorkspaceStore.getState().clearSelection();
        useDesignStore.getState().selectModule(null);
      },
    },
    {
      id: 'auto-dim-room',
      group: 'Room',
      label: 'Auto-dimension all walls (active room)',
      Icon: ArrowsPointingOutIcon,
      keywords: ['dimension', 'walls', 'linear', 'measure', 'structure'],
      run: () => {
        const ds = useDesignStore.getState();
        const room =
          ds.state.rooms.find((r) => r.id === ds.selectedRoomId) ?? ds.state.rooms[0];
        if (!room) {
          toast.error('No room to dimension');
          return;
        }
        const dims = autoDimensionRoom(room.walls, room.doors ?? [], room.windows ?? []);
        const next = dims.map((d) => ({ ...d, id: newId('dim') }));
        if (!ds.replaceRoomLinearDimensions(room.id, next)) return;
        if (next.length === 0) {
          toast.message('No dimensions generated (no walls?)');
        } else {
          toast.success(
            `Applied ${next.length} wall auto-dimension${next.length === 1 ? '' : 's'}`
          );
        }
      },
    },
    {
      id: 'shortcuts',
      group: 'Help',
      label: 'Show keyboard shortcuts',
      shortcut: '?',
      Icon: CodeBracketSquareIcon,
      run: () => setShortcutsOpen(true),
    },
    {
      id: 'preset-design',
      group: 'Layout',
      label: 'Load preset · Design',
      Icon: Cog6ToothIcon,
      run: () => loadPreset('design'),
    },
    {
      id: 'preset-manufacture',
      group: 'Layout',
      label: 'Load preset · Manufacture',
      Icon: Cog6ToothIcon,
      run: () => loadPreset('manufacture'),
    },
    {
      id: 'present',
      group: 'Layout',
      label: 'Enter Present mode',
      Icon: PresentationChartLineIcon,
      run: () => setPresentMode(true),
    },
    {
      id: 'goto-projects',
      group: 'Navigate',
      label: 'Go to Projects',
      Icon: HomeIcon,
      run: () => navigate(projectsReturnPath),
    },
  ];

  return (
    <HDialog open={open} onClose={close} className="relative z-[100]">
      <DialogBackdrop className="fixed inset-0 bg-black/45 backdrop-blur-sm" />
      <div className="fixed inset-0 flex items-start justify-center pt-[12vh] p-4">
        <DialogPanel className="w-full max-w-xl">
          <Command label="Command palette" loop>
            <Command.Input placeholder="Type a command, tool, or jump…" autoFocus />
            <Command.List>
              <Command.Empty>No matches.</Command.Empty>

              <Command.Group heading="Tools">
                {tools.map((t) => (
                  <Command.Item
                    key={t.id}
                    value={`tool ${t.label}`}
                    onSelect={() => {
                      activateEditorTool(t.id);
                      if (t.id === 'furnish') useWorkspaceStore.getState().openPanel('catalog', { toggle: false });
                      close();
                    }}
                  >
                    <t.Icon className="size-4 opacity-70" />
                    <span className="flex-1">{t.label}</span>
                    <kbd className="text-[10px] rounded bg-[color:var(--muted)] px-1.5 py-0.5">
                      {toolShortcut(t.id)}
                    </kbd>
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group heading="View">
                {views.map((v) => (
                  <Command.Item
                    key={v.id}
                    value={`view ${v.label}`}
                    onSelect={() => {
                      setViewMode(v.id);
                      close();
                    }}
                  >
                    <v.Icon className="size-4 opacity-70" />
                    <span className="flex-1">{v.label}</span>
                    <kbd className="text-[10px] rounded bg-[color:var(--muted)] px-1.5 py-0.5">
                      {v.shortcut}
                    </kbd>
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group heading="Panels">
                {panels.map((p) => (
                  <Command.Item
                    key={p.id}
                    value={`panel ${p.label} ${p.id}`}
                    onSelect={() => {
                      openPanel(p.id);
                      close();
                    }}
                  >
                    <p.Icon className="size-4 opacity-70" />
                    <span className="flex-1">Toggle {p.label}</span>
                  </Command.Item>
                ))}
              </Command.Group>

              {rooms.length > 0 && (
                <Command.Group heading="Go to room">
                  {rooms.map((r) => (
                    <Command.Item
                      key={r.id}
                      value={`room ${r.name}`}
                      onSelect={() => {
                        selectRoom(r.id);
                        close();
                      }}
                    >
                      <HomeIcon className="size-4 opacity-70" />
                      <span className="flex-1">{r.name}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              <Command.Group heading="Actions">
                {actions.map((a) => (
                  <Command.Item
                    key={a.id}
                    value={`${a.group} ${a.label} ${a.keywords?.join(' ') ?? ''}`}
                    onSelect={() => {
                      a.run();
                      close();
                    }}
                  >
                    <a.Icon className="size-4 opacity-70" />
                    <span className="flex-1">{a.label}</span>
                    {a.shortcut && (
                      <kbd className="text-[10px] rounded bg-[color:var(--muted)] px-1.5 py-0.5">
                        {a.shortcut}
                      </kbd>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPanel>
      </div>
    </HDialog>
  );
}
