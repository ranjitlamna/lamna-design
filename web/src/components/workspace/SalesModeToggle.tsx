import { useWorkspace, useWorkspaceStore } from '../../stores/workspace.store';
import { isSalesMode } from '../../lib/salesMode';

/** Sales-mode flag used by SketchUp + staged shells (C5). */
export function useSalesModeOn(): boolean {
  return isSalesMode(
    useWorkspace((s) => s.salesMode),
    import.meta.env.VITE_SALES_MODE as string | undefined
  );
}

/** Toggle dealer sales funnel. One instance per shell (SketchUp vs staged). */
export function SalesModeToggle({ className = '' }: { className?: string }) {
  const salesOn = useSalesModeOn();
  const setSalesMode = useWorkspaceStore((s) => s.setSalesMode);
  return (
    <button
      type="button"
      data-testid="sales-mode-toggle"
      aria-pressed={salesOn}
      title="Sales mode — walls, catalog, quote, share, sign-off"
      onClick={() => setSalesMode(!salesOn)}
      className={`rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${
        salesOn
          ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
          : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]'
      } ${className}`}
    >
      Sales
    </button>
  );
}
