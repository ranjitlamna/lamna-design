import { useMemo, useState } from 'react';
import { WrenchScrewdriverIcon, MagnifyingGlassIcon, LinkIcon } from '@heroicons/react/24/outline';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useLpDesignLinks, useLpHardware, type LpHardware } from '../../../hooks/useLamnaPlus';

/**
 * Read-only view of the LamnaPlus hardware catalog (hinges, runners, handles,
 * fasteners) for the linked project. Lamna Design doesn't own hardware
 * inventory — LamnaPlus does — so the panel is intentionally a browser, not
 * an editor. Designers reference items by name in module notes; the next
 * iteration will add drag-to-attach onto modules.
 */
export function HardwarePanel() {
  const designId = useOptionalDesignId();
  if (!designId) {
    return (
      <p className="p-4 text-xs text-[color:var(--muted-foreground)]">
        Open a design to browse the hardware catalog.
      </p>
    );
  }
  return <HardwarePanelInner designId={designId} />;
}

function HardwarePanelInner({ designId }: { designId: string }) {
  const linksQ = useLpDesignLinks(designId);
  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;
  const hwQ = useLpHardware(lpProjectId);
  const [filter, setFilter] = useState('');

  const grouped = useMemo(() => {
    const items = hwQ.data ?? [];
    const f = filter.trim().toLowerCase();
    const matching = f
      ? items.filter(
          (i) =>
            i.name.toLowerCase().includes(f) ||
            (i.category ?? '').toLowerCase().includes(f) ||
            (i.vendor ?? '').toLowerCase().includes(f)
        )
      : items;
    const map = new Map<string, LpHardware[]>();
    for (const item of matching) {
      const key = item.category ?? 'Uncategorised';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [hwQ.data, filter]);

  if (!lpProjectId) {
    return (
      <div className="p-4 text-xs text-[color:var(--muted-foreground)] flex items-start gap-2">
        <LinkIcon className="size-4 shrink-0 mt-0.5" />
        <p>
          Link this design to a LamnaPlus project to browse its hardware
          catalog. Use the LamnaPlus panel to pick a project.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col text-xs">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <WrenchScrewdriverIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
        <span className="font-semibold">Hardware</span>
        <span className="text-[10px] text-[color:var(--muted-foreground)] ml-auto">
          {hwQ.data?.length ?? 0} item(s)
        </span>
      </div>
      <div className="border-b border-[color:var(--border)] px-2 py-1.5">
        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-[color:var(--muted-foreground)]" />
          <input
            type="text"
            placeholder="Search hardware…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="ws-input pl-7 h-7 text-xs w-full"
          />
        </div>
      </div>
      <div className="flex-1 overflow-auto">
        {hwQ.isLoading ? (
          <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Loading…</p>
        ) : hwQ.error ? (
          <p className="p-4 text-xs text-rose-600">Failed to load hardware.</p>
        ) : grouped.length === 0 ? (
          <p className="p-4 text-xs text-[color:var(--muted-foreground)]">No hardware matches.</p>
        ) : (
          grouped.map(([category, items]) => (
            <details key={category} open className="border-b border-[color:var(--border)]/50">
              <summary className="cursor-pointer px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)] bg-[color:var(--muted)]/40">
                {category} · {items.length}
              </summary>
              <ul className="divide-y divide-[color:var(--border)]/30">
                {items.map((h) => (
                  <li key={h.id} className="px-3 py-1.5 flex items-baseline gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate" title={h.name}>
                        {h.name}
                      </div>
                      <div className="text-[10px] text-[color:var(--muted-foreground)] truncate">
                        {h.vendor ?? '—'}
                        {h.unit ? ` · ${h.unit}` : ''}
                      </div>
                    </div>
                    {h.unitPrice != null && (
                      <div className="font-mono text-[11px] tabular-nums">
                        {h.unitPrice.toFixed(2)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ))
        )}
      </div>
    </div>
  );
}
