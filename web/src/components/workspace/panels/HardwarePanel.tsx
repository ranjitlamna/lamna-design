import { useMemo, useState } from 'react';
import { WrenchScrewdriverIcon, MagnifyingGlassIcon, LinkIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { BUILTIN_SUPPLY_CATALOG, buildHardwareSchedule } from '@lamna/parametric';
import { HardwareSheetButton } from '../HardwareSheetButton';
import { ManufacturerFitting } from '../ManufacturerFitting';
import { sensysArticle, runnerArticle, isBuiltInHinge } from '@lamna/parametric';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useDesignStore } from '../../../stores/design.store';
import { useLpDesignLinks, useLpHardware, type LpHardware } from '../../../hooks/useLamnaPlus';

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
  const [showLibrary,setShowLibrary] = useState(false);
  const [filter, setFilter] = useState('');

  const grouped = useMemo(() => {
    const items = hwQ.data ?? [];
    const f = filter.trim().toLowerCase();
    const matching = f
      ? items.filter(
          (i) =>
            i.name.toLowerCase().includes(f) ||
            (i.category ?? '').toLowerCase().includes(f) ||
            (i.vendor ?? '').toLowerCase().includes(f) || i.sizes?.some(s => (s.sku ?? '').toLowerCase().includes(f) || s.label.toLowerCase().includes(f))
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

  const moduleId = useDesignStore(s => s.selectedModuleId);
  function attach(item: LpHardware, size: NonNullable<LpHardware['sizes']>[number]) {
    const store = useDesignStore.getState();
    const room = store.state.rooms.find(r => r.id === store.selectedRoomId);
    const mod = room?.modules.find(m => m.id === moduleId);
    if (!room || !mod || !size.sku) return;
    const catalogItemId = 'lp:hardware:' + item.id + ':' + size.id;
    const refs = mod.catalogAccessoryRefs ?? [];
    if (refs.some(r => r.catalogItemId === catalogItemId)) { toast.message('Variant already attached'); return; }

    const role = isBuiltInHinge(undefined,size.sku) ? 'hinge'
      : runnerArticle({sku:size.sku,brand:item.vendor}) || item.category === 'drawer_channel' || item.category === 'tandem_system' ? 'runner' : item.category ?? 'accessory';
    const upgrade = refs.find(r => r.catalogItemId.startsWith('built-in:') && r.hardwareSku === size.sku &&
      (sensysArticle({sku:size.sku,brand:item.vendor}) || runnerArticle({sku:size.sku,brand:item.vendor})));
    if (!upgrade && refs.length >= 50) { toast.error('At most 50 linked items per cabinet.'); return; }
    const linked = {
      catalogItemId, hardwareSku: size.sku, role, qty: upgrade?.qty ?? (role === 'runner' ? Math.max(1,mod.drawers) : 1), hingeMounts:upgrade?.hingeMounts, hardwareVariant: {
        typeId: item.id, sizeId: size.id, name: item.name.slice(0,160), brand: item.vendor?.slice(0,120),
        nominalSizeMm: size.nominalSizeMm, requiresMinSpaceMm: size.requiresMinSpaceMm,
        sizeLabel: size.label, sheets: item.specFiles ?? [],
      },
    };
    store.updateModule(room.id,mod.id,{catalogAccessoryRefs:upgrade ? refs.map(r=>r===upgrade?linked:r) : [...refs,linked]});
    toast.success('Attached ' + size.sku);
  }
  if (lpProjectId && showLibrary) return <div className="flex h-full flex-col">
    <button className="ws-button" onClick={()=>setShowLibrary(false)}>Back to project inventory</button>
    <div className="min-h-0 flex-1"><BuiltInHardwareBrowser /></div>
  </div>;
  if (!lpProjectId) {
    return <BuiltInHardwareBrowser />;
  }

  return (
    <div className="h-full flex flex-col text-xs">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <WrenchScrewdriverIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
        <span className="font-semibold">Hardware</span><button type="button" className="ws-button" onClick={()=>setShowLibrary(true)}>Manufacturer library</button>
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
                      {h.sizes?.map(size => <div key={size.id} className="mt-1 flex items-center justify-between gap-2">
                        <div>{size.label} · {size.sku ?? 'Inventory SKU missing'}<ManufacturerFitting sku={size.sku} brand={h.vendor} /></div>
                        <button type="button" className="ws-button" disabled={!moduleId || !size.sku}
                          aria-label={'Attach ' + (size.sku ?? size.label)} onClick={() => attach(h,size)}>Attach</button>
                      </div>)}
                      {h.specFiles?.map(sheet => <HardwareSheetButton key={sheet.url} sheet={sheet} />)}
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

/** Seed hardware library when design is not linked to LamnaPlus (rev 12 P1). */
function BuiltInHardwareBrowser() {
  const [filter, setFilter] = useState('');
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const updateModule = useDesignStore((s) => s.updateModule);
  const rooms = useDesignStore((s) => s.state.rooms);

  const cutlistHardwareRows = useMemo(() => buildHardwareSchedule(rooms).length, [rooms]);

  const items = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return BUILTIN_SUPPLY_CATALOG.filter((i) => i.domain === 'hardware').filter(
      (i) =>
        !f ||
        i.name.toLowerCase().includes(f) ||
        (i.category ?? '').toLowerCase().includes(f) ||
        (i.skuCode ?? '').toLowerCase().includes(f)
    );
  }, [filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof items>();
    for (const item of items) {
      const key = item.category ?? 'General';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  const attachSku = (skuId: string, name: string, hardwareSku?: string) => {
    if (!selectedRoomId || !selectedModuleId) {
      toast.error('Select a module on the plan first');
      return;
    }
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === selectedRoomId);
    const mod = room?.modules.find((m) => m.id === selectedModuleId);
    if (!mod) return;
    const refs = mod.catalogAccessoryRefs ?? [];
    if (refs.some((r) => r.catalogItemId === skuId || (hardwareSku && r.hardwareSku === hardwareSku))) {
      toast.message('SKU already attached');
      return;
    }
    if (refs.length >= 50) { toast.error('At most 50 linked items per cabinet.'); return; }
    updateModule(selectedRoomId, selectedModuleId, {
      catalogAccessoryRefs: [...refs, { catalogItemId: skuId, hardwareSku, qty: runnerArticle({catalogItemId:skuId}) ? Math.max(1,mod.drawers) : 1,
        role: isBuiltInHinge(skuId) ? 'hinge' : runnerArticle({catalogItemId: skuId}) ? 'runner' : undefined }],
    });
    toast.success(`Attached ${name}`);
  };

  return (
    <div className="h-full flex flex-col text-xs" data-testid="hardware-unlinked-library">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <WrenchScrewdriverIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
        <span className="font-semibold">Hardware library</span>
        <span className="text-[10px] text-[color:var(--muted-foreground)] ml-auto">{items.length} seeds</span>
      </div>
      <p className="px-3 py-1.5 text-[10px] text-[color:var(--muted-foreground)] flex items-start gap-1.5">
        <LinkIcon className="size-3.5 shrink-0 mt-0.5" />
        Link LamnaPlus for live stock · attach seeds to selected module · cutlist has {cutlistHardwareRows} hardware
        row(s) from model
      </p>
      <div className="border-b border-[color:var(--border)] px-2 py-1.5">
        <input
          type="text"
          placeholder="Search SKU / hinge / runner…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="ws-input h-7 text-xs w-full"
          data-testid="hardware-seed-search"
        />
      </div>
      <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]/30">
        {grouped.map(([category, catItems]) => (
          <li key={category}>
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)] bg-[color:var(--muted)]/40">
              {category} · {catItems.length}
            </div>
            <ul>
              {catItems.map((h) => (
                <li key={h.id} className="px-3 py-1.5 flex items-center gap-2 border-b border-[color:var(--border)]/20">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{h.name}</div>
                    <div className="text-[10px] text-[color:var(--muted-foreground)]">{h.skuCode ?? h.category}</div>
                    <ManufacturerFitting catalogItemId={h.id} />
                  </div>
                  <button
                    type="button"
                    onClick={() => attachSku(h.id!, h.name, h.skuCode)}
                    className="shrink-0 rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
                    data-testid="hardware-attach-sku"
                  >
                    Attach
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
