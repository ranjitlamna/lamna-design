import {
  Square2StackIcon,
  CubeTransparentIcon,
  ViewColumnsIcon,
  Squares2X2Icon as QuadIcon,
  ChevronUpDownIcon,
  ArrowsRightLeftIcon,
  EyeIcon,
  ScissorsIcon,
} from '@heroicons/react/24/outline';
import { useWorkspace, useWorkspaceStore, type ViewMode } from '../../stores/workspace.store';

interface ViewItem {
  id: ViewMode;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  shortcut: string;
}

const VIEWS: ViewItem[] = [
  { id: 'plan', label: 'Plan', Icon: Square2StackIcon, shortcut: '1' },
  { id: '3d', label: '3D', Icon: CubeTransparentIcon, shortcut: '2' },
  { id: 'split', label: 'Split', Icon: ViewColumnsIcon, shortcut: '3' },
  { id: 'split-pe', label: 'P+E', Icon: ArrowsRightLeftIcon, shortcut: '0' },
  { id: 'elevation', label: 'Elevation', Icon: ChevronUpDownIcon, shortcut: '4' },
  { id: 'section', label: 'Section', Icon: ScissorsIcon, shortcut: '5' },
  { id: 'quad', label: 'Quad', Icon: QuadIcon, shortcut: '6' },
  { id: 'walkthrough', label: 'Walk', Icon: EyeIcon, shortcut: '7' },
];

export function ViewModeSwitcher() {
  const view = useWorkspace((s) => s.viewMode);
  const setView = useWorkspaceStore((s) => s.setViewMode);
  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-0.5 shadow-[var(--ws-shadow-soft)]"
      data-tour="view-mode"
    >
      {VIEWS.map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => setView(v.id)}
          title={`${v.label} (${v.shortcut})`}
          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${
            view === v.id
              ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
              : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]'
          }`}
        >
          <v.Icon className="size-3.5" />
          <span className="hidden sm:inline">{v.label}</span>
        </button>
      ))}
    </div>
  );
}
