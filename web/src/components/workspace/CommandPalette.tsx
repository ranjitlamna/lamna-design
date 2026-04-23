import { Command } from 'cmdk';
import { useEffect } from 'react';
import { Dialog as HDialog, DialogBackdrop, DialogPanel } from '@headlessui/react';
import { useNavigate } from 'react-router-dom';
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
  const open = useWorkspace((s) => s.paletteOpen);
  const setOpen = useWorkspaceStore((s) => s.setPaletteOpen);
  const setTool = useWorkspaceStore((s) => s.setTool);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const togglePanelVisible = useWorkspaceStore((s) => s.togglePanelVisible);
  const loadPreset = useWorkspaceStore((s) => s.loadPreset);
  const setPresentMode = useWorkspaceStore((s) => s.setPresentMode);
  const setShortcutsOpen = useWorkspaceStore((s) => s.setShortcutsOpen);
  const navigate = useNavigate();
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

  const tools: { id: Tool; label: string; Icon: React.ComponentType<{ className?: string }>; shortcut: string }[] = [
    { id: 'select', label: 'Select', Icon: CursorArrowRaysIcon, shortcut: 'V' },
    { id: 'wall', label: 'Wall', Icon: RectangleGroupIcon, shortcut: 'W' },
    { id: 'door', label: 'Door', Icon: RectangleStackIcon, shortcut: 'D' },
    { id: 'window', label: 'Window', Icon: WindowIcon, shortcut: 'N' },
    { id: 'tile', label: 'Tile', Icon: Squares2X2Icon, shortcut: 'T' },
    { id: 'measure', label: 'Measure', Icon: ArrowsRightLeftIcon, shortcut: 'M' },
    { id: 'sketcher', label: 'Sketcher', Icon: PencilSquareIcon, shortcut: 'K' },
    { id: 'furnish', label: 'Furnish', Icon: CubeIcon, shortcut: 'F' },
    { id: 'sketch-3d', label: '3D sketch → massing', Icon: PaintBrushIcon, shortcut: 'E' },
  ];

  const views: { id: ViewMode; label: string; Icon: React.ComponentType<{ className?: string }>; shortcut: string }[] = [
    { id: 'plan', label: 'Plan view', Icon: Square2StackIcon, shortcut: '1' },
    { id: '3d', label: '3D view', Icon: CubeTransparentIcon, shortcut: '2' },
    { id: 'split', label: 'Split view', Icon: ViewColumnsIcon, shortcut: '3' },
    { id: 'split-pe', label: 'Plan + elevation', Icon: ArrowsRightLeftIcon, shortcut: '0' },
    { id: 'elevation', label: 'Elevation view', Icon: ChevronUpDownIcon, shortcut: '4' },
    { id: 'section', label: 'Section view', Icon: ViewfinderCircleIcon, shortcut: '5' },
    { id: 'quad', label: 'Quad view', Icon: Squares2X2Icon, shortcut: '6' },
    { id: 'walkthrough', label: 'Walk-through view', Icon: VideoCameraIcon, shortcut: '7' },
  ];

  const panels: { id: PanelId; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'inspector', label: 'Inspector panel', Icon: AdjustmentsHorizontalIcon },
    { id: 'catalog', label: 'Catalog panel', Icon: Squares2X2Icon },
    { id: 'structure', label: 'Structure panel', Icon: WrenchScrewdriverIcon },
    { id: 'cutlist', label: 'Cutlist panel', Icon: ArchiveBoxIcon },
    { id: 'render', label: 'Render panel', Icon: PaintBrushIcon },
    { id: 'rooms', label: 'Rooms panel', Icon: HomeIcon },
    { id: 'tracing', label: 'Tracing panel', Icon: PhotoIcon },
  ];

  const actions: PaletteAction[] = [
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
        ds.replaceRoomLinearDimensions(room.id, next);
        if (next.length === 0) {
          toast.message('No dimensions generated (no walls?)');
        } else {
          toast.success(
            `Applied ${next.length} wall auto-dimension${next.length === 1 ? '' : 's'} (replaced previous linear dimensions)`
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
      run: () => navigate('/projects'),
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
                      setTool(t.id);
                      close();
                    }}
                  >
                    <t.Icon className="size-4 opacity-70" />
                    <span className="flex-1">{t.label}</span>
                    <kbd className="text-[10px] rounded bg-[color:var(--muted)] px-1.5 py-0.5">
                      {t.shortcut}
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
                    value={`panel ${p.label}`}
                    onSelect={() => {
                      togglePanelVisible(p.id);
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
                    value={`${a.group} ${a.label}`}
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
