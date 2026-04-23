import { useState } from 'react';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import axios from 'axios';
import { designApi } from '../../../lib/api';
import { useCatalogBrands } from '../../../hooks/useCatalog';
import { useMutation, useQueryClient } from '@tanstack/react-query';

export function CatalogBrandsBar() {
  const qc = useQueryClient();
  const brandsQ = useCatalogBrands();
  const [name, setName] = useState('');

  const createBrand = useMutation({
    mutationFn: async (body: { name: string; slug?: string }) => {
      const res = await designApi.post('/catalog/brands', body);
      return res.data as { id: string; slug: string; name: string };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['catalog-brands'] });
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });

  const deleteBrand = useMutation({
    mutationFn: async (id: string) => {
      await designApi.delete(`/catalog/brands/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['catalog-brands'] });
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });

  const onAdd = async () => {
    if (!name.trim()) {
      toast.error('Enter a brand name');
      return;
    }
    try {
      await createBrand.mutateAsync({ name: name.trim() });
      setName('');
      toast.success('Brand added');
    } catch (e) {
      toast.error(axios.isAxiosError(e) ? (e.response?.data as { error?: { message?: string } })?.error?.message ?? 'Failed' : 'Failed');
    }
  };

  return (
    <div className="shrink-0 border-b border-[color:var(--border)] bg-[color:var(--muted)]/15 px-3 py-1.5 space-y-1">
      <div className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Brands (shared)</div>
      <div className="flex flex-wrap items-end gap-1.5">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New brand name"
          className="ws-input h-7 text-[11px] min-w-[140px] flex-1 max-w-xs"
        />
        <button
          type="button"
          onClick={() => void onAdd()}
          disabled={createBrand.isPending}
          className="inline-flex h-7 items-center gap-0.5 rounded border border-[color:var(--border)] px-2 text-[10px] hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          <PlusIcon className="size-3" />
          Add
        </button>
      </div>
      {brandsQ.isLoading ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)]">Loading brands…</p>
      ) : (
        <ul className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
          {(brandsQ.data ?? []).map((b) => (
            <li
              key={b.id}
              className="inline-flex items-center gap-0.5 rounded border border-[color:var(--border)] bg-[color:var(--card)] px-1.5 py-px text-[10px]"
            >
              <span className="truncate max-w-[120px]" title={b.slug}>
                {b.name}
              </span>
              <button
                type="button"
                title="Delete brand (only if no SKU uses it)"
                disabled={deleteBrand.isPending}
                onClick={async () => {
                  if (!window.confirm(`Remove brand “${b.name}”?`)) return;
                  try {
                    await deleteBrand.mutateAsync(b.id);
                    toast.success('Brand removed');
                  } catch {
                    toast.error('Delete failed — brand may still be in use');
                  }
                }}
                className="text-red-600 p-0.5 hover:bg-red-500/10 rounded disabled:opacity-40"
              >
                <TrashIcon className="size-2.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
