import { useEffect, useMemo, useState } from 'react';
import { PlusIcon, TrashIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline';
import { ModuleTypeSchema, type ModuleType } from '@lamna/types';
import { toast } from 'sonner';
import { useDesignStore } from '../../../stores/design.store';
import {
  useClearConstructionMethodTypeDefault,
  useConstructionMethodTypeDefaults,
  useConstructionMethods,
  useCreateConstructionMethod,
  useDeleteConstructionMethod,
  useSetConstructionMethodTypeDefault,
  useUpdateConstructionMethod,
} from '../../../hooks/useConstructionMethods';

const MODULE_TYPES = ModuleTypeSchema.options;

/**
 * Org construction-method library + assignment (job / room / cabinet-type).
 * Rows resolve in production cutlist via `buildProductionRowsFromState`.
 */
export function MethodsPanel() {
  const methodsQ = useConstructionMethods();
  const typeDefaultsQ = useConstructionMethodTypeDefaults();
  const createM = useCreateConstructionMethod();
  const updateM = useUpdateConstructionMethod();
  const deleteM = useDeleteConstructionMethod();
  const setTypeDefault = useSetConstructionMethodTypeDefault();
  const clearTypeDefault = useClearConstructionMethodTypeDefault();

  const jobMethodId = useDesignStore((s) => s.state.constructionMethodId);
  const setJobMethod = useDesignStore((s) => s.setJobConstructionMethod);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const rooms = useDesignStore((s) => s.state.rooms);
  const setRoomMethod = useDesignStore((s) => s.setRoomConstructionMethod);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = methodsQ.data?.find((m) => m.id === selectedId) ?? null;

  const typeDefaultByModule = useMemo(() => {
    const map = new Map<ModuleType, string>();
    for (const row of typeDefaultsQ.data ?? []) map.set(row.moduleType, row.constructionMethodId);
    return map;
  }, [typeDefaultsQ.data]);

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId);

  const onAdd = async () => {
    try {
      const created = await createM.mutateAsync({
        name: `Method ${(methodsQ.data?.length ?? 0) + 1}`,
        carcassMaterial: 'BWR Ply',
        backMaterial: '6mm MDF',
        edgebandSpec: {},
        hardware: [],
      });
      setSelectedId(created.id);
      toast.success('Method created');
    } catch {
      toast.error('Could not create method');
    }
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <WrenchScrewdriverIcon className="size-3.5" />
        <span className="font-semibold">Construction methods</span>
        <span className="text-[10px] text-[color:var(--muted-foreground)]">
          {methodsQ.data?.length ?? 0} method{(methodsQ.data?.length ?? 0) === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={() => void onAdd()}
          disabled={createM.isPending}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)] disabled:opacity-50"
        >
          <PlusIcon className="size-3" />
          Method
        </button>
      </div>

      <div className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        <section className="px-3 py-2 space-y-1.5">
          <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
            Job override
          </div>
          <select
            className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
            value={jobMethodId ?? ''}
            onChange={(e) => setJobMethod(e.target.value || undefined)}
          >
            <option value="">— inherit room / type / org —</option>
            {(methodsQ.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </section>

        {selectedRoom && (
          <section className="px-3 py-2 space-y-1.5">
            <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
              Room override · {selectedRoom.name}
            </div>
            <select
              className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
              value={selectedRoom.constructionMethodId ?? ''}
              onChange={(e) => setRoomMethod(selectedRoom.id, e.target.value || undefined)}
            >
              <option value="">— inherit job / type / org —</option>
              {(methodsQ.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </section>
        )}

        <section className="px-3 py-2 space-y-1.5">
          <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
            Cabinet-type defaults
          </div>
          {MODULE_TYPES.map((moduleType) => (
            <label key={moduleType} className="flex items-center gap-2 text-[11px]">
              <span className="w-16 shrink-0 capitalize text-[color:var(--muted-foreground)]">{moduleType}</span>
              <select
                className="flex-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-0.5"
                value={typeDefaultByModule.get(moduleType) ?? ''}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) {
                    void clearTypeDefault.mutateAsync(moduleType).catch(() => toast.error('Clear failed'));
                  } else {
                    void setTypeDefault
                      .mutateAsync({ moduleType, constructionMethodId: id })
                      .catch(() => toast.error('Save failed'));
                  }
                }}
              >
                <option value="">— none —</option>
                {(methodsQ.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </section>

        <section className="px-3 py-2">
          <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)] mb-1.5">
            Library
          </div>
          {(methodsQ.data ?? []).length === 0 && (
            <p className="text-[11px] text-[color:var(--muted-foreground)]">
              No methods yet. Seeded org defaults reproduce legacy cutlist output when none are assigned.
            </p>
          )}
          <ul className="space-y-1">
            {(methodsQ.data ?? []).map((m) => {
              const open = selectedId === m.id;
              return (
                <li
                  key={m.id}
                  className={`rounded border ${open ? 'border-[color:var(--primary)]/40 bg-[color:var(--muted)]/30' : 'border-[color:var(--border)]'}`}
                >
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-left flex items-center gap-2"
                    onClick={() => setSelectedId(open ? null : m.id)}
                  >
                    <span className="font-medium truncate">{m.name}</span>
                    {m.isOrgDefault && (
                      <span className="text-[9px] rounded bg-emerald-500/15 px-1 py-0.5 text-emerald-800 dark:text-emerald-200">
                        org default
                      </span>
                    )}
                  </button>
                  {open && (
                    <div className="px-2 pb-2 space-y-1.5 border-t border-[color:var(--border)] pt-1.5">
                      <Field
                        label="Name"
                        value={m.name}
                        onCommit={(name) =>
                          void updateM.mutateAsync({ id: m.id, patch: { name } }).catch(() => toast.error('Save failed'))
                        }
                      />
                      <Field
                        label="Carcass material"
                        value={m.carcassMaterial}
                        onCommit={(carcassMaterial) =>
                          void updateM
                            .mutateAsync({ id: m.id, patch: { carcassMaterial } })
                            .catch(() => toast.error('Save failed'))
                        }
                      />
                      <Field
                        label="Back material"
                        value={m.backMaterial}
                        onCommit={(backMaterial) =>
                          void updateM
                            .mutateAsync({ id: m.id, patch: { backMaterial } })
                            .catch(() => toast.error('Save failed'))
                        }
                      />
                      <label className="flex items-center gap-2 text-[10px]">
                        <input
                          type="checkbox"
                          checked={m.isOrgDefault}
                          onChange={(e) =>
                            void updateM
                              .mutateAsync({ id: m.id, patch: { isOrgDefault: e.target.checked } })
                              .catch(() => toast.error('Save failed'))
                          }
                        />
                        Org-wide fallback when nothing else matches
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`Delete "${m.name}"?`)) return;
                          void deleteM
                            .mutateAsync(m.id)
                            .then(() => {
                              if (selectedId === m.id) setSelectedId(null);
                              toast.success('Deleted');
                            })
                            .catch(() => toast.error('Delete failed'));
                        }}
                        className="inline-flex items-center gap-1 text-[10px] text-red-600 hover:underline"
                      >
                        <TrashIcon className="size-3" />
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="block text-[10px]">
      <span className="text-[color:var(--muted-foreground)]">{label}</span>
      <input
        className="mt-0.5 w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-0.5 text-[11px]"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft.trim() && draft !== value) onCommit(draft.trim());
        }}
      />
    </label>
  );
}
