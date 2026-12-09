import { Dialog } from '../ui/Dialog';
import { ArrowDownTrayIcon, CommandLineIcon } from '@heroicons/react/24/outline';
import { useWorkspace, useWorkspaceStore, type KeymapProfile } from '../../stores/workspace.store';
import { shortcutsForProfile } from '../../lib/keymaps';
import { downloadShortcutGuide } from '../../lib/shortcutGuide';

const SCOPE_LABEL: Record<string, string> = {
  tool: 'Tools',
  view: 'View',
  edit: 'Editing',
  panel: 'Panels',
  global: 'Global',
};

export function ShortcutsDialog() {
  const open = useWorkspace((s) => s.shortcutsOpen);
  const keymap = useWorkspace((s) => s.keymap);
  const editorLayout = useWorkspace((s) => s.editorLayout);
  const setOpen = useWorkspaceStore((s) => s.setShortcutsOpen);
  const setKeymap = useWorkspaceStore((s) => s.setKeymap);

  const grouped = shortcutsForProfile(keymap).reduce<
    Record<string, ReturnType<typeof shortcutsForProfile>>
  >((acc, s) => {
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
      footer={
        <button
          type="button"
          data-testid="download-shortcuts"
          onClick={downloadShortcutGuide}
          className="inline-flex items-center gap-1.5 rounded-md bg-[color:var(--primary)] px-3 py-1.5 text-xs font-medium text-white"
        >
          <ArrowDownTrayIcon className="size-3.5" />
          Download PDF
        </button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-[color:var(--muted-foreground)]">Keymap profile</span>
        {editorLayout === 'sketchup' ? (
          <span className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/30 px-2 py-1 text-xs text-[color:var(--muted-foreground)]">
            SketchUp layout — {keymap === 'sketchup' ? 'SketchUp keys' : 'Lamna keys'}
          </span>
        ) : null}
        {(['lamna', 'sketchup'] as KeymapProfile[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setKeymap(p)}
            className={`rounded-md border px-2 py-1 text-xs capitalize ${
              keymap === p
                ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/10 text-[color:var(--primary)]'
                : 'border-[color:var(--border)]'
            }`}
          >
            {p === 'sketchup' ? 'SketchUp' : 'Lamna'}
          </button>
        ))}
      </div>
      {keymap === 'sketchup' && (
        <p className="mb-4 text-xs text-[color:var(--muted-foreground)]">
          In Lamna, L draws a wall and R / C sketch on a 3D face. Use Components to place catalogue items,
          Pattern Array for repeated copies, and Delete to remove a selection.
        </p>
      )}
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
