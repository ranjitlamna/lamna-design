import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'outline' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  loading?: boolean;
}

const base =
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] ' +
  'disabled:opacity-50 disabled:pointer-events-none';

const variants: Record<Variant, string> = {
  primary:
    'bg-[color:var(--primary)] text-[color:var(--primary-foreground)] ' +
    'hover:bg-[color:var(--primary-dim)] shadow-sm',
  outline:
    'bg-transparent text-[color:var(--foreground)] border border-[color:var(--border)] ' +
    'hover:bg-[color:var(--muted)]',
  ghost:
    'bg-transparent text-[color:var(--foreground)] hover:bg-[color:var(--muted)]',
  danger:
    'bg-red-600 text-white hover:bg-red-700 shadow-sm',
};

const sizes: Record<Size, string> = {
  sm: 'text-xs h-8 px-3',
  md: 'text-sm h-9 px-4',
};

export function Button({
  variant = 'outline',
  size = 'md',
  leftIcon,
  rightIcon,
  loading,
  disabled,
  className = '',
  children,
  ...rest
}: Props) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={[base, variants[variant], sizes[size], className].join(' ')}
    >
      {leftIcon}
      {loading ? <span className="opacity-80">Working…</span> : children}
      {rightIcon}
    </button>
  );
}
