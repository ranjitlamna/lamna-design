import { Dialog as HDialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import type { ReactNode } from 'react';

type Size = 'sm' | 'md' | 'lg' | 'xl';
type IconTone = 'primary' | 'emerald' | 'amber' | 'red' | 'slate';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** Small label above the title (e.g. "Design"). */
  eyebrow?: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  iconTone?: IconTone;
  size?: Size;
  /** Footer content. Use `<DialogFooter>` for the standard layout. */
  footer?: ReactNode;
  /** Hide the default close (X) button in the header. */
  hideCloseButton?: boolean;
  fitViewport?: boolean;
  children?: ReactNode;
}

const sizeMaxW: Record<Size, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
};

const iconToneClass: Record<IconTone, string> = {
  primary: 'bg-[color:var(--primary)]/10 text-[color:var(--primary)]',
  emerald: 'bg-emerald-500/10 text-emerald-600',
  amber: 'bg-amber-500/10 text-amber-600',
  red: 'bg-red-500/10 text-red-600',
  slate: 'bg-slate-500/10 text-slate-600',
};

/**
 * Themed modal that mirrors LamnaPlus's `ModuleShellDialog`: blurred backdrop,
 * rounded panel with hairline ring, eyebrow + title + description header, a
 * scrolling body, and a pinned footer for actions.
 */
export function Dialog({
  open,
  onClose,
  eyebrow,
  title,
  description,
  icon,
  iconTone = 'primary',
  size = 'md',
  footer,
  hideCloseButton = false,
  fitViewport = false,
  children,
}: DialogProps) {
  return (
    <HDialog open={open} onClose={onClose} className="relative z-50">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-black/50 backdrop-blur-sm data-[closed]:opacity-0 transition-opacity duration-150"
      />
      <div className="fixed inset-0 flex items-center justify-center p-4 overflow-y-auto">
        <DialogPanel
          transition
          className={[
            'w-full',
            fitViewport ? 'max-h-[calc(100dvh-2rem)]' : '',
            sizeMaxW[size],
            'flex flex-col rounded-xl bg-[color:var(--card)] text-[color:var(--card-foreground)]',
            'shadow-2xl ring-1 ring-[color:var(--border)]/60 outline-none',
            'data-[closed]:opacity-0 data-[closed]:scale-95 transition-all duration-150',
          ].join(' ')}
        >
          <header className="flex items-start gap-3 p-4 sm:p-5 border-b border-[color:var(--border)]/60">
            {icon && (
              <span
                className={[
                  'flex size-9 shrink-0 items-center justify-center rounded-lg',
                  iconToneClass[iconTone],
                ].join(' ')}
              >
                {icon}
              </span>
            )}
            <div className="flex-1 min-w-0">
              {eyebrow && (
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
                  {eyebrow}
                </p>
              )}
              <DialogTitle as="h2" className="text-lg font-semibold text-[color:var(--foreground)] leading-tight">
                {title}
              </DialogTitle>
              {description && (
                <p className="mt-0.5 text-sm text-[color:var(--muted-foreground)]">
                  {description}
                </p>
              )}
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="rounded-lg p-1 text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]"
              >
                <XMarkIcon className="size-5" />
              </button>
            )}
          </header>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
            {children}
          </div>

          {footer && (
            <footer className="flex items-center justify-end gap-2 p-3 sm:p-4 border-t border-[color:var(--border)]/60 bg-[color:var(--muted)]/30 rounded-b-xl">
              {footer}
            </footer>
          )}
        </DialogPanel>
      </div>
    </HDialog>
  );
}

/** Standard label + control wrapper used inside Dialog bodies. */
export function FormField({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={htmlFor}
        className="block text-xs font-medium text-[color:var(--foreground)]"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[color:var(--muted-foreground)]">{hint}</p>
      ) : null}
    </div>
  );
}

/** Standard themed text input matching LamnaPlus form fields. */
export const inputClass =
  'w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--background)] ' +
  'px-3 py-2 text-sm text-[color:var(--foreground)] placeholder:text-[color:var(--muted-foreground)] ' +
  'focus:outline-none focus:ring-2 focus:ring-[color:var(--ring)] focus:border-[color:var(--primary)]';
