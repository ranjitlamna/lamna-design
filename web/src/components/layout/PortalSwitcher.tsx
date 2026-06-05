import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { useAuthStore } from '../../stores/auth.store';

export type PortalId = 'designer' | 'production' | 'mes' | 'admin';

const PORTALS: {
  id: PortalId;
  label: string;
  short: string;
  path: string;
  role?: 'production' | 'admin';
}[] = [
  { id: 'designer', label: 'Designer', short: 'Design', path: '/projects' },
  { id: 'production', label: 'Production', short: 'Prod', path: '/production', role: 'production' },
  { id: 'mes', label: 'MES (Station)', short: 'MES', path: '/station' },
  { id: 'admin', label: 'Admin', short: 'Admin', path: '/admin', role: 'admin' },
];

export function detectPortal(pathname: string): PortalId {
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/production')) return 'production';
  if (pathname.startsWith('/station')) return 'mes';
  return 'designer';
}

interface PortalSwitcherProps {
  /** `workspace` matches design shell CSS vars; `slate` for legacy admin; `dark` for station scanner. */
  tone?: 'workspace' | 'slate' | 'dark';
  /** Tighter summary + menu for the design canvas ribbon. */
  compact?: boolean;
}

export function PortalSwitcher({ tone = 'workspace', compact }: PortalSwitcherProps) {
  const pathname = useLocation().pathname;
  const navigate = useNavigate();
  const canProduction = useAuthStore((s) => s.hasRole('production'));
  const canAdmin = useAuthStore((s) => s.hasRole('admin'));
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const active = detectPortal(pathname);
  const current = PORTALS.find((p) => p.id === active) ?? PORTALS[0]!;

  const visible = PORTALS.filter((p) => {
    if (p.role === 'production') return canProduction;
    if (p.role === 'admin') return canAdmin;
    return true;
  });

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const shell =
    tone === 'dark'
      ? {
          border: 'border-slate-600',
          bg: 'bg-slate-800',
          text: 'text-slate-100',
          muted: 'text-slate-400',
          hover: 'hover:bg-slate-700',
          active: 'bg-emerald-600/25 text-emerald-200',
        }
      : tone === 'slate'
        ? {
            border: 'border-slate-200',
            bg: 'bg-white',
            text: 'text-slate-800',
            muted: 'text-slate-500',
            hover: 'hover:bg-slate-50',
            active: 'bg-blue-50 text-blue-900',
          }
        : {
            border: 'border-[color:var(--border)]',
            bg: 'bg-[color:var(--muted)]',
            text: 'text-[color:var(--foreground)]',
            muted: 'text-[color:var(--muted-foreground)]',
            hover: 'hover:bg-[color:var(--accent)]',
            active: 'bg-[color:var(--primary)]/15 text-[color:var(--primary)]',
          };

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-left ${shell.border} ${shell.bg} ${shell.text} ${shell.hover}`}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="flex flex-col min-w-0 leading-tight">
          <span className={`font-semibold ${compact ? 'text-[10px]' : 'text-xs'}`}>
            {compact ? current.short : current.label}
          </span>
          {!compact && (
            <span className={`text-[10px] font-normal ${shell.muted}`}>Lamna portal</span>
          )}
        </span>
        <ChevronDownIcon className={`size-3.5 shrink-0 ${shell.muted}`} />
      </button>
      {open && (
        <ul
          role="listbox"
          className={`absolute left-0 top-full z-[400] mt-1 min-w-[11rem] rounded-md border py-1 shadow-lg ${shell.border} ${shell.bg}`}
        >
          {visible.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                role="option"
                aria-selected={p.id === active}
                className={`w-full text-left px-3 py-1.5 text-xs ${p.id === active ? shell.active : `${shell.text} ${shell.hover}`}`}
                onClick={() => {
                  setOpen(false);
                  navigate(p.path);
                }}
              >
                <div className="font-medium">{p.label}</div>
                <div className={`text-[10px] font-normal ${shell.muted}`}>{p.path}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
