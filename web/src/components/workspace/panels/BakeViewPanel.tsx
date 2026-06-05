import { toast } from 'sonner';
import { useBakeStatus, useEnqueueBake, useEnqueueBakeAll } from '../../../hooks/useBakeView';
import { useOptionalDesignId } from '../dock/DesignContext';

/**
 * Quest / WebXR bake-view panel. Lists every room in the design, shows
 * whether a baked .glb is on file (with a timestamp), and lets the designer
 * (re-)queue a bake. The Blender worker watches `RenderJob` rows with
 * `kind = 'bake_view'` and writes the baked URL onto `Space.bakedViewUrl`.
 */
export function BakeViewPanel() {
  const designId = useOptionalDesignId();
  const status = useBakeStatus(designId);
  const enqueue = useEnqueueBake(designId);
  const bakeAll = useEnqueueBakeAll(designId);
  const roomCount = status.data?.rooms.length ?? 0;

  if (!designId) {
    return (
      <div className="p-3 text-xs text-[color:var(--muted-foreground)]">
        Save the design first to enable lighting bakes.
      </div>
    );
  }
  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="font-semibold">Bake views</div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Pre-bakes lighting + AO into a single .glb so standalone Quest
        viewers load in &lt;2 s without runtime shaders. Re-bake after a
        material or lighting change.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={async () => {
            try {
              const d = await bakeAll.mutateAsync();
              toast.success(`Queued ${d.count} room bake${d.count === 1 ? '' : 's'}`);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : 'Batch bake failed');
            }
          }}
          disabled={bakeAll.isPending || roomCount === 0 || status.isLoading}
          className="rounded-md border border-[color:var(--border)] px-2.5 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
          title="POST /designs/:id/bake/all — one job per room (also in Render panel)"
        >
          {bakeAll.isPending ? 'Queueing…' : 'Bake all rooms'}
        </button>
        {roomCount === 0 && !status.isLoading ? (
          <span className="text-[10px] text-[color:var(--muted-foreground)]">Add a room to bake.</span>
        ) : null}
      </div>

      {status.isLoading && <p className="text-[10px] text-[color:var(--muted-foreground)]">Loading…</p>}

      <section className="space-y-1.5">
        {(status.data?.rooms ?? []).map((r) => (
          <div
            key={r.roomId}
            className="rounded-md border border-[color:var(--border)] p-2 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium truncate">{r.name}</div>
              <div className="text-[10px] text-[color:var(--muted-foreground)]">
                {r.bakedViewUrl
                  ? `Baked ${r.bakedViewAt ? new Date(r.bakedViewAt).toLocaleString() : ''}`
                  : 'Not baked yet'}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await enqueue.mutateAsync(r.roomId);
                  toast.success('Bake queued');
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Bake failed');
                }
              }}
              disabled={enqueue.isPending}
              className="rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
            >
              {r.bakedViewUrl ? 'Re-bake' : 'Bake'}
            </button>
          </div>
        ))}
      </section>

      {(status.data?.inflight ?? []).length > 0 && (
        <section>
          <header className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
            In flight
          </header>
          <ul className="space-y-1">
            {status.data!.inflight.map((j) => (
              <li
                key={j.id}
                className="text-[10px] flex items-center justify-between gap-2 rounded border border-[color:var(--border)] px-2 py-1"
              >
                <span className="font-mono">{j.id}</span>
                <span className="capitalize">{j.status}</span>
                <span>{new Date(j.createdAt).toLocaleTimeString()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
