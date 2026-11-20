import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  useAdminCatalogItems,
  useAdminOrgSettings,
  useAdminSalesChannels,
  useAdminVendorRegistryPull,
  useAdminVendorRegistryStatus,
  useAdminVendorRegistrySyncCache,
  useAdminWebhookDeliveries,
  useAdminWebhooks,
  useCreateAdminSalesChannel,
  useCreateWebhook,
  useDeleteAdminSalesChannel,
  useDeleteWebhook,
  usePatchAdminOrgSettings,
  usePatchAdminSalesChannel,
  usePatchCatalogItem,
  usePatchWebhook,
  useRetryWebhookDelivery,
} from '../../hooks/useAdmin';
import { useMaterials, usePatchMaterial } from '../../hooks/useMaterials';
import {
  useCreateDesignTemplate,
  useDeleteDesignTemplate,
  useDesignTemplates,
  usePatchDesignTemplate,
} from '../../hooks/useDesignTemplates';
import { useDesignsList } from '../../hooks/useDesigns';
import { designApi } from '../../lib/api';
import type { Material } from '@lamna/types';

export type AdminPlatformTab = 'templates' | 'catalog' | 'webhooks' | 'ies';

export function PlatformExtras({ tab }: { tab: AdminPlatformTab }) {
  if (tab === 'templates') return <TemplatesManager />;
  if (tab === 'catalog') return <CatalogMatrixManager />;
  if (tab === 'ies') return <IesProfilesManager />;
  return <WebhooksManager />;
}

interface IesProfileRow {
  key: string;
  label: string;
  beamDeg: number;
  filename: string | null;
  installed: boolean;
  size: number | null;
  updatedAt: string | null;
}

