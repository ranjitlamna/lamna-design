import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useLamnaProjects, type LamnaProject } from '../hooks/useLamnaProjects';
import { useCreateDesign, useDeleteDesign, useDesignsList } from '../hooks/useDesigns';
import { useAuthStore } from '../stores/auth.store';
import { useLogout } from '../hooks/useAuth';
import { getDefaultDesign } from '../services/mock-data';
import { NewDesignDialog } from '../components/projects/NewDesignDialog';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useCloneDesignTemplate } from '../hooks/useDesignTemplates';
import { PortalSwitcher } from '../components/layout/PortalSwitcher';
import { isPlusTestProject } from '../lib/plusTestProject';

export default function ProjectsRoute() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const projectsQ = useLamnaProjects({ search: search.trim() || undefined, limit: 100 });
  const createDesign = useCreateDesign();
  const cloneTemplate = useCloneDesignTemplate();
  const deleteDesign = useDeleteDesign();
  const logout = useLogout();
  const [selectedProject, setSelectedProject] = useState<LamnaProject | null>(null);
  const [showTestJobs, setShowTestJobs] = useState(false);
  const [newDesignOpen, setNewDesignOpen] = useState(false);
  const [designToDelete, setDesignToDelete] = useState<{ id: string; name: string } | null>(null);
  const designsQ = useDesignsList(selectedProject ? String(selectedProject.id) : undefined, {
    refetchInterval: 8_000,
  });
  const userName = useAuthStore((s) => s.getUserFullName());

  const projects = useMemo(() => {
    const all = projectsQ.data?.projects ?? [];
    return showTestJobs ? all : all.filter((p) => !isPlusTestProject(p.name));
  }, [projectsQ.data?.projects, showTestJobs]);
  const hiddenTestCount = useMemo(() => {
    const all = projectsQ.data?.projects ?? [];
    return all.filter((p) => isPlusTestProject(p.name)).length;
  }, [projectsQ.data?.projects]);
  const designs = designsQ.data?.items ?? [];

  const projectStatusBadge = useMemo(() => {
    return (status?: string | null) => {
      if (!status) return null;
      const tone =
        status === 'active' || status === 'in_progress'
          ? 'bg-emerald-50 text-emerald-700'
          : status === 'on_hold'
            ? 'bg-amber-50 text-amber-700'
            : status === 'completed'
              ? 'bg-blue-50 text-blue-700'
              : 'bg-slate-100 text-slate-600';
      return (
        <span className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded ${tone}`}>
          {status.replace(/_/g, ' ')}
        </span>
      );
    };
  }, []);

  const onOpenNewDesign = () => {
    if (!selectedProject) return toast.error('Pick a project first');
    setNewDesignOpen(true);
  };

  const onSubmitNewDesign = async ({ name, templateId }: { name: string; templateId?: string }) => {
    if (!selectedProject) return;
    try {
      let designId: string;
      if (templateId) {
        const cloned = await cloneTemplate.mutateAsync({
          id: templateId,
          name,
          projectId: String(selectedProject.id),
        });
        designId = cloned.id;
      } else {
        const design = await createDesign.mutateAsync({
          name,
          projectId: String(selectedProject.id),
          projectName: selectedProject.name,
          state: { ...getDefaultDesign(), designName: name },
        });
        designId = design.id;
      }
      setNewDesignOpen(false);
      navigate(`/design/${designId}?lp=${encodeURIComponent(String(selectedProject.id))}`);
    } catch {
      toast.error('Failed to create design');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold">Projects</h1>
          <p className="text-xs text-slate-500">Synced from LamnaPlus</p>
        </div>
        <div className="flex items-center gap-3">
          <PortalSwitcher tone="slate" />
          <span className="text-sm text-slate-600">{userName}</span>
          <button
            onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/login') })}
            className="px-3 py-1.5 text-sm rounded hover:bg-slate-100 text-slate-700"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6 p-6 max-w-7xl mx-auto">
        <section className="bg-white rounded-lg border border-slate-200 flex flex-col min-h-0">
          <div className="p-3 border-b border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Projects</h2>
              <span className="text-[10px] text-slate-400 uppercase tracking-wide">
                Read-only
              </span>
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="w-full text-sm px-2 py-1.5 border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {hiddenTestCount > 0 || showTestJobs ? (
              <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  checked={showTestJobs}
                  onChange={(e) => setShowTestJobs(e.target.checked)}
                />
                Show E2E / smoke jobs
                {!showTestJobs && hiddenTestCount > 0 ? ` (${hiddenTestCount} hidden)` : ''}
              </label>
            ) : null}
          </div>

          {projectsQ.isLoading ? (
            <p className="p-4 text-sm text-slate-500">Loading...</p>
          ) : projectsQ.isError ? (
            <p className="p-4 text-sm text-red-600">
              Couldn't load projects from LamnaPlus.
            </p>
          ) : projects.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">
              {search ? 'No matches.' : 'No projects in LamnaPlus yet.'}
            </p>
          ) : (
            <ul className="overflow-auto">
              {projects.map((p) => {
                const isSelected = selectedProject?.id === p.id;
                return (
                  <li
                    key={p.id}
                    className={`px-4 py-3 border-b border-slate-100 cursor-pointer ${
                      isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                    onClick={() => setSelectedProject(p)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate">{p.name}</span>
                      {projectStatusBadge(p.status)}
                    </div>
                    <div className="flex items-center justify-between mt-0.5">
                      {p.code && (
                        <span className="text-[11px] font-mono text-slate-500">{p.code}</span>
                      )}
                      {p.client?.name && (
                        <span className="text-[11px] text-slate-500 truncate ml-2">
                          {p.client.name}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-lg border border-slate-200">
          <div className="flex items-center justify-between p-4 border-b border-slate-200">
            <div>
              <h2 className="font-medium">Designs</h2>
              {selectedProject && (
                <p className="text-xs text-slate-500">
                  {selectedProject.name}
                  <span className="ml-2 text-slate-400">· auto-refresh 8s</span>
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {selectedProject && designsQ.isFetching && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500" title="Refreshing">
                  <ArrowPathIcon className="size-3.5 animate-spin" aria-hidden />
                  Syncing
                </span>
              )}
              <button
                onClick={onOpenNewDesign}
                disabled={!selectedProject || createDesign.isPending}
                className="text-xs px-3 py-1.5 bg-[color:var(--primary)] text-[color:var(--primary-foreground)] rounded-lg hover:bg-[color:var(--primary-dim)] disabled:opacity-50 disabled:pointer-events-none font-medium"
              >
                + New design
              </button>
            </div>
          </div>

          {!selectedProject ? (
            <p className="p-4 text-sm text-slate-500">Select a project to see its designs.</p>
          ) : designsQ.isLoading ? (
            <p className="p-4 text-sm text-slate-500">Loading...</p>
          ) : designs.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">
              No designs yet. Click "New design" to start one for this project.
            </p>
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {designs.map((d) => (
                <article
                  key={d.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 flex flex-col gap-2 hover:border-slate-300 transition-colors"
                >
                  <button
                    type="button"
                    className="text-left font-medium text-slate-900 hover:text-blue-700 line-clamp-2"
                    onClick={() =>
                      navigate(`/design/${d.id}?lp=${encodeURIComponent(String(selectedProject.id))}`)
                    }
                  >
                    {d.name}
                  </button>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-mono rounded bg-white px-1.5 py-0.5 border border-slate-200">
                      rev {d.currentRevision}
                    </span>
                    <time dateTime={d.updatedAt} className="text-[11px]">
                      {new Date(d.updatedAt).toLocaleString()}
                    </time>
                  </div>
                  <div className="flex justify-end pt-1 border-t border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => setDesignToDelete({ id: d.id, name: d.name })}
                      className="text-[11px] text-red-600 hover:text-red-800"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      <NewDesignDialog
        open={newDesignOpen && !!selectedProject}
        onClose={() => setNewDesignOpen(false)}
        projectName={selectedProject?.name ?? ''}
        onSubmit={onSubmitNewDesign}
        submitting={createDesign.isPending || cloneTemplate.isPending}
      />

      <ConfirmDialog
        open={!!designToDelete}
        onClose={() => setDesignToDelete(null)}
        onConfirm={() => {
          if (!designToDelete) return;
          deleteDesign.mutate(designToDelete.id, {
            onSuccess: () => setDesignToDelete(null),
            onError: () => toast.error('Failed to delete design'),
          });
        }}
        title="Delete design?"
        description={
          designToDelete
            ? `"${designToDelete.name}" and its full version history will be permanently removed.`
            : ''
        }
        destructive
        confirmLabel="Delete design"
        loading={deleteDesign.isPending}
      />
    </div>
  );
}
