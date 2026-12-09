import {
  Square2StackIcon,
  CubeTransparentIcon,
  ViewColumnsIcon,
  Squares2X2Icon as QuadIcon,
  ChevronUpDownIcon,
  ArrowsRightLeftIcon,
  EyeIcon,
  ScissorsIcon,
  RectangleStackIcon,
  EllipsisHorizontalIcon,
} from '@heroicons/react/24/outline';
import { useEffect, useRef, useState } from 'react';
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
  { id: 'triple', label: 'Triple', Icon: RectangleStackIcon, shortcut: '8' },
  { id: 'split-pe', label: 'P+E', Icon: ArrowsRightLeftIcon, shortcut: '0' },
  { id: 'elevation', label: 'Elevation', Icon: ChevronUpDownIcon, shortcut: '4' },
  { id: 'section', label: 'Section', Icon: ScissorsIcon, shortcut: '5' },
  { id: 'quad', label: 'Quad', Icon: QuadIcon, shortcut: '6' },
  { id: 'walkthrough', label: 'Walk', Icon: EyeIcon, shortcut: '7' },
];

const PRIMARY_VIEWS = VIEWS.slice(0, 4);
const SECONDARY_VIEWS = VIEWS.slice(4);

export function ViewModeSwitcher({ compact = false }: { compact?: boolean }) {
  const view = useWorkspace((s) => s.viewMode);
  const setView = useWorkspaceStore((s) => s.setViewMode);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeView = VIEWS.find((v) => v.id === view) ?? VIEWS[0];
  const primary = compact ? PRIMARY_VIEWS.slice(0, 2) : PRIMARY_VIEWS;
  const secondary = compact ? VIEWS.slice(2) : SECONDARY_VIEWS;
  const activeSecondary = secondary.some((v) => v.id === view);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const selectView = (id: ViewMode) => {
    setView(id);
    setOpen(false);
  };

  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] p-0.5 shadow-[var(--ws-shadow-soft)]"
      data-tour="view-mode"
    >
      {primary.map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => selectView(v.id)}
          title={`${v.label} (${v.shortcut})`}
          aria-label={`${v.label} (${v.shortcut})`}
          aria-pressed={view === v.id}
          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${
            view === v.id
              ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
              : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]'
          }`}
        >
          <v.Icon className="size-3.5" />
          <span className={compact || view === v.id ? 'inline' : 'hidden 2xl:inline'}>{v.label}</span>
        </button>
      ))}
      <div className="relative" ref={menuRef} onKeyDown={(e) => {
        if (!open || e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        menuRef.current?.querySelector('button')?.focus();
      }}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title="More view modes"
          aria-label="More view modes"
          aria-expanded={open}
          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${
            activeSecondary
              ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
              : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]'
          }`}
        >
          {activeSecondary ? <activeView.Icon className="size-3.5" /> : <EllipsisHorizontalIcon className="size-3.5" />}
          <span className={activeSecondary ? 'inline' : 'hidden 2xl:inline'}>
            {activeSecondary ? activeView.label : 'More'}
          </span>
        </button>
        {open ? (
          <div className="absolute left-0 top-full z-50 mt-2 min-w-[180px] rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] p-1 text-xs shadow-[var(--ws-shadow-strong)]">
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
              Drawing views
            </p>
            {secondary.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => selectView(v.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-[color:var(--muted)] ${
                  view === v.id ? 'text-[color:var(--primary)]' : 'text-[color:var(--foreground)]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <v.Icon className="size-4" />
                  {v.label}
                </span>
                <kbd className="rounded bg-[color:var(--muted)] px-1.5 py-0.5 text-[10px] text-[color:var(--muted-foreground)]">
                  {v.shortcut}
                </kbd>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