function IesProfilesManager() {
  const [items, setItems] = useState<IesProfileRow[]>([]);
  const [dir, setDir] = useState<string>('');
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = async () => {
    try {
      const res = await designApi.get<{ items: IesProfileRow[]; dir: string }>('/ies-profiles');
      setItems(res.data.items);
      setDir(res.data.dir);
    } catch {
      toast.error('Failed to load IES profiles');
    }
  };
  useEffect(() => {
    void refresh();
  }, []);

  const upload = async (key: string, file: File) => {
    setBusy(key);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await designApi.put(`/ies-profiles/${encodeURIComponent(key)}`, fd);
      toast.success(`Installed ${file.name}`);
      await refresh();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Upload failed';
      toast.error(msg);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (key: string) => {
    if (!confirm(`Remove IES profile "${key}"?`)) return;
    setBusy(key);
    try {
      await designApi.delete(`/ies-profiles/${encodeURIComponent(key)}`);
      toast.success('Removed');
      await refresh();
    } catch {
      toast.error('Remove failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-4">
      <header>
        <h2 className="font-medium">IES luminaire profiles</h2>
        <p className="text-xs text-slate-500">
          Upload <code>.ies</code> photometric files used by the headless renderer.
          Stored at <code className="font-mono">{dir || '…'}</code>. The render worker re-reads
          this directory on every job — no restart needed.
        </p>
      </header>
      <table className="w-full text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="text-left py-1">Preset</th>
            <th className="text-left py-1">Beam</th>
            <th className="text-left py-1">File</th>
            <th className="text-right py-1">Size</th>
            <th className="text-right py-1">Updated</th>
            <th className="text-right py-1">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr>
              <td colSpan={6} className="text-slate-400 py-3 text-center">
                Loading…
              </td>
            </tr>
          )}
          {items.map((p) => (
            <tr key={p.key} className="border-t border-slate-100">
              <td className="py-1.5">
                <div className="font-medium">{p.label}</div>
                <div className="font-mono text-[10px] text-slate-500">{p.key}</div>
              </td>
              <td className="py-1.5">{p.beamDeg}°</td>
              <td className="py-1.5 font-mono text-slate-500">{p.filename ?? '— omni —'}</td>
              <td className="py-1.5 text-right">{p.size ? `${(p.size / 1024).toFixed(1)} KB` : '—'}</td>
              <td className="py-1.5 text-right text-slate-500">
                {p.updatedAt ? new Date(p.updatedAt).toLocaleString() : '—'}
              </td>
              <td className="py-1.5 text-right">
                {p.filename ? (
                  <div className="inline-flex items-center gap-2 justify-end">
                    <label
                      className={`text-[11px] px-2 py-0.5 rounded border border-slate-200 cursor-pointer hover:bg-slate-50 ${
                        busy === p.key ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      {p.installed ? 'Replace' : 'Upload'}
                      <input
                        type="file"
                        accept=".ies,text/plain"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.currentTarget.files?.[0];
                          if (f) void upload(p.key, f);
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                    {p.installed && (
                      <button
                        type="button"
                        disabled={busy === p.key}
                        onClick={() => void remove(p.key)}
                        className="text-[11px] px-2 py-0.5 rounded border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">no file</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function TemplatesManager() {
  const q = useDesignTemplates();
  const patch = usePatchDesignTemplate();
  const del = useDeleteDesignTemplate();
  const create = useCreateDesignTemplate();
  const designs = useDesignsList();
  const [sourceId, setSourceId] = useState('');
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<Record<string, { name: string; description: string }>>({});

  const designOptions = useMemo(
    () => (designs.data?.items ?? []).map((d) => ({ id: d.id, name: d.name })),
    [designs.data?.items]
  );

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-lg border border-slate-200 p-4">
        <h2 className="font-medium mb-3">Create template from design</h2>
        <div className="flex flex-wrap gap-2 items-end">
          <label className="text-xs text-slate-500 flex flex-col gap-1">
            Source design
            <select
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="text-sm border border-slate-200 rounded px-2 py-1 min-w-[200px]"
            >
              <option value="">Select…</option>
              {designOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500 flex flex-col gap-1">
            Template name
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="text-sm border border-slate-200 rounded px-2 py-1 w-56"
            />
          </label>
          <button
            type="button"
            disabled={!sourceId || !newName.trim() || create.isPending}
            onClick={() =>
              create.mutate(
                { sourceDesignId: sourceId, name: newName.trim() },
                {
                  onSuccess: () => {
                    toast.success('Template created');
                    setNewName('');
                    setSourceId('');
                  },
                  onError: () => toast.error('Create failed'),
                }
              )
            }
            className="text-sm px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {create.isPending ? 'Creating…' : 'Create'}
          </button>
        </div>
      </section>

      <section className="bg-white rounded-lg border border-slate-200 p-4">
        <h2 className="font-medium mb-3">Templates</h2>
        {q.isLoading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : (q.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-400">No templates yet.</p>
        ) : (
          <div className="overflow-auto max-h-[480px] space-y-3">
            {(q.data ?? []).map((t) => {
              const edit = editing[t.id] ?? { name: t.name, description: t.description ?? '' };
              return (
                <div key={t.id} className="border border-slate-100 rounded-md p-3 space-y-2">
                  <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs font-mono text-slate-400">{t.id.slice(0, 10)}…</span>
                    <input
                      value={edit.name}
                      onChange={(e) =>
                        setEditing((s) => ({
                          ...s,
                          [t.id]: { ...edit, name: e.target.value },
                        }))
                      }
                      className="text-sm border border-slate-200 rounded px-2 py-1 flex-1 min-w-[160px]"
                    />
                    <button
                      type="button"
                      className="text-xs px-2 py-1 rounded border border-slate-200 hover:bg-slate-50"
                      onClick={() =>
                        patch.mutate(
                          {
                            id: t.id,
                            name: edit.name.trim(),
                            description: edit.description.trim() || null,
                          },
                          {
                            onSuccess: () => toast.success('Saved'),
                            onError: () => toast.error('Save failed'),
                          }
                        )
                      }
                      disabled={patch.isPending}
                    >
                      Save metadata
                    </button>
                    <button
                      type="button"
                      className="text-xs px-2 py-1 rounded border border-red-200 text-red-700 hover:bg-red-50"
                      onClick={() =>
                        del.mutate(t.id, {
                          onSuccess: () => toast.success('Template removed'),
                          onError: () => toast.error('Delete failed (admin only)'),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                  <textarea
                    value={edit.description}
                    onChange={(e) =>
                      setEditing((s) => ({
                        ...s,
                        [t.id]: { ...edit, description: e.target.value },
                      }))
                    }
                    rows={2}
                    className="w-full text-xs border border-slate-200 rounded px-2 py-1"
                    placeholder="Description"
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function VendorRegistryAdminSection() {
  const status = useAdminVendorRegistryStatus();
  const syncCache = useAdminVendorRegistrySyncCache();
  const pull = useAdminVendorRegistryPull();

  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Vendor registry (signed packs)</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Fetches Ed25519-signed manifests into the server cache, then you can <strong>Pull update</strong> to pin a
            version for this org (hardware catalog). Configure <code className="font-mono">VENDOR_REGISTRY_URL</code>{' '}
            and keys on the API host — see <code className="font-mono">docs/vendor-registry.md</code>.
          </p>
        </div>
        <button
          type="button"
          disabled={syncCache.isPending}
          onClick={() =>
            syncCache.mutate(undefined, {
              onSuccess: (d) => {
                const ok = d.results.filter((r) => r.status === 'ok').length;
                const err = d.results.filter((r) => r.status === 'error').length;
                toast.success(`Registry sync: ${ok} ok, ${err} errors, ${d.results.filter((r) => r.status === 'skipped').length} skipped`);
              },
              onError: () => toast.error('Sync failed'),
            })
          }
          className="text-sm px-3 py-1.5 rounded bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 shrink-0"
        >
          {syncCache.isPending ? 'Syncing…' : 'Fetch registry (cache)'}
        </button>
      </div>
      {status.isLoading ? (
        <p className="text-sm text-slate-400">Loading registry status…</p>
      ) : status.isError ? (
        <p className="text-sm text-red-600">Could not load registry status.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left py-2 pr-2">Pack</th>
                <th className="text-left py-2 pr-2">Bundled</th>
                <th className="text-left py-2 pr-2">Remote cache</th>
                <th className="text-left py-2 pr-2">Org applied</th>
                <th className="text-right py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(status.data?.packs ?? []).map((p) => (
                <tr key={p.packFile} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-2">
                    <div className="font-medium text-slate-800">{p.vendor || '—'}</div>
                    <div className="font-mono text-[10px] text-slate-500">{p.packFile}</div>
                  </td>
                  <td className="py-2 pr-2 text-slate-600">{p.bundledUpdated ?? '—'}</td>
                  <td className="py-2 pr-2">
                    {p.registry ? (
                      <div>
                        <div className="font-mono">{p.registry.version}</div>
                        <div className="text-[10px] text-slate-400">{new Date(p.registry.checkedAt).toLocaleString()}</div>
                        {p.registry.lastError && (
                          <div className="text-[10px] text-amber-700 mt-0.5">{p.registry.lastError}</div>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-2 pr-2">{p.orgActive ? <span className="font-mono">{p.orgActive.version}</span> : <span className="text-slate-400">disk</span>}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      disabled={pull.isPending || !p.registry || p.registry.version === '-'}
                      onClick={() =>
                        pull.mutate(p.packFile, {
                          onSuccess: () => toast.success(`Applied ${p.packFile}`),
                          onError: (e: unknown) => {
                            const msg = e && typeof e === 'object' && 'message' in e ? String((e as Error).message) : 'Pull failed';
                            toast.error(msg);
                          },
                        })
                      }
                      className="text-xs px-2 py-1 rounded border border-slate-300 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Pull update
                    </button>
                    {p.updateAvailable && (
                      <span className="ml-2 text-[10px] font-medium text-amber-700">Update available</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function SalesChannelsOrgAdminSection() {
  const list = useAdminSalesChannels();
  const create = useCreateAdminSalesChannel();
  const patch = usePatchAdminSalesChannel();
  const del = useDeleteAdminSalesChannel();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [regionCode, setRegionCode] = useState('IN');
  const [currencyCode, setCurrencyCode] = useState('INR');

  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
      <h2 className="font-medium">Sales channels (BI-C3)</h2>
      <p className="text-xs text-slate-500">
        Per-org channels for catalog visibility, list-price overrides, and quote PDF footer. Designers pick a channel on
        each design in the Catalog panel.
      </p>
      <div className="flex flex-wrap gap-2 items-end border border-slate-100 rounded p-2 bg-slate-50/80">
        <label className="text-xs text-slate-600 flex flex-col gap-0.5">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="text-sm border border-slate-200 rounded px-2 py-1 w-40"
            placeholder="Retail India"
          />
        </label>
        <label className="text-xs text-slate-600 flex flex-col gap-0.5">
          Slug
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            className="text-sm border border-slate-200 rounded px-2 py-1 w-32 font-mono"
            placeholder="retail-in"
          />
        </label>
        <label className="text-xs text-slate-600 flex flex-col gap-0.5">
          Region
          <input
            value={regionCode}
            onChange={(e) => setRegionCode(e.target.value.toUpperCase())}
            className="text-sm border border-slate-200 rounded px-2 py-1 w-16"
          />
        </label>
        <label className="text-xs text-slate-600 flex flex-col gap-0.5">
          Currency
          <input
            value={currencyCode}
            onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
            className="text-sm border border-slate-200 rounded px-2 py-1 w-20"
          />
        </label>
        <button
          type="button"
          disabled={create.isPending || !name.trim() || !slug.trim()}
          onClick={() => {
            create.mutate(
              {
                name: name.trim(),
                slug: slug.trim(),
                regionCode: regionCode.trim() || 'IN',
                currencyCode: currencyCode.trim() || 'INR',
              },
              {
                onSuccess: () => {
                  toast.success('Sales channel created');
                  setName('');
                  setSlug('');
                },
                onError: () => toast.error('Create failed'),
              }
            );
          }}
          className="text-sm px-3 py-1.5 rounded bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-40"
        >
          Add
        </button>
      </div>
      {list.isLoading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : (
        <div className="overflow-x-auto border border-slate-100 rounded">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="p-2">Name</th>
                <th className="p-2">Slug</th>
                <th className="p-2">Region</th>
                <th className="p-2">CCY</th>
                <th className="p-2 w-24" />
              </tr>
            </thead>
            <tbody>
              {(list.data ?? []).map((row) => (
                <SalesChannelAdminRow
                  key={row.id}
                  row={row}
                  onPatch={(body) =>
                    patch.mutate(
                      { id: row.id, ...body },
                      { onError: () => toast.error('Update failed') }
                    )
                  }
                  onDelete={() => {
                    if (!confirm(`Delete sales channel “${row.name}”?`)) return;
                    del.mutate(row.id, { onError: () => toast.error('Delete failed') });
                  }}
                  busy={patch.isPending || del.isPending}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function SalesChannelAdminRow({
  row,
  onPatch,
  onDelete,
  busy,
}: {
  row: { id: string; name: string; slug: string; regionCode: string; currencyCode: string };
  onPatch: (body: { name?: string; slug?: string; regionCode?: string; currencyCode?: string }) => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const [name, setName] = useState(row.name);
  const [slug, setSlug] = useState(row.slug);
  const [regionCode, setRegionCode] = useState(row.regionCode);
  const [currencyCode, setCurrencyCode] = useState(row.currencyCode);
  useEffect(() => {
    setName(row.name);
    setSlug(row.slug);
    setRegionCode(row.regionCode);
    setCurrencyCode(row.currencyCode);
  }, [row.name, row.slug, row.regionCode, row.currencyCode]);

  const dirty =
    name !== row.name || slug !== row.slug || regionCode !== row.regionCode || currencyCode !== row.currencyCode;

  return (
    <tr className="border-t border-slate-100">
      <td className="p-1">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full text-xs border border-slate-200 rounded px-1 py-0.5"
        />
      </td>
      <td className="p-1">
        <input
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          className="w-full text-xs border border-slate-200 rounded px-1 py-0.5 font-mono"
        />
      </td>
      <td className="p-1">
        <input
          value={regionCode}
          onChange={(e) => setRegionCode(e.target.value.toUpperCase())}
          className="w-full text-xs border border-slate-200 rounded px-1 py-0.5"
        />
      </td>
      <td className="p-1">
        <input
          value={currencyCode}
          onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
          className="w-full text-xs border border-slate-200 rounded px-1 py-0.5"
        />
      </td>
      <td className="p-1 flex gap-1 justify-end">
        <button
          type="button"
          disabled={busy || !dirty}
          onClick={() =>
            onPatch({
              ...(name !== row.name ? { name: name.trim() } : {}),
              ...(slug !== row.slug ? { slug: slug.trim() } : {}),
              ...(regionCode !== row.regionCode ? { regionCode: regionCode.trim() } : {}),
              ...(currencyCode !== row.currencyCode ? { currencyCode: currencyCode.trim() } : {}),
            })
          }
          className="text-[10px] px-1.5 py-0.5 rounded border border-slate-300 hover:bg-slate-50 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          className="text-[10px] px-1.5 py-0.5 rounded border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40"
        >
          Del
        </button>
      </td>
    </tr>
  );
}

function CatalogMatrixManager() {
  const org = useAdminOrgSettings();
  const patchOrg = usePatchAdminOrgSettings();
  const items = useAdminCatalogItems();
  const patchItem = usePatchCatalogItem();
  const [chOpt, setChOpt] = useState('');
  const [rgOpt, setRgOpt] = useState('');
  const [defCh, setDefCh] = useState('');
  const [defRg, setDefRg] = useState('');
  const [pinsJson, setPinsJson] = useState('[]');
  const seeded = useRef(false);

  const applyOrgPresets = () => {
    const catalogChannelOptions = chOpt
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const catalogRegionOptions = rgOpt
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    patchOrg.mutate(
      { catalogChannelOptions, catalogRegionOptions },
      {
        onSuccess: () => toast.success('Org catalog presets saved'),
        onError: () => toast.error('Save failed'),
      }
    );
  };

  useEffect(() => {
    if (!org.data || seeded.current) return;
    seeded.current = true;
    const o = org.data;
    if (o.catalogChannelOptions?.length) setChOpt(o.catalogChannelOptions.join(', '));
    if (o.catalogRegionOptions?.length) setRgOpt(o.catalogRegionOptions.join(', '));
    setDefCh(o.defaultCatalogChannel ?? '');
    setDefRg(o.defaultCatalogRegion ?? '');
    setPinsJson(JSON.stringify(o.pinnedVendorHardware ?? [], null, 2));
  }, [org.data]);

  return (
    <div className="space-y-6">
      <SalesChannelsOrgAdminSection />

      <CoreMaterialsBoardSizes />

      <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
        <h2 className="font-medium">Default catalog scope (org)</h2>
        <p className="text-xs text-slate-500">
          Used when designers do not set channel/region in the Catalog panel. Drives{' '}
          <code className="font-mono">GET /catalog</code> server-side filtering.
        </p>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-xs text-slate-600 flex flex-col gap-1">
            defaultCatalogChannel
            <input
              value={defCh}
              onChange={(e) => setDefCh(e.target.value)}
              className="text-sm border border-slate-200 rounded px-2 py-1 w-40"
              placeholder="retail"
            />
          </label>
          <label className="text-xs text-slate-600 flex flex-col gap-1">
            defaultCatalogRegion
            <input
              value={defRg}
              onChange={(e) => setDefRg(e.target.value)}
              className="text-sm border border-slate-200 rounded px-2 py-1 w-32"
              placeholder="IN"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              patchOrg.mutate(
                {
                  defaultCatalogChannel: defCh.trim() || null,
                  defaultCatalogRegion: defRg.trim() || null,
                },
                {
                  onSuccess: () => toast.success('Default catalog scope saved'),
                  onError: () => toast.error('Save failed'),
                }
              )
            }
            disabled={patchOrg.isPending}
            className="text-sm px-3 py-1.5 rounded bg-slate-800 text-white hover:bg-slate-700"
          >
            Save defaults
          </button>
        </div>
      </section>

      <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-2">
        <h2 className="font-medium">Vendor hardware pins</h2>
        <p className="text-xs text-slate-500">
          JSON array: <code className="font-mono">[&#123;&quot;vendor&quot;:&quot;hettich&quot;,&quot;file&quot;:&quot;drawer-runners.json&quot;&#125;]</code>
        </p>
        <textarea
          value={pinsJson}
          onChange={(e) => setPinsJson(e.target.value)}
          rows={6}
          className="w-full font-mono text-[11px] border border-slate-200 rounded p-2"
        />
        <button
          type="button"
          onClick={() => {
            try {
              const parsed = JSON.parse(pinsJson) as unknown;
              if (!Array.isArray(parsed)) throw new Error('Expected JSON array');
              patchOrg.mutate(
                { pinnedVendorHardware: parsed as { vendor: string; file: string; updated?: string }[] },
                {
                  onSuccess: () => toast.success('Vendor pins saved'),
                  onError: () => toast.error('Save failed'),
                }
              );
            } catch {
              toast.error('Invalid JSON');
            }
          }}
          disabled={patchOrg.isPending}
          className="text-sm px-3 py-1.5 rounded bg-slate-800 text-white hover:bg-slate-700"
        >
          Save pins
        </button>
      </section>

      <VendorRegistryAdminSection />

      <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
        <h2 className="font-medium">Org catalog presets</h2>
        <p className="text-xs text-slate-500">
          Comma-separated lists used as quick picks when editing per-item channel/region pricing below.
        </p>
        <div className="flex flex-wrap gap-3">
          <label className="text-xs text-slate-600 flex flex-col gap-1 flex-1 min-w-[200px]">
            Channel keys
            <input
              value={chOpt}
              onChange={(e) => setChOpt(e.target.value)}
              className="text-sm border border-slate-200 rounded px-2 py-1"
              placeholder="retail, b2b, dealer"
            />
          </label>
          <label className="text-xs text-slate-600 flex flex-col gap-1 flex-1 min-w-[200px]">
            Region keys
            <input
              value={rgOpt}
              onChange={(e) => setRgOpt(e.target.value)}
              className="text-sm border border-slate-200 rounded px-2 py-1"
              placeholder="EU, IN, US"
            />
          </label>
          <button
            type="button"
            onClick={applyOrgPresets}
            disabled={patchOrg.isPending}
            className="self-end text-sm px-3 py-1.5 rounded bg-slate-800 text-white hover:bg-slate-700"
          >
            Save presets
          </button>
        </div>
      </section>

      <section className="bg-white rounded-lg border border-slate-200 p-4">
        <h2 className="font-medium mb-2">Catalog items & price matrix</h2>
        <p className="text-xs text-slate-500 mb-3">
          Each row: JSON array of <code className="font-mono">channelPriceMatrix</code> —{' '}
          <code className="font-mono">[&#123;&quot;channel&quot;:&quot;b2b&quot;,&quot;region&quot;:&quot;EU&quot;,&quot;price&quot;:1299&#125;]</code>.
          Empty region matches any region for that channel.
        </p>
        {items.isLoading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : (
          <div className="space-y-4 max-h-[560px] overflow-auto">
            {(items.data ?? []).map((it) => (
              <div
                key={`${it.id}-${it.updatedAt}`}
                className="border border-slate-100 rounded-md p-3 space-y-2"
              >
                <div className="flex flex-wrap gap-2 items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">{it.name}</p>
                    <p className="text-[11px] font-mono text-slate-400">{it.type}</p>
                  </div>
                  <label className="text-xs text-slate-500 flex items-center gap-2">
                    listPrice
                    <input
                      type="number"
                      defaultValue={it.listPrice ?? ''}
                      id={`lp-${it.id}`}
                      className="w-24 text-sm border border-slate-200 rounded px-2 py-1"
                    />
                  </label>
                </div>
                <textarea
                  id={`mx-${it.id}`}
                  className="w-full text-xs font-mono border border-slate-200 rounded px-2 py-1 min-h-[72px]"
                  defaultValue={JSON.stringify(it.channelPriceMatrix ?? [], null, 2)}
                />
                <button
                  type="button"
                  className="text-xs px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                  onClick={() => {
                    const lpInput = document.getElementById(`lp-${it.id}`) as HTMLInputElement | null;
                    const mxInput = document.getElementById(`mx-${it.id}`) as HTMLTextAreaElement | null;
                    const lpRaw = lpInput?.value;
                    const lp =
                      lpRaw === undefined || lpRaw === ''
                        ? undefined
                        : Number.isFinite(Number(lpRaw))
                          ? Number(lpRaw)
                          : null;
                    let matrix: Array<{ channel: string; region: string; price: number }> | null;
                    try {
                      const parsed = JSON.parse(mxInput?.value ?? '[]') as unknown;
                      if (!Array.isArray(parsed)) throw new Error('expected array');
                      matrix = parsed.map((row: unknown) => {
                        if (!row || typeof row !== 'object') throw new Error('bad row');
                        const o = row as Record<string, unknown>;
                        if (typeof o.channel !== 'string' || typeof o.price !== 'number')
                          throw new Error('bad row shape');
                        return {
                          channel: o.channel,
                          region: typeof o.region === 'string' ? o.region : '',
                          price: o.price,
                        };
                      });
                    } catch {
                      toast.error('Invalid JSON matrix');
                      return;
                    }
                    patchItem.mutate(
                      { id: it.id, listPrice: lp, channelPriceMatrix: matrix },
                      {
                        onSuccess: () => toast.success(`Saved ${it.name}`),
                        onError: () => toast.error('Save failed'),
                      }
                    );
                  }}
                >
                  Save item
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function WebhooksManager() {
  const hooks = useAdminWebhooks();
  const deliveries = useAdminWebhookDeliveries();
  const create = useCreateWebhook();
  const patch = usePatchWebhook();
  const del = useDeleteWebhook();
  const retry = useRetryWebhookDelivery();
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState('design.updated,quote.saved,work_order.updated');

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
        <h2 className="font-medium">New webhook (HTTPS only)</h2>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com/hooks/lamna"
          className="w-full text-sm border border-slate-200 rounded px-2 py-1"
        />
        <input
          value={events}
          onChange={(e) => setEvents(e.target.value)}
          className="w-full text-xs font-mono border border-slate-200 rounded px-2 py-1"
        />
        <button
          type="button"
          disabled={create.isPending || !url.startsWith('https://')}
          onClick={() =>
            create.mutate(
              {
                url,
                events: events.split(',').map((s) => s.trim()).filter(Boolean),
              },
              {
                onSuccess: (data) => {
                  toast.success(`Created — secret (store once): ${data.secret}`);
                  setUrl('');
                },
                onError: () => toast.error('Create failed'),
              }
            )
          }
          className="text-sm px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Create subscription
        </button>
      </section>

      <section className="bg-white rounded-lg border border-slate-200 p-4">
        <h2 className="font-medium mb-2">Subscriptions</h2>
        {hooks.isLoading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {(hooks.data ?? []).map((h) => (
              <li key={h.id} className="py-2 flex flex-wrap gap-2 items-center justify-between">
                <span className="font-mono text-xs break-all">{h.url}</span>
                <span className="text-xs text-slate-500">{h.events.join(', ')}</span>
                <button
                  type="button"
                  className="text-xs px-2 py-0.5 rounded border"
                  onClick={() =>
                    patch.mutate(
                      { id: h.id, enabled: !h.enabled },
                      { onSuccess: () => toast.success('Updated') }
                    )
                  }
                >
                  {h.enabled ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  className="text-xs text-red-600"
                  onClick={() => del.mutate(h.id, { onSuccess: () => toast.success('Deleted') })}
                >
                  Delete
                </button>
                <button
                  type="button"
                  className="text-xs text-blue-700"
                  onClick={() =>
                    designApi
                      .post(`/admin/webhooks/${h.id}/test`)
                      .then(() => toast.success('Ping scheduled'))
                      .catch(() => toast.error('Ping failed'))
                  }
                >
                  Test ping
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bg-white rounded-lg border border-slate-200 p-4">
        <h2 className="font-medium mb-2">Delivery log & DLQ</h2>
        {deliveries.isLoading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : (
          <div className="overflow-auto max-h-96">
            <table className="w-full text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="text-left py-1">When</th>
                  <th className="text-left py-1">Event</th>
                  <th className="text-left py-1">Status</th>
                  <th className="text-right py-1">Try</th>
                  <th className="text-left py-1">Error</th>
                  <th className="text-right py-1"> </th>
                </tr>
              </thead>
              <tbody>
                {(deliveries.data ?? []).map((d) => (
                  <tr key={d.id} className="border-t border-slate-100">
                    <td className="py-1 font-mono text-slate-500">
                      {new Date(d.createdAt).toLocaleString()}
                    </td>
                    <td className="py-1">{d.event}</td>
                    <td className="py-1">{d.status}</td>
                    <td className="py-1 text-right">
                      {d.attempts}/{d.maxAttempts}
                    </td>
                    <td className="py-1 text-red-600 max-w-[200px] truncate" title={d.lastError ?? ''}>
                      {d.lastError ?? '—'}
                    </td>
                    <td className="py-1 text-right">
                      {d.status === 'dead' && (
                        <button
                          type="button"
                          className="text-[11px] px-2 py-0.5 rounded bg-amber-600 text-white"
                          onClick={() =>
                            retry.mutate(d.id, {
                              onSuccess: () => toast.success('Re-queued'),
                              onError: () => toast.error('Retry failed'),
                            })
                          }
                        >
                          Replay
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function CoreMaterialsBoardSizes() {
  const mats = useMaterials();
  const patch = usePatchMaterial();
  const items = (mats.data ?? []).filter((m) => !m.id.startsWith('m-default-'));
  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3" data-testid="admin-material-board-sizes">
      <h2 className="font-medium">Core material board sizes</h2>
      <p className="text-xs text-slate-500">
        L×W mm per org material. Nesting sends Plus <code className="font-mono">boards[]</code> (no{' '}
        <code className="font-mono">sheets[]</code>). Qty is an inventory hint — the optimizer still fills as many
        sheets as needed of the largest size.
      </p>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">No org materials yet. Create one in the workspace Materials panel.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((m) => (
            <li key={m.id} className="rounded border border-slate-100 p-2 space-y-1">
              <div className="text-sm font-medium">{m.name}</div>
              <textarea
                data-testid={`material-board-sizes-${m.id}`}
                defaultValue={JSON.stringify(m.boardSizes ?? [{ length: 2440, width: 1220, qty: 1 }], null, 2)}
                rows={4}
                className="w-full font-mono text-[11px] border border-slate-200 rounded p-2"
                onBlur={(e) => {
                  try {
                    const parsed = JSON.parse(e.target.value) as unknown;
                    if (!Array.isArray(parsed)) throw new Error('array');
                    patch.mutate(
                      { id: m.id, boardSizes: parsed as Material['boardSizes'] },
                      {
                        onSuccess: () => toast.success(`Saved sizes for ${m.name}`),
                        onError: () => toast.error('Save failed'),
                      }
                    );
                  } catch {
                    toast.error('boardSizes must be JSON array of {length,width,qty?}');
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Standalone admin route — sales channels only (BI-A1 shell). */
export function SalesChannelsAdminPanel() {
  return <SalesChannelsOrgAdminSection />;
}
