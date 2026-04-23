import { Dialog } from '../ui/Dialog';
import { CommandLineIcon } from '@heroicons/react/24/outline';
import { useWorkspace, useWorkspaceStore } from '../../stores/workspace.store';
import { SHORTCUTS } from '../../hooks/useKeyboardShortcuts';

const SCOPE_LABEL: Record<string, string> = {
  tool: 'Tools',
  view: 'View',
  edit: 'Editing',
  panel: 'Panels',
  global: 'Global',
};

export function ShortcutsDialog() {
  const open = useWorkspace((s) => s.shortcutsOpen);
  const setOpen = useWorkspaceStore((s) => s.setShortcutsOpen);

  const grouped = SHORTCUTS.reduce<Record<string, typeof SHORTCUTS>>((acc, s) => {
    (acc[s.scope] ??= []).push(s);
    return acc;
  }, {});

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Keyboard shortcuts"
      eyebrow="Workspace"
      icon={<CommandLineIcon className="size-5" />}
      size="lg"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {Object.entries(grouped).map(([scope, list]) => (
          <section key={scope}>
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--muted-foreground)] mb-2">
              {SCOPE_LABEL[scope] ?? scope}
            </h3>
            <ul className="space-y-1">
              {list.map((s) => (
                <li
                  key={s.combo + s.description}
                  className="flex items-center justify-between text-sm py-1"
                >
                  <span className="text-[color:var(--foreground)]">{s.description}</span>
                  <kbd className="rounded border border-[color:var(--border)] bg-[color:var(--muted)] px-1.5 py-0.5 text-[11px] font-mono text-[color:var(--muted-foreground)]">
                    {s.combo}
                  </kbd>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
