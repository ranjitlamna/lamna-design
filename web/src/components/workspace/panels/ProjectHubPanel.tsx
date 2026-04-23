import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { useLamnaProjects, type LamnaProject } from '../../../hooks/useLamnaProjects';
import { useDesignsList } from '../../../hooks/useDesigns';

// TODO: swap polling for a WebSocket push channel once the API publishes one.
const LIVE_REFETCH_MS = 8_000;
const PROJECT_LIST_LIMIT = 200;

/**
 * In-workspace **Project Hub**: pick a LamnaPlus project and see every
 * design as a WIP card grid. The list auto-refetches on an interval so
 * revisions opened elsewhere roll in without a manual refresh.
 */
export function ProjectHubPanel() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const projectsQ = useLamnaProjects({
    search: search.trim() || undefined,
    limit: PROJECT_LIST_LIMIT,
  });
  const [projectId, setProjectId] = useState<string>('');
  // Cache the picked project so a search filter that excludes it doesn't
  // wipe the status badge / make selection look broken.
  const [stickyProject, setStickyProject] = useState<LamnaProject | null>(null);

  const designsQ = useDesignsList(projectId || undefined, { refetchInterval: LIVE_REFETCH_MS });
  const designs = designsQ.data?.items ?? [];
  const projects = projectsQ.data?.projects ?? [];
  const totalProjects = projectsQ.data?.pagination?.total ?? projects.length;
  const truncated = totalProjects > projects.length;

  const selectedProject = useMemo(() => {
    const fromList = projects.find((p) => String(p.id) === projectId);
    if (fromList) return fromList;
    if (stickyProject && String(stickyProject.id) === projectId) return stickyProject;
    return null;
  }, [projects, projectId, stickyProject]);

  useEffect(() => {
    if (selectedProject && selectedProject !== stickyProject) {
      setStickyProject(selectedProject);
    }
  }, [selectedProject, stickyProject]);

  const statusTone = (status?: string | null) => {
    if (!status) return 'bg-slate-100 text-slate-600';
    if (status === 'active' || status === 'in_progress') return 'bg-emerald-500/15 text-emerald-700';
    if (status === 'on_hold') return 'bg-amber-500/15 text-amber-800';
    if (status === 'completed') return 'bg-sky-500/15 text-sky-800';
    return 'bg-[color:var(--muted)] text-[color:var(--muted-foreground)]';
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-sm">Project hub</h3>
        {designsQ.isFetching && projectId && (
          <span className="inline-flex items-center gap-1 text-[10px] text-[color:var(--muted-foreground)]">
            <ArrowPathIcon className="size-3 animate-spin" aria-hidden />
            Syncing
          </span>
        )}
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search projects…"
        className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1.5 text-[11px]"
      />

      <label className="block space-y-1">
        <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Project
        </span>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1.5 text-[11px]"
        >
          <option value="">— Select —</option>
          {stickyProject && !projects.some((p) => String(p.id) === String(stickyProject.id)) && (
            <option value={String(stickyProject.id)}>
              {stickyProject.name}
              {stickyProject.code ? ` (${stickyProject.code})` : ''} — selected
            </option>
          )}
          {projects.map((p: LamnaProject) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
              {p.code ? ` (${p.code})` : ''}
            </option>
          ))}
        </select>
        {truncated && (
          <span className="block text-[10px] text-[color:var(--muted-foreground)]">
            Showing {projects.length} of {totalProjects}. Refine the search to narrow the list.
          </span>
        )}
      </label>

      {projectsQ.isError && (
        <p className="text-[11px] text-red-600">Could not load projects from LamnaPlus.</p>
      )}

      {!projectId ? (
        <p className="text-[11px] text-[color:var(--muted-foreground)]">
          Choose a project to load its design WIP grid (auto-refresh every{' '}
          {LIVE_REFETCH_MS / 1000}s).
        </p>
      ) : designsQ.isLoading ? (
        <p className="text-[11px] text-[color:var(--muted-foreground)]">Loading designs…</p>
      ) : designs.length === 0 ? (
        <p className="text-[11px] text-[color:var(--muted-foreground)]">No designs in this project yet.</p>
      ) : (
        /* TODO: render thumbnail previews on each WIP card (server snapshot or client render). */
        <div className="grid grid-cols-1 gap-2 max-h-[min(420px,50vh)] overflow-y-auto pr-0.5">
          {designs.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => navigate(`/design/${d.id}`)}
              className="text-left rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-2.5 hover:bg-[color:var(--muted)] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-[12px] line-clamp-2">{d.name}</span>
                <span className="shrink-0 rounded bg-[color:var(--muted)] px-1.5 py-0.5 text-[10px] font-mono">
                  r{d.currentRevision}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[color:var(--muted-foreground)]">
                {selectedProject?.status && (
                  <span className={`rounded px-1 py-0.5 ${statusTone(selectedProject.status)}`}>
                    {selectedProject.status.replace(/_/g, ' ')}
                  </span>
                )}
                <time dateTime={d.updatedAt}>
                  {new Date(d.updatedAt).toLocaleString(undefined, {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </time>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
